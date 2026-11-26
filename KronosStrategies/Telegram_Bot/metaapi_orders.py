"""
MetaAPI client for the Telegram signal trader.

Provides a MetaApiClient class so a single process can drive more than one
MetaAPI account (one Telegram listener fanning the same signal out to two
accounts — copy trading). Each instance owns its own token, resolved trading
host, and symbol-spec cache. The module-level functions remain as a
single-account convenience API delegating to a default client built from the
env (META_API_TOKEN / META_ACCOUNT_ID / DRY_RUN), so the single-account path is
unchanged.

Per client:
  - place_limit_order()        — pending limit order with SL + single TP
  - place_market_order_full()  — market order with SL + single TP
  - modify_position_sl()       — move SL on an open position
  - cancel_order()             — cancel a pending order
  - close_position()           — close an open position
  - get_open_positions()/get_pending_orders() — broker truth for reconciliation
  - get_symbol_price()         — current bid/ask for fill-mode decision
  - submit_signal_orders()     — one order per TP (multi-TP strategy)

Multi-TP strategy:
  The channel posts 3 TPs per signal. We submit 3 SEPARATE orders, each with
  the SAME entry+SL and a DIFFERENT TP. Volume is split equally. When any TP
  hits, only its slice closes; when SL hits, all three close at the same level.
  This sidesteps MetaAPI's one-TP-per-position constraint.

Env vars (for the default client):
  META_API_TOKEN, META_ACCOUNT_ID, DRY_RUN
"""
from __future__ import annotations

import logging
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Literal

import requests
from dotenv import load_dotenv

load_dotenv()
log = logging.getLogger("metaapi-orders")

_TOKEN = os.getenv("META_API_TOKEN", "")
_ACCOUNT = os.getenv("META_ACCOUNT_ID", "")
DRY_RUN = os.getenv("DRY_RUN", "false").lower() == "true"

# Real MetaAPI provisioning host (was "...-v1.agiliumtrade.ai", which does not
# resolve, so the region lookup always fell back). Tokens without account-
# management access get 403 here — the new-york default below is then used
# (verified 2026-10-01: this account answers fastest on new-york).
_PROVISION_URL = "https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai"
_TIMEOUT = 15
REGION_RETRY_SEC = 60      # how soon a failed region lookup is tried again

# MetaAPI's broker link blips for a few seconds at a time: the gateway returns
# 504/503/502 ("account is not connected to broker yet ... before retrying the
# request") or 429, and bare connection/read timeouts surface as requests
# exceptions. Without a retry a single blip aborts the whole signal (one failed
# slice cancels all TPs), which is how the 2026-06-04 signals were lost. Retry
# transient failures with backoff; a non-transient status (e.g. 400 bad order)
# returns immediately so the caller's raise_for_status surfaces the real error.
_RETRY_STATUSES = {429, 502, 503, 504}
LEG_ATTEMPTS = int(os.getenv("TG_LEG_ATTEMPTS", "3"))     # tries on a real broker rejection
# During a MetaAPI outage (504 "not connected to broker", timeouts) a leg keeps
# trying for this long — as long as price has not crossed its stop.
LEG_OUTAGE_BUDGET_SEC = float(os.getenv("TG_LEG_OUTAGE_BUDGET_SEC", "45"))
LEG_MAX_ATTEMPTS = 10
_RETRY_ATTEMPTS = int(os.getenv("METAAPI_RETRY_ATTEMPTS", "3"))
_RETRY_BACKOFF = float(os.getenv("METAAPI_RETRY_BACKOFF", "1.5"))  # seconds, exponential


def _request(method: str, url: str, *, retry_uncertain: bool = True, **kwargs) -> requests.Response:
    """HTTP request with bounded backoff retry on transient MetaAPI failures.

    Returns the final Response (the caller still calls raise_for_status); raises
    the last connection/timeout exception only if every attempt failed to reach
    the server. A non-transient HTTP status returns on the first try.
    """
    # retry_uncertain=False (order placement): a timeout or 504 may mean the
    # broker DID execute the order, so it is never blindly re-sent here — the
    # caller first checks the broker for the order's tag (no duplicates).
    statuses = _RETRY_STATUSES if retry_uncertain else (_RETRY_STATUSES - {504})
    last_exc: Exception | None = None
    for attempt in range(1, _RETRY_ATTEMPTS + 1):
        try:
            resp = requests.request(method, url, **kwargs)
            if resp.status_code in statuses and attempt < _RETRY_ATTEMPTS:
                delay = _RETRY_BACKOFF * (2 ** (attempt - 1))
                log.warning("[MetaAPI] HTTP %s (attempt %d/%d) — retrying in %.1fs",
                            resp.status_code, attempt, _RETRY_ATTEMPTS, delay)
                time.sleep(delay)
                continue
            return resp
        except (requests.ConnectionError, requests.Timeout) as e:
            last_exc = e
            if not retry_uncertain and not isinstance(e, requests.ConnectTimeout):
                raise                      # may have reached the broker: caller verifies
            if attempt < _RETRY_ATTEMPTS:
                delay = _RETRY_BACKOFF * (2 ** (attempt - 1))
                log.warning("[MetaAPI] %s (attempt %d/%d) — retrying in %.1fs",
                            type(e).__name__, attempt, _RETRY_ATTEMPTS, delay)
                time.sleep(delay)
                continue
            raise
    # Unreachable when attempts >= 1, but keeps type checkers happy.
    raise last_exc if last_exc else RuntimeError("retry loop exhausted")


