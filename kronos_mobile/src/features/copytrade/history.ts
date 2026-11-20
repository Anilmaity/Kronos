// Pure helpers copied from kronos_frontend/app/(main)/dashboard/_components/CopyTradeHistory.tsx.
import type { Tone } from "@/components/ui";
import { parseApiDate } from "@/features/dashboard/format";

export interface HistoryOrder {
  account: string;
  tpIndex: number;
  kind: string;
  volume: number | null;
  entry: number | null;
  fillPrice: number | null;
  sl: number | null;
  tp: number | null;
  brokerState: string | null;
  realizedPnl: number | null;
  createdAt: string | null;
  closedAt: string | null;
  ticketId: string;
}

export interface HistorySignal {
  msgId: string | null;
  postedAt: string | null;
  side: string;
  entryLow: number | null;
  entryHigh: number | null;
  sl: number | null;
  tps: number[];
  totalVolume: number | null;
  status: string | null;
  closeReason: string | null;
  realizedPnl: number | null;
  closedAt: string | null;
  raw: string | null;
  traded: boolean;
  rejectionReason: string | null;
  orders: HistoryOrder[];
}

const IST = "Asia/Kolkata";
const IST_MS = 330 * 60 * 1000; // IST has no DST

/** YYYY-MM-DD in IST. The web uses toLocaleDateString("en-CA", {timeZone: IST}); this is the same day
 *  computed by arithmetic so grouping never depends on the phone's ICU locale data. */
export const dayKey = (iso: string) => new Date(parseApiDate(iso).getTime() + IST_MS).toISOString().slice(0, 10);

export const dayLabel = (key: string) =>
  new Date(`${key}T12:00:00+05:30`).toLocaleDateString("en-IN", {
    timeZone: IST,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const time = (iso: string | null) =>
  iso ? parseApiDate(iso).toLocaleTimeString("en-IN", { timeZone: IST, hour: "2-digit", minute: "2-digit" }) : "—";

export const px = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toFixed(2));

/** Signed P&L text ("+12.50", "-3.10", "—"). */
export const pnlText = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}`);

const RESULT: Record<string, string> = {
  broker_tp: "TP hit",
  broker_sl: "SL hit",
  broker_cancelled: "Not filled",
  tp3: "All TPs (channel)",
  sl: "SL (channel)",
  channel_close: "Closed by channel",
  expired: "Expired (12h)",
  superseded: "Replaced by next signal",
  breakeven_exit: "Breakeven exit",
};

export const signalResult = (s: HistorySignal): { text: string; tone: Tone } => {
  if (!s.traded) return { text: "Not traded", tone: "muted" };
  const reason = s.closeReason || (s.status?.startsWith("closed_") ? s.status.slice(7) : null);
  if (!reason) return { text: "Open", tone: "accent" };
  return { text: RESULT[reason] ?? reason, tone: "secondary" };
};

const ORDER_STATE: Record<string, string> = {
  filled: "Open",
  pending: "Pending",
  closed: "Closed",
  cancelled: "Cancelled (not filled)",
};
export const orderState = (s: string | null) => ORDER_STATE[s ?? ""] ?? s ?? "—";

export const tpLabel = (tpIndex: number) =>
  tpIndex > 100 ? `TP${tpIndex % 100} re-entry ${Math.floor(tpIndex / 100)}` : `TP${tpIndex}`;

export const entryText = (s: HistorySignal) =>
  s.entryLow === s.entryHigh ? px(s.entryLow) : `${px(s.entryLow)} – ${px(s.entryHigh)}`;

export const tpsText = (tps: number[]) => (tps.length ? tps.map((t) => t.toFixed(2)).join(" · ") : "—");

export const historyTotals = (rows: HistorySignal[] | null) => {
  const traded = (rows ?? []).filter((r) => r.traded);
  const closed = traded.filter((r) => r.realizedPnl !== null);
  return {
    signals: rows?.length ?? 0,
    traded: traded.length,
    wins: closed.filter((r) => (r.realizedPnl ?? 0) > 0).length,
    losses: closed.filter((r) => (r.realizedPnl ?? 0) < 0).length,
    pnl: closed.reduce((n, r) => n + (r.realizedPnl ?? 0), 0),
  };
};

export type HistoryDay = { day: string; signals: HistorySignal[]; traded: number; pnl: number | null };

/** Signals grouped by IST day in arrival order (the API sends newest first); pnl null when none is booked. */
export const groupByDay = (rows: HistorySignal[]): HistoryDay[] => {
  const m = new Map<string, HistorySignal[]>();
  for (const r of rows) {
    if (!r.postedAt) continue;
    const k = dayKey(r.postedAt);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return Array.from(m.entries()).map(([day, signals]) => ({
    day,
    signals,
    traded: signals.filter((s) => s.traded).length,
    pnl: signals.some((s) => s.realizedPnl !== null) ? signals.reduce((n, s) => n + (s.realizedPnl ?? 0), 0) : null,
  }));
};

export type AccountOrders = { account: string; orders: HistoryOrder[]; pnl: number | null };

/** A signal's orders per account, with the account's P&L (null when no leg is booked). */
export const ordersByAccount = (s: HistorySignal): AccountOrders[] =>
  Array.from(new Set(s.orders.map((o) => o.account))).map((account) => {
    const orders = s.orders.filter((o) => o.account === account);
    const hasPnl = orders.some((o) => o.realizedPnl !== null);
    return { account, orders, pnl: hasPnl ? orders.reduce((n, o) => n + (o.realizedPnl ?? 0), 0) : null };
  });

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
