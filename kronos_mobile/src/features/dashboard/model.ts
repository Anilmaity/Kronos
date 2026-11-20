// Dashboard data shapes (GET_USER_DATA) and the pure logic of
// kronos_frontend/app/(main)/dashboard/_components/StrategyTable.tsx / StrategyBox.tsx / PositionRows.tsx.
// Units: every P&L field here is already USD (the backend applies the 100 oz contract), see
// Kronos_Backend/apis/schema/types/pnl.py. Decimal fields arrive as strings.
import { matchesSource, type StrategySource } from "@/features/copytrade/sources";

export type Trigger = {
  id: string;
  createdAt: string;
  modifiedAt: string;
  triggerType: string;
  triggerPrice: string;
  orderType: string;
  side: string;
  status: string;
  quantity: string;
};

export type Order = {
  id: string;
  createdAt: string;
  symbol: string;
  price: string;
  condition: string;
  quantity: string;
  orderType: string;
  status: string;
  reason: string;
};

export type Position = {
  id: string;
  symbol: string;
  quantity: string;
  profitLoss: number;
  avgBuyPrice: string;
  avgSellPrice: string;
  totalValue: number;
  ltp: number;
  triggers: Trigger[];
  Orders: Order[];
};

export type UserStrategy = {
  id: string;
  name: string;
  isActive: boolean;
  multiplyer: number;
  lotSize: string | null;
  tradeSlUsd: string | null;
  maxSlPerTradeUsd: string | null;
  createdAt: string;
  activePositionsCount: number;
  totalPositionCount: number;
  totalProfitLoss: number;
  realizedProfitLoss: number | null;
  strategy: { id: string; isActive: boolean; capitalRequired: string } | null;
  positions: Position[];
};

export type Broker = {
  id: string;
  isActive: boolean;
  name: string | null;
  label: string | null;
  accountHolderName: string | null;
  marginAvailable: string | null;
  dailyDdFloor: string | null;
  maxDdFloor: string | null;
  dailyDdOffset: string | null;
  maxDdOffset: string | null;
  ddStatus: string | null;
  ddEquity: string | null;
  ddEquityAt: string | null;
  ddBlockedDay: string | null;
  userstrategys: UserStrategy[];
};

/** Account display name, as the web passes it to rows: `exchange.label || exchange.name`. */
export const brokerLabel = (b: Pick<Broker, "label" | "name">) => b.label || b.name || "";

/** A copy-trade tab keeps only that family's rows and drops accounts left empty. */
export const filterBySource = (brokers: Broker[], source?: StrategySource): Broker[] =>
  source
    ? brokers
        .map((b) => ({ ...b, userstrategys: b.userstrategys.filter((s) => matchesSource(s, source)) }))
        .filter((b) => b.userstrategys.length > 0)
    : brokers;

/** Rows the user removed from a copy-trade tab (a per-device view setting) are hidden. */
export const visibleBrokers = (brokers: Broker[], removedIds: string[]): Broker[] =>
  brokers
    .map((b) => ({ ...b, userstrategys: b.userstrategys.filter((s) => !removedIds.includes(s.id)) }))
    .filter((b) => b.userstrategys.length > 0);

/** The 3 s equity poll: merge each account's live drawdown fields over the table. */
export const mergeEquity = (brokers: Broker[], live: (Partial<Broker> & { id: string })[]): Broker[] => {
  const m = new Map(live.map((b) => [b.id, b]));
  return brokers.map((b) => (m.has(b.id) ? { ...b, ...m.get(b.id) } : b));
};

export type Totals = { total: number; closed: number; open: number; openTrades: number; rows: number };

const sumStrategies = (list: UserStrategy[]): Totals => {
  const total = list.reduce((n, s) => n + Number(s.totalProfitLoss ?? 0), 0);
  const closed = list.reduce((n, s) => n + Number(s.realizedProfitLoss ?? 0), 0);
  return {
    total,
    closed,
    open: total - closed,
    openTrades: list.reduce((n, s) => n + Number(s.activePositionsCount ?? 0), 0),
    rows: list.length,
  };
};

/** StrategyTable footer: Total, Closed (realized) and Open (= total − closed) for the visible rows. */
export const totals = (brokers: Broker[]): Totals => sumStrategies(brokers.flatMap((b) => b.userstrategys));

export const accountTotals = (b: Broker): Totals => sumStrategies(b.userstrategys);