# MetaAPI answers 404 NotFoundError for an account that is undeployed or deleted,
# and after enough of those it throttles EVERY account of that MetaAPI user with
# 429 "too many unexisting or undeployed trading accounts" (live 2026-11-12..20:
# four undeployed accounts polled every 2-5s by both bots locked the healthy ones
# out too). So an account that answers "not found" is left alone — 60s, doubling
# up to 15 min — and every call meanwhile fails fast without reaching MetaAPI.
# Keyed by account id, so a client rebuilt for the same account inherits it.
_GONE_MIN_SEC, _GONE_MAX_SEC = 60.0, 900.0
_gone: dict[str, tuple[float, float]] = {}   # account id -> (paused until, pause length)


class AccountGone(Exception):
    """The account answered 'not found' recently; calls to it are paused."""


_SYMBOL_MAP = {"XAUUSD": "XAUUSD", "XAU_USD": "XAUUSD"}

# Broker "stops level" — the minimum distance SL/TP may sit from the reference
# price. An order whose SL/TP is closer is rejected (TRADE_RETCODE_INVALID_STOPS),
# and in submit_signal_orders a single rejection aborts ALL three TP slices for
# that signal. We query it lazily per symbol; this is the fallback when the
# broker does not expose stopsLevel. Mirrors strategies/shared/metaapi_client.py.
_DEFAULT_MIN_STOP_DISTANCE = float(os.getenv("MIN_STOP_DISTANCE", "3.0"))  # XAUUSD: ~$3 ≈ 30 pips

Side = Literal["buy", "sell"]


def _action_for(side: Side, *, is_limit: bool, entry: float, current: float) -> str:
    """Pick correct MetaAPI actionType.

    For BUY: LIMIT if entry < current (waiting for dip), STOP if entry > current.
    For SELL: LIMIT if entry > current, STOP if entry < current.
    """
    if not is_limit:
        return "ORDER_TYPE_BUY" if side == "buy" else "ORDER_TYPE_SELL"
    if side == "buy":
        return "ORDER_TYPE_BUY_LIMIT" if entry <= current else "ORDER_TYPE_BUY_STOP"
    return "ORDER_TYPE_SELL_LIMIT" if entry >= current else "ORDER_TYPE_SELL_STOP"


def _apply_stops_floor(side: Side, ref_price: float, sl: float, tp: float | None,
                       min_distance: float) -> tuple[float, float | None, bool]:
    """Widen SL/TP *outward* so each sits at least `min_distance` from ref_price.

    ref_price is what the broker measures the stops level against: the current
    market price for a market order, or the open (entry) price for a pending
    limit. Only ever pushes SL/TP further away, so the signal's direction and
    is_malformed() invariants are preserved. Returns (sl, tp, was_adjusted).

    `tp=None` is the open-ended runner the Neymar VIP channel posts as
    "TP: open" — a leg carrying a stop and no target. Its stop is still floored;
    there is simply no target to floor.
    """
    adjusted = False
    if side == "buy":
        if (ref_price - sl) < min_distance:
            sl = round(ref_price - min_distance, 2); adjusted = True
        if tp is not None and (tp - ref_price) < min_distance:
            tp = round(ref_price + min_distance, 2); adjusted = True
    else:  # sell
        if (sl - ref_price) < min_distance:
            sl = round(ref_price + min_distance, 2); adjusted = True
        if tp is not None and (ref_price - tp) < min_distance:
            tp = round(ref_price - min_distance, 2); adjusted = True
    return sl, tp, adjusted


def _uncertain(error: str) -> bool:
    """A failure after which the order may still have executed at the broker
    (also the MetaAPI-outage signature: 504 'not connected to broker')."""
    e = (error or "").lower()
    return any(k in e for k in ("timeout", "timed out", "http 504", "readtimeout",
                                "connectionerror", "not connected to broker"))


def _extract_ticket(resp: dict, payload: dict, prefer_position: bool) -> str | None:
    """Return the ticket id from a trade response, or log+None if absent.

    Without this the caller silently aborts the whole 3-slice batch and we never
    learn why the broker rejected the request (no HTTPError was raised, but the
    response carried no ticket — e.g. an error stringCode in a 2xx body).
    """
    if prefer_position:
        tid = resp.get("positionId") or resp.get("orderId")
    else:
        tid = resp.get("orderId") or resp.get("positionId")
    if not tid:
        log.error("[MetaAPI] trade returned no ticket id — payload=%s response=%s",
                  payload, resp)
    return tid


