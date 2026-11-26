"""An account MetaAPI says does not exist is left alone (60s, doubling) instead of
being polled every few seconds — the 404 flood that got the whole MetaAPI user
throttled with 429 in Nov 2026. Any success clears the pause."""
import metaapi_orders as mx

ACC = "fdac0a19-1320-4474-be53-85bc2c1f8505"


class _Resp:
    def __init__(self, status, text):
        self.status_code, self.text, self.ok = status, text, status < 400

    def raise_for_status(self):
        if not self.ok:
            raise mx.requests.HTTPError(str(self.status_code))

    def json(self):
        return []


def test_not_found_pauses_then_doubles_then_clears(monkeypatch):
    answers, calls = [], []

    def fake_request(method, url, **kw):          # what requests does: run the response hook
        calls.append(url)
        resp = _Resp(*answers.pop(0))
        kw["hooks"]["response"](resp)
        return resp

    clock = [1000.0]
    monkeypatch.setattr(mx.requests, "request", fake_request)
    monkeypatch.setattr(mx.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(mx, "_gone", {})
    c = mx.MetaApiClient("tok", ACC, label="t")
    c._trading_url = "https://mt-client-api-v1.london.agiliumtrade.ai"
    gone = f'{{"error":"NotFoundError","message":"Account id {ACC} is not found."}}'

    answers.append((404, gone))
    assert c.get_open_positions() is None
    assert c.get_pending_orders() is None and len(calls) == 1   # paused: no request sent

    clock[0] += 61
    answers.append((404, gone))
    assert c.get_open_positions() is None and len(calls) == 2  # tried again, still gone
    clock[0] += 61
    assert c.get_open_positions() is None and len(calls) == 2  # second pause is 120s

    clock[0] += 60
    answers.append((200, "[]"))
    assert c.get_open_positions() == [] and mx._gone == {}     # redeployed: back to normal


def test_other_404_does_not_pause(monkeypatch):
    monkeypatch.setattr(mx, "_gone", {})
    c = mx.MetaApiClient("tok", ACC, label="t")
    c._watch(_Resp(404, '{"error":"NotFoundError","message":"Symbol XAUUSD not found"}'))
    assert mx._gone == {}