// ── Positions ────────────────────────────────────────────────────────────────
export const isOpen = (p: Position) => Number(p.quantity) !== 0;

/** LONG when avgBuyPrice > 0, SHORT when avgSellPrice > 0 (backend pnl.py: the writer sets only the
 *  side it opened). */
export const positionSide = (p: Position): "BUY" | "SELL" | null =>
  Number(p.avgBuyPrice) > 0 ? "BUY" : Number(p.avgSellPrice) > 0 ? "SELL" : null;

/** Entry price on whichever side was opened (backend position_notional), as the API string. */
export const positionEntry = (p: Position): string =>
  Number(p.avgBuyPrice) > 0 ? p.avgBuyPrice : Number(p.avgSellPrice) > 0 ? p.avgSellPrice : p.avgBuyPrice;

/** A max-hold exit is CUSTOM + orderType TIME_EXIT and its triggerPrice is a UNIX epoch, not a price. */
export const isTimeExit = (t: Pick<Trigger, "triggerType" | "orderType">) => t.triggerType === "CUSTOM" && t.orderType === "TIME_EXIT";

/** The value column of a trigger: the price as the API sends it, or a TIME_EXIT's epoch as local time. */
export const triggerValue = (t: Trigger): string => {
  if (!isTimeExit(t)) return t.triggerPrice;
  const d = new Date(Number(t.triggerPrice) * 1000);
  return Number.isFinite(d.getTime())
    ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    : t.triggerPrice;
};

const EXIT_LABEL: Record<string, string> = {
  STOPLOSS: "SL",
  TARGET: "TP",
  TRAILING_STOPLOSS_POINTS: "Trail SL",
  TRAILING_STOPLOSS_SUM: "Trail SL",
  SUM_STOPLOSS: "SL",
  SUM_TARGET: "TP",
};

export type PendingExit = { label: string; value: string; kind: "sl" | "tp" | "time" };

/** The pending exits of a position as short chips: SL / TP / Trail SL prices and a TIME_EXIT time. */
export const pendingExits = (p: Position): PendingExit[] =>
  p.triggers
    .filter((t) => t.status === "PENDING")
    .flatMap((t): PendingExit[] => {
      if (isTimeExit(t)) return [{ label: "Exit at", value: triggerValue(t), kind: "time" }];
      const label = EXIT_LABEL[t.triggerType];
      if (!label) return [];
      return [{ label, value: t.triggerPrice, kind: label === "TP" ? "tp" : "sl" }];
    });

/** PositionRows Order "Amount": quantity × price × 100 oz (XAUUSD contract size). */
export const CONTRACT_SIZE = 100;
export const orderAmount = (o: Pick<Order, "quantity" | "price">) =>
  Number(o.quantity) * Number.parseFloat(o.price) * CONTRACT_SIZE;

/** StrategyBox "Required Capital": capitalRequired × multiplier (both parseInt, as the web). */
export const requiredCapital = (us: Pick<UserStrategy, "multiplyer" | "strategy">) =>
  parseInt(us.strategy?.capitalRequired ?? "", 10) * parseInt(String(us.multiplyer), 10);

/** Copy-trade P&L split, shown only when realizedProfitLoss is known. */
export const closedOpen = (us: Pick<UserStrategy, "totalProfitLoss" | "realizedProfitLoss">) =>
  us.realizedProfitLoss == null ? null : { closed: us.realizedProfitLoss, open: us.totalProfitLoss - us.realizedProfitLoss };

/** Route params of the row menu's Strategy data links (web: /strategy-data?us=<id>&view=<view>&name=<name>;
 *  the strategy-data screen uses `name` for its title). */
export const strategyDataParams = (userStrategyId: string, view: "backtest" | "paper", name: string) => ({ us: userStrategyId, view, name });

/** Delete Strategy: an active strategy is exited first (as on the web), but sequentially, and a failed
 *  exit (Ok false) stops the delete, which would otherwise cascade the DB rows of positions still open at
 *  the broker. A thrown exit (network, "Session refreshed") propagates and nothing is deleted. */
export async function exitThenDelete(isActive: boolean, exit: () => Promise<boolean>, del: () => Promise<unknown>): Promise<"deleted" | "exitFailed"> {
  if (isActive && !(await exit())) return "exitFailed";
  await del();
  return "deleted";
}

/** Multiplier choices of the web row menu (1x–15x). */
export const MULTIPLIERS = Array.from({ length: 15 }, (_, i) => i + 1);