class MetaApiClient:
    """A single MetaAPI account. Holds its own token, trading host, spec cache."""

    def __init__(self, token: str, account: str, *, dry_run: bool = False,
                 label: str = "primary"):
        self._token = token
        self._account = account
        self.dry_run = dry_run
        self.label = label
        self._trading_url: str | None = None      # set only from a successful region lookup
        self._fallback_url: str | None = None
        self._region_retry_at = 0.0
        self._spec_cache: dict[str, dict] = {}
        self._tl = threading.local()       # per-thread last error (legs run in parallel)
        self.account_error = ""            # summary of the last submit_signal_orders failure
        self._hooks = {"response": self._watch}   # on every account call (see _gone)

    @property
    def account(self) -> str:
        return self._account

    @property
    def last_error(self) -> str:
        """The broker's reason for this thread's last failed trade call."""
        return getattr(self._tl, "value", "")

    @last_error.setter
    def last_error(self, value: str) -> None:
        self._tl.value = value

    def _headers(self) -> dict:
        return {"auth-token": self._token, "Content-Type": "application/json"}

    def _watch(self, resp, *args, **kwargs):
        """requests response hook: pause the account when MetaAPI says it does
        not exist (the 404 body names the account id), clear on any success."""
        if resp.status_code == 404 and self._account and self._account in resp.text:
            now = time.monotonic()
            until, pause = _gone.get(self._account, (0.0, 0.0))
            if now >= until:                       # not already paused by a parallel call
                pause = min(max(pause * 2, _GONE_MIN_SEC), _GONE_MAX_SEC)
                _gone[self._account] = (now + pause, pause)
                log.warning("[MetaAPI:%s] account %s not found on MetaAPI (undeployed or "
                            "deleted?) — no calls to it for %ds", self.label, self._account, pause)
        elif resp.ok:
            _gone.pop(self._account, None)
        return resp

    def _resolve_trading_url(self) -> str:
        until = _gone.get(self._account, (0.0, 0.0))[0]
        if time.monotonic() < until:
            raise AccountGone(f"MetaAPI account {self._account} not found (undeployed?) — "
                              f"retrying in {until - time.monotonic():.0f}s")
        # Only a looked-up region is kept. A failed lookup uses new-york for now
        # and retries after REGION_RETRY_SEC — caching the fallback pinned a
        # london account to new-york until restart (GoatFunded, 2026-10-22).
        if self._trading_url:
            return self._trading_url
        now = time.monotonic()
        if self._fallback_url and now < self._region_retry_at:
            return self._fallback_url
        try:
            resp = requests.get(
                f"{_PROVISION_URL}/users/current/accounts/{self._account}",
                headers=self._headers(), timeout=10,
            )
            resp.raise_for_status()
            region = resp.json().get("region") or "new-york"
        except Exception:
            self._region_retry_at = now + REGION_RETRY_SEC
            if not self._fallback_url:
                log.info("[MetaAPI:%s] region lookup unavailable — using new-york, "
                         "retrying in %ds", self.label, REGION_RETRY_SEC)
            self._fallback_url = "https://mt-client-api-v1.new-york.agiliumtrade.ai"
            return self._fallback_url
        self._trading_url = f"https://mt-client-api-v1.{region}.agiliumtrade.ai"
        self._fallback_url = None
        log.info("[MetaAPI:%s] trading host: %s", self.label, self._trading_url)
        return self._trading_url

    def _trade(self, payload: dict) -> dict | None:
        if self.dry_run:
            log.info("[DRY:%s] MetaAPI trade payload=%s", self.label, payload)
            return {"positionId": "dry-run", "orderId": "dry-run", "stringCode": "DONE"}
        if not self._token or not self._account:
            log.error("[MetaAPI:%s] credentials not configured", self.label)
            return None
        try:
            url = f"{self._resolve_trading_url()}/users/current/accounts/{self._account}/trade"
            resp = _request("POST", url, retry_uncertain=False, headers=self._headers(), hooks=self._hooks,
                            json=payload, timeout=_TIMEOUT)
            resp.raise_for_status()
            data = resp.json()
            if isinstance(data, dict) and not (data.get("orderId") or data.get("positionId")):
                self.last_error = str(data.get("stringCode") or data.get("message") or data)[:200]
            return data
        except requests.HTTPError as e:
            self.last_error = f"HTTP {e.response.status_code}: {e.response.text[:160]}"
            log.error("[MetaAPI:%s] HTTP %s: %s", self.label, e.response.status_code, e.response.text)
        except Exception as e:
            self.last_error = f"{type(e).__name__}: {str(e)[:160]}"
            log.exception("[MetaAPI:%s] trade call failed", self.label)
        return None

    def find_by_comment(self, comment: str, symbol: str | None = None) -> dict | None:
        """The open position or pending order carrying `comment` (our leg tag),
        if the broker has one — used to adopt an order whose placement call
        timed out instead of placing it a second time."""
        tag = comment[:31]
        for kind, rows in (("market", self.get_open_positions(symbol)),
                           ("limit", self.get_pending_orders(symbol))):
            for r in rows or []:
                if (r.get("comment") or "") == tag:
                    return {"ticket_id": str(r.get("id")), "kind": kind,
                            "sl": r.get("stopLoss"), "tp": r.get("takeProfit")}
        return None

    def get_symbol_price(self, symbol: str) -> dict | None:
        """Return {'bid': float, 'ask': float} or None on failure."""
        broker = _SYMBOL_MAP.get(symbol, symbol)
        if self.dry_run:
            return None  # caller will fall through to market-when-in-zone heuristic
        try:
            url = (f"{self._resolve_trading_url()}/users/current/accounts/{self._account}"
                   f"/symbols/{broker}/current-price")
            resp = _request("GET", url, headers=self._headers(), hooks=self._hooks, timeout=_TIMEOUT)
            resp.raise_for_status()
            d = resp.json()
            return {"bid": float(d["bid"]), "ask": float(d["ask"])}
        except Exception:
            log.exception("[MetaAPI:%s] price fetch failed for %s", self.label, broker)
            return None

    def _get_symbol_spec(self, broker_symbol: str) -> dict:
        """Fetch + cache the broker's spec. Returns {'stops_level_price', 'tick_size'}.

        Falls back to {_DEFAULT_MIN_STOP_DISTANCE, 0.01} on dry_run, missing creds,
        or any error so callers always get a usable minimum distance.
        """
        if broker_symbol in self._spec_cache:
            return self._spec_cache[broker_symbol]

        spec = {"stops_level_price": _DEFAULT_MIN_STOP_DISTANCE, "tick_size": 0.01}
        if self.dry_run or not self._token or not self._account:
            self._spec_cache[broker_symbol] = spec
            return spec

        try:
            url = (f"{self._resolve_trading_url()}/users/current/accounts/{self._account}"
                   f"/symbols/{broker_symbol}/specification")
            resp = _request("GET", url, headers=self._headers(), hooks=self._hooks, timeout=_TIMEOUT)
            resp.raise_for_status()
            data = resp.json()
            tick_size = float(data.get("tickSize", 0.01))
            stops_level = int(data.get("stopsLevel", 0))
            stops_price = stops_level * tick_size if stops_level > 0 else _DEFAULT_MIN_STOP_DISTANCE
            spec = {"stops_level_price": stops_price, "tick_size": tick_size}
            log.info("[MetaAPI:%s] %s spec: tickSize=%s stopsLevel=%d -> min_distance=%.2f",
                     self.label, broker_symbol, tick_size, stops_level, stops_price)
        except Exception:
            log.exception("[MetaAPI:%s] _get_symbol_spec failed for %s — using fallback %.2f",
                          self.label, broker_symbol, _DEFAULT_MIN_STOP_DISTANCE)

        self._spec_cache[broker_symbol] = spec
        return spec

    def place_market_order_full(self, side: Side, symbol: str, volume: float,
                                sl: float, tp: float | None, comment: str = "") -> str | None:
        """tp=None places the leg with a stop and NO take-profit — the open-ended
        runner ("TP: open"). The key is omitted rather than sent as 0/null, which
        some brokers read as "close immediately"."""
        broker = _SYMBOL_MAP.get(symbol, symbol)
        payload = {
            "actionType": "ORDER_TYPE_BUY" if side == "buy" else "ORDER_TYPE_SELL",
            "symbol": broker,
            "volume": round(volume, 2),
            "stopLoss": round(sl, 2),
            "comment": comment[:31],  # MetaAPI cap
        }
        if tp is not None:
            payload["takeProfit"] = round(tp, 2)
        resp = self._trade(payload)
        if not resp:
            return None
        return _extract_ticket(resp, payload, prefer_position=True)

    def place_limit_order(self, side: Side, symbol: str, volume: float, entry: float,
                          sl: float, tp: float | None, current_price: float | None = None,
                          comment: str = "") -> tuple[str | None, str | None]:
        """Place a pending limit/stop order.

        Returns (ticket_id, retcode). retcode is the broker's stringCode when the
        order was rejected without a ticket (e.g. 'TRADE_RETCODE_INVALID_PRICE' when
        price has moved to the wrong side of the limit between our price fetch and
        the trade), letting the caller fall back to a market entry instead of
        aborting the whole signal.
        """
        broker = _SYMBOL_MAP.get(symbol, symbol)
        ref = current_price if current_price is not None else entry
        action = _action_for(side, is_limit=True, entry=entry, current=ref)
        payload = {
            "actionType": action,
            "symbol": broker,
            "volume": round(volume, 2),
            "openPrice": round(entry, 2),
            "stopLoss": round(sl, 2),
            "comment": comment[:31],
        }
        if tp is not None:  # open-ended runner: stop only, no target
            payload["takeProfit"] = round(tp, 2)
        resp = self._trade(payload)
        if not resp:
            return None, None
        tid = _extract_ticket(resp, payload, prefer_position=False)
        retcode = None if tid else (resp.get("stringCode") or resp.get("numericCode"))
        return tid, retcode

    def modify_position_sl(self, position_id: str, new_sl: float,
                           take_profit: float | None = None) -> bool:
        """Move a position's stop. ALWAYS pass the leg's take-profit: MetaAPI's
        POSITION_MODIFY with only stopLoss REMOVES the TP at the broker (verified
        on the demo account 2026-10-01). take_profit=None leaves no TP — right
        only for the open-ended runner leg."""
        if position_id == "dry-run":
            log.info("[DRY:%s] modify_position_sl position=%s sl=%s", self.label, position_id, new_sl)
            return True
        payload = {"actionType": "POSITION_MODIFY", "positionId": position_id,
                   "stopLoss": round(new_sl, 2)}
        if take_profit is not None:
            payload["takeProfit"] = round(take_profit, 2)
        return self._trade(payload) is not None

    def cancel_order(self, order_id: str) -> bool:
        if order_id == "dry-run":
            log.info("[DRY:%s] cancel_order order=%s", self.label, order_id)
            return True
        payload = {"actionType": "ORDER_CANCEL", "orderId": order_id}
        return self._trade(payload) is not None

    def close_position(self, position_id: str) -> bool:
        if position_id == "dry-run":
            log.info("[DRY:%s] close_position position=%s", self.label, position_id)
            return True
        payload = {"actionType": "POSITION_CLOSE_ID", "positionId": position_id}
        return self._trade(payload) is not None

    def get_open_positions(self, symbol: str | None = None) -> list[dict] | None:
        """Return open broker positions (optionally filtered by symbol).

        Returns [] when the account genuinely holds no (matching) positions, and
        None when the broker could not be queried (missing creds or an API error).
        Callers MUST treat None as "unknown" and fail safe — never cancel an order
        on the assumption that no position exists when we simply couldn't check.
        dry_run returns [] since there is no live broker state to inspect.
        """
        if self.dry_run:
            return []
        if not self._token or not self._account:
            return None
        broker = _SYMBOL_MAP.get(symbol, symbol) if symbol else None
        try:
            url = f"{self._resolve_trading_url()}/users/current/accounts/{self._account}/positions"
            resp = _request("GET", url, headers=self._headers(), hooks=self._hooks, timeout=_TIMEOUT)
            resp.raise_for_status()
            data = resp.json()
            if not isinstance(data, list):
                return None
            if broker:
                data = [p for p in data if p.get("symbol") == broker]
            return data
        except AccountGone:
            return None                    # paused: logged once when it was paused
        except Exception:
            log.exception("[MetaAPI:%s] positions fetch failed", self.label)
            return None

    def get_pending_orders(self, symbol: str | None = None) -> list[dict] | None:
        """Return open *pending* orders (limits/stops not yet filled).

        Same contract as get_open_positions: [] when there are genuinely none, None
        when the broker could not be queried (missing creds / API error) so callers
        fail safe and never read a transient error as "the order vanished". dry_run
        returns [] — no live broker state to inspect.
        """
        if self.dry_run:
            return []
        if not self._token or not self._account:
            return None
        broker = _SYMBOL_MAP.get(symbol, symbol) if symbol else None
        try:
            url = f"{self._resolve_trading_url()}/users/current/accounts/{self._account}/orders"
            resp = _request("GET", url, headers=self._headers(), hooks=self._hooks, timeout=_TIMEOUT)
            resp.raise_for_status()
            data = resp.json()
            if not isinstance(data, list):
                return None
            if broker:
                data = [o for o in data if o.get("symbol") == broker]
            return data
        except AccountGone:
            return None                    # paused: logged once when it was paused
        except Exception:
            log.exception("[MetaAPI:%s] orders fetch failed", self.label)
            return None

    def get_position_realized_pnl(self, position_id: str) -> dict | None:
        """Broker-TRUE realized PnL + close price for a (closed) position.

        Queries the MetaAPI client-API history-deals endpoint for `position_id`
        and aggregates the realized components (profit + commission + swap) over
        all of the position's deals — the broker's actual settled figure, which
        replaces the stale last-live-snapshot approximation reconcile_broker used
        to record. Each TP slice is its own single-entry/single-exit position, so
        the full deal set for one position id is the whole realized PnL.

        Returns {"realized_pnl": float, "close_price": float | None,
                 "closed": bool} — `closed` is True once an exit (DEAL_ENTRY_OUT)
        deal exists. Returns None on dry_run, missing creds, empty/non-list
        history, or any API error, so the caller falls back to the snapshot and
        live trading is never blocked by this best-effort lookup.
        """
        if self.dry_run or not self._token or not self._account or not position_id:
            return None
        try:
            url = (f"{self._resolve_trading_url()}/users/current/accounts/{self._account}"
                   f"/history-deals/position/{position_id}")
            resp = _request("GET", url, headers=self._headers(), hooks=self._hooks, timeout=_TIMEOUT)
            resp.raise_for_status()
            deals = resp.json()
            if not isinstance(deals, list) or not deals:
                return None
            realized = 0.0
            for d in deals:
                for k in ("profit", "commission", "swap"):
                    v = d.get(k)
                    if v is not None:
                        realized += float(v)
            out_deals = [d for d in deals if str(d.get("entryType", "")).endswith("OUT")]
            ref = out_deals[-1] if out_deals else deals[-1]
            close_price = float(ref["price"]) if ref.get("price") is not None else None
            return {"realized_pnl": round(realized, 2), "close_price": close_price,
                    "closed": bool(out_deals)}
        except Exception:
            log.exception("[MetaAPI:%s] history-deals fetch failed for position %s",
                          self.label, position_id)
            return None

    # ── Drawdown guard support ─────────────────────────────────────────────
    def get_account_information(self) -> dict | None:
        """{'equity': float, 'balance': float, ...} or None when unavailable.

        Single fast attempt (no retry/backoff): the drawdown guard polls every
        couple of seconds and must never stall on one slow call — it just reads
        again on the next tick."""
        if self.dry_run or not self._token or not self._account:
            return None
        try:
            url = (f"{self._resolve_trading_url()}/users/current/accounts/{self._account}"
                   f"/account-information")
            resp = requests.get(url, headers=self._headers(), hooks=self._hooks, timeout=5)
            resp.raise_for_status()
            d = resp.json()
            if d.get("equity") is None:
                return None
            d["equity"] = float(d["equity"])
            if d.get("balance") is not None:
                d["balance"] = float(d["balance"])
            return d
        except Exception as e:
            # Polled every ~2s: one slow read is normal (the next tick retries),
            # so warn at most once a minute per account.
            now = time.monotonic()
            if now - getattr(self, "_acct_info_warned", 0.0) >= 60:
                self._acct_info_warned = now
                log.warning("[MetaAPI:%s] account-information failed: %s", self.label, e)
            return None

    def get_broker_time(self) -> datetime | None:
        """The broker server's wall-clock time (naive) — its trading day starts at
        broker midnight. None when unavailable."""
        if self.dry_run or not self._token or not self._account:
            return None
        try:
            url = (f"{self._resolve_trading_url()}/users/current/accounts/{self._account}"
                   f"/server-time")
            resp = requests.get(url, headers=self._headers(), hooks=self._hooks, timeout=5)
            resp.raise_for_status()
            raw = str(resp.json().get("brokerTime") or "")
            return datetime.strptime(raw[:19], "%Y-%m-%d %H:%M:%S") if raw else None
        except Exception as e:
            log.warning("[MetaAPI:%s] server-time failed: %s", self.label, e)
            return None

    def close_everything(self) -> dict:
        """Close EVERY open position and cancel EVERY pending order on this
        account (any symbol, any source) — the drawdown-breach action. Closes run
        in parallel so the account is flat as fast as the broker allows.
        Returns {'positions': n, 'orders': n, 'failed': n, 'complete': bool}."""
        positions = self.get_open_positions() or []
        orders = self.get_pending_orders() or []
        jobs = ([(self.close_position, str(p.get("id"))) for p in positions if p.get("id")] +
                [(self.cancel_order, str(o.get("id"))) for o in orders if o.get("id")])
        failed = 0
        if jobs:
            with ThreadPoolExecutor(max_workers=min(16, len(jobs))) as ex:
                for ok in ex.map(lambda j: j[0](j[1]), jobs):
                    failed += 0 if ok else 1
        left = self.get_open_positions()
        return {"positions": len(positions), "orders": len(orders), "failed": failed,
                "complete": left is not None and len(left) == 0}

    def stops_level_price(self, symbol: str) -> float:
        """The broker's minimum SL/TP distance for `symbol` (from the cached spec)."""
        broker = _SYMBOL_MAP.get(symbol, symbol)
        return self._get_symbol_spec(broker)["stops_level_price"]

    def build_order_plan(self, side: Side, symbol: str, entry: float, sl: float,
                         tps: list[float | None], min_distance: float | None = None) -> dict:
        """Decide ONE order plan: market-vs-limit kind + per-TP (SL, TP) levels.

        A `None` entry in `tps` is the open-ended runner ("TP: open") and yields
        a (sl, None) level — a leg with a stop and no target.

        Built once and shared across mirrored accounts so every account places
        IDENTICAL target levels (only the fill price differs, by broker spread —
        which is unavoidable). `min_distance` overrides this account's own
        stops-floor: pass the STRICTEST distance across accounts so the single
        plan satisfies every broker. Returns
        {"use_market": bool, "levels": [(o_sl, o_tp), ...], "min_d": float,
         "cur": float | None}.
        """
        broker = _SYMBOL_MAP.get(symbol, symbol)
        min_d = (min_distance if min_distance is not None
                 else self._get_symbol_spec(broker)["stops_level_price"])
        px = self.get_symbol_price(symbol)
        cur = (px["ask"] if side == "buy" else px["bid"]) if px else None

        # Market vs limit. A pending limit's open price must sit at least the broker
        # stops-distance (min_d) on the correct side of the market, else the broker
        # rejects it with INVALID_PRICE. So when current price is already inside/past
        # the entry — or merely within min_d of it — enter at market instead.
        #   BUY_LIMIT  needs entry <= cur - min_d  -> else market
        #   SELL_LIMIT needs entry >= cur + min_d  -> else market
        use_market = False
        if cur is not None:
            if side == "buy" and entry > cur - min_d:
                use_market = True
            if side == "sell" and entry < cur + min_d:
                use_market = True

        # Reference the broker measures the stops level from: current market price
        # for a market order, the open (entry) price for a pending limit. A market
        # position's stop is checked against the price it CLOSES at (bid for a
        # buy, ask for a sell), so the floor measured from the entry side must
        # also clear the spread — without it every floored stop came out one
        # spread too close and the broker rejected it (INVALID_STOPS, verified on
        # the demo 2026-10-01).
        ref_price = cur if (use_market and cur is not None) else entry
        if use_market and px:
            min_d = min_d + max(0.0, float(px["ask"]) - float(px["bid"]))
        levels: list[tuple[float, float]] = []
        for tp in tps:
            o_sl, o_tp, adjusted = _apply_stops_floor(side, ref_price, sl, tp, min_d)
            if adjusted:
                log.info("[%s:%s] stops widened to broker floor (%.2f): SL %.2f->%.2f TP %.2f->%.2f",
                         self.label, self.label, min_d, sl, o_sl, tp, o_tp)
            levels.append((o_sl, o_tp))
        return {"use_market": use_market, "levels": levels, "min_d": min_d, "cur": cur}

    def submit_signal_orders(self, side: Side, symbol: str, entry: float, sl: float,
                             tps: list[float], total_volume: float,
                             msg_id: int, plan: dict | None = None) -> list[dict]:
        """Submit one order per TP using a shared order plan.

        When `plan` is None the account builds its own (single-account path,
        unchanged). When the caller passes a plan (copy-trade fan-out), every
        account places the SAME market/limit kind and the SAME per-TP SL/TP
        levels — only this account's per-TP volume differs. Returns list of
        dicts: {tp_index, tp, ticket_id, kind, volume, entry, sl}.
        """
        if not tps:
            return []
        if plan is None:
            plan = self.build_order_plan(side, symbol, entry, sl, tps)
        use_market = plan["use_market"]
        levels = plan["levels"]
        min_d = plan["min_d"]
        cur = plan.get("cur")

        vol_each = round(total_volume / len(tps), 2)
        if vol_each <= 0:
            log.warning("[%s:%s] volume per TP rounds to 0 (total=%.2f, splits=%d)",
                        msg_id, self.label, total_volume, len(tps))
            return []

        def place_once(i: int, o_sl: float, o_tp: float | None, market: bool,
                       comment: str) -> tuple[str | None, str, float, float | None]:
            """One placement attempt -> (ticket, kind, sl, tp)."""
            if market:
                return (self.place_market_order_full(side, symbol, vol_each, o_sl, o_tp, comment),
                        "market", o_sl, o_tp)
            tid, retcode = self.place_limit_order(side, symbol, vol_each, entry, o_sl, o_tp, cur, comment)
            # Price moved to the wrong side of the limit between plan and trade
            # (the recurring INVALID_PRICE drop) — enter at market instead of
            # aborting the leg, as long as we're not chasing into the SL. Keep
            # the plan's TARGET levels (only widen further if THIS account's
            # price now demands it) so accounts stay aligned.
            if not tid and str(retcode) in ("TRADE_RETCODE_INVALID_PRICE", "10015"):
                px2 = self.get_symbol_price(symbol)
                cur2 = (px2["ask"] if side == "buy" else px2["bid"]) if px2 else cur
                room_ok = cur2 is not None and (
                    (o_sl - cur2 >= min_d) if side == "sell" else (cur2 - o_sl >= min_d))
                if room_ok:
                    spread2 = max(0.0, px2["ask"] - px2["bid"]) if px2 else 0.0
                    o_sl, o_tp, _adj = _apply_stops_floor(side, cur2, o_sl, o_tp, min_d + spread2)
                    log.warning("[%s:%s] TP%d limit rejected INVALID_PRICE (entry=%.2f cur=%.2f) "
                                "— falling back to market", msg_id, self.label, i, entry, cur2)
                    return (self.place_market_order_full(side, symbol, vol_each, o_sl, o_tp, comment),
                            "market", o_sl, o_tp)
                log.warning("[%s:%s] TP%d limit rejected INVALID_PRICE and market unsafe "
                            "(cur=%s sl=%.2f) — not chasing", msg_id, self.label, i, cur2, o_sl)
            return tid, "limit", o_sl, o_tp

        def place_leg(i: int, o_sl: float, o_tp: float | None) -> dict | None:
            """Place one TP leg, retrying a rejected / failed attempt at the fresh
            price. Never duplicates: before each retry the broker is checked for
            this leg's tag (an attempt that timed out may have gone through)."""
            comment = f"tg-{msg_id}-tp{i}"
            market = use_market
            errors: list[str] = []
            started = time.monotonic()
            rejections = 0
            for attempt in range(1, LEG_MAX_ATTEMPTS + 1):
                self.last_error = ""
                tid, kind, sl_used, tp_used = place_once(i, o_sl, o_tp, market, comment)
                if not tid:
                    errors.append(self.last_error or "no ticket")
                    found = self.find_by_comment(comment, symbol)
                    # A timeout / 504 may mean the broker DID execute but has not
                    # listed it yet: look again before ever sending it twice.
                    if not found and _uncertain(errors[-1]):
                        for wait in (1.0, 1.5, 2.0):
                            time.sleep(wait)
                            found = self.find_by_comment(comment, symbol)
                            if found:
                                break
                    if found:
                        log.warning("[%s:%s] TP%d call failed but the order IS at the broker — "
                                    "adopted ticket %s (no duplicate)", msg_id, self.label, i,
                                    found["ticket_id"])
                        tid, kind = found["ticket_id"], found["kind"]
                if tid:
                    log.info("[%s:%s] %s order placed | TP%d=%s vol=%.2f ticket=%s%s",
                             msg_id, self.label, kind, i, "open" if tp_used is None else tp_used,
                             vol_each, tid, f" (attempt {attempt})" if attempt > 1 else "")
                    return {"tp_index": i, "tp": tp_used, "ticket_id": tid, "kind": kind,
                            "volume": vol_each, "entry": entry, "sl": sl_used}
                # A real broker rejection gets LEG_ATTEMPTS tries; a MetaAPI
                # outage keeps trying until LEG_OUTAGE_BUDGET_SEC is used up.
                if _uncertain(errors[-1]) or errors[-1].startswith("HTTP 5"):
                    if time.monotonic() - started >= LEG_OUTAGE_BUDGET_SEC:
                        break
                else:
                    rejections += 1
                    if rejections >= LEG_ATTEMPTS:
                        break
                time.sleep(min(0.4 * attempt, 3.0))
                # Retry at the fresh price: re-floor the stops; a limit that can no
                # longer rest goes to market — unless price is already through the
                # SL (then the setup is gone: never chase).
                px = self.get_symbol_price(symbol)
                cur2 = (px["ask"] if side == "buy" else px["bid"]) if px else None
                exit_px = (px["bid"] if side == "buy" else px["ask"]) if px else None
                if cur2 is not None:
                    # Price already AT/THROUGH the stop (on the side that triggers
                    # it): the setup is gone. A stop that is merely too close is
                    # widened to the broker floor below.
                    if (exit_px >= o_sl) if side == "sell" else (exit_px <= o_sl):
                        errors.append(f"price {exit_px:.2f} at/through SL {o_sl:.2f} — not chasing")
                        break
                    limit_ok = (entry <= cur2 - min_d) if side == "buy" else (entry >= cur2 + min_d)
                    if market or not limit_ok:
                        market = True
                        spread = max(0.0, px["ask"] - px["bid"])
                        o_sl, o_tp, _adj = _apply_stops_floor(side, cur2, o_sl, o_tp, min_d + spread)
                    else:
                        o_sl, o_tp, _adj = _apply_stops_floor(side, entry, o_sl, o_tp, min_d)
                log.warning("[%s:%s] TP%d attempt %d failed (%s) — retrying", msg_id, self.label,
                            i, attempt, errors[-1])
            leg_errors[i] = " | ".join(dict.fromkeys(errors))[:180]
            log.error("[%s:%s] TP%d NOT placed after %d attempts / %.0fs: %s", msg_id, self.label,
                      i, attempt, time.monotonic() - started, leg_errors[i])
            return None

        # All legs go to the broker AT ONCE (each REST order is ~0.3-0.7s; placing
        # them one by one delayed the last leg by seconds).
        leg_errors: dict[int, str] = {}
        self.account_error = ""
        legs = list(enumerate(levels, start=1))
        if len(legs) == 1:
            results = [place_leg(1, *levels[0])]
        else:
            with ThreadPoolExecutor(max_workers=len(legs)) as ex:
                results = list(ex.map(lambda leg: place_leg(leg[0], *leg[1]), legs))
        # A leg that still failed after its retries no longer cancels the legs
        # that DID go in — rolling them back is how whole signals were lost
        # ("no orders submitted"). Keep what is at the broker; report the rest.
        failed = [i for (i, _), r in zip(legs, results) if r is None]
        submitted: list[dict] = [r for r in results if r is not None]
        if failed:
            reasons = "; ".join(sorted(set(leg_errors.values()))) or "unknown"
            self.account_error = (f"TP{','.join(map(str, failed))} not placed: {reasons}"
                                  if submitted else f"broker: {reasons}")
            log.error("[%s:%s] %d/%d legs placed — missing TP%s", msg_id, self.label,
                      len(submitted), len(legs), ",".join(map(str, failed)))
        return submitted


# ── Module-level default client + back-compatible single-account API ──────────
# The single-account path (and any external caller) keeps using these functions;
# they delegate to a default client built from the environment.
_default_client = MetaApiClient(_TOKEN, _ACCOUNT, dry_run=DRY_RUN, label="primary")


def get_symbol_price(symbol: str) -> dict | None:
    return _default_client.get_symbol_price(symbol)


def place_market_order_full(side: Side, symbol: str, volume: float,
                            sl: float, tp: float, comment: str = "") -> str | None:
    return _default_client.place_market_order_full(side, symbol, volume, sl, tp, comment)


def place_limit_order(side: Side, symbol: str, volume: float, entry: float,
                      sl: float, tp: float, current_price: float | None = None,
                      comment: str = "") -> tuple[str | None, str | None]:
    return _default_client.place_limit_order(side, symbol, volume, entry, sl, tp,
                                             current_price, comment)


def modify_position_sl(position_id: str, new_sl: float,
                       take_profit: float | None = None) -> bool:
    return _default_client.modify_position_sl(position_id, new_sl, take_profit)


def cancel_order(order_id: str) -> bool:
    return _default_client.cancel_order(order_id)


def close_position(position_id: str) -> bool:
    return _default_client.close_position(position_id)


def get_open_positions(symbol: str | None = None) -> list[dict] | None:
    return _default_client.get_open_positions(symbol)


def get_pending_orders(symbol: str | None = None) -> list[dict] | None:
    return _default_client.get_pending_orders(symbol)


def submit_signal_orders(side: Side, symbol: str, entry: float, sl: float,
                         tps: list[float], total_volume: float,
                         msg_id: int, plan: dict | None = None) -> list[dict]:
    return _default_client.submit_signal_orders(side, symbol, entry, sl, tps,
                                                total_volume, msg_id, plan)
