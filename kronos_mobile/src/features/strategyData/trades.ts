// Pure logic of /strategy-data, copied from kronos_frontend/app/(main)/strategy-data/_components/main.tsx
// and DayChart.tsx. Trade times are UTC epoch seconds; days are UTC days by entry time.
import type { CalendarPayload } from "@/features/reports/types";

export interface Trade {
  entryTime: number;
  exitTime: number;
  side: string;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  pnlUsd: number;
  outcome: string;
  note: string;
}

export interface Result {
  status: string;
  progressPct: number | null;
  error: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  baseLot: number | null;
  trades: Trade[];
}

export const VIEWS = ["backtest", "paper", "live", "lab"] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_LABEL: Record<View, string> = { backtest: "Backtest", paper: "Paper", live: "Live", lab: "Lab" };
export const LOTS = [0.01, 0.04, 0.1, 0.12];
export const VIEW_NOTE: Record<View, string> = {
  backtest: "Replay of the strategy's own code over the last two months.",
  paper: "Every signal the strategy fired (placed or rejected), played forward on 1-minute candles to its stop or target.",
  lab: "Research version from the lab (averaging ping-pong). Display only: the live engine cannot trade it.",
  live: "Closed positions on the broker account.",
};
export const ACCOUNT_USD = 10000; // percentages are of the $10k demo account
export const POLL_MS = 5000;

/** The `view` route param, as the web page.tsx reads it. */
export const normalizeView = (v: unknown): View => (v === "paper" || v === "live" || v === "lab" ? v : "backtest");

export const utcDay = (epoch: number) => new Date(epoch * 1000).toISOString().slice(0, 10);
export const utcTime = (epoch: number) => new Date(epoch * 1000).toISOString().slice(11, 16);

export const toPayload = (trades: Trade[]): CalendarPayload => {
  const byDay = new Map<string, { pnlUsd: number; trades: number }>();
  trades.forEach((t) => {
    const d = byDay.get(utcDay(t.entryTime)) ?? { pnlUsd: 0, trades: 0 };
    d.pnlUsd += t.pnlUsd;
    d.trades += 1;
    byDay.set(utcDay(t.entryTime), d);
  });
  const days = Array.from(byDay, ([date, v]) => ({ date, ...v }));
  return {
    days,
    monthPnlUsd: days.reduce((s, d) => s + d.pnlUsd, 0),
    monthTrades: trades.length,
    winDays: days.filter((d) => d.pnlUsd > 0).length,
    lossDays: days.filter((d) => d.pnlUsd < 0).length,
    accounts: [],
  };
};

/** The lot the dollars are shown at: the chosen chip, else the results' own lot. null on Live (real fills). */
export const shownLotOf = (baseLot: number | null, lot: number | null): number | null => (baseLot ? lot ?? baseLot : null);

/** pnlUsd x shownLot / baseLot. Live (baseLot null) is never rescaled. */
export const rescale = (trades: Trade[], baseLot: number | null, lot: number | null): Trade[] => {
  const shownLot = shownLotOf(baseLot, lot);
  const k = baseLot && shownLot ? shownLot / baseLot : 1;
  return trades.map((t) => ({ ...t, pnlUsd: t.pnlUsd * k }));
};

/** Lot chips: the results' lot plus the fixed set, de-duplicated, ascending. */
export const lotChoices = (baseLot: number) => Array.from(new Set([baseLot, ...LOTS])).sort((a, b) => a - b);

/** Trade-table P&L: "+$8.00" / "-$24.00" (zero counts as "+"). */
export const fmtTradeUsd = (n: number) => `${n >= 0 ? "+" : "-"}$${Math.abs(n).toFixed(2)}`;

export const isBusy = (r: Result | null) => r?.status === "PENDING" || r?.status === "RUNNING";

/** The status line next to the Run backtest button. */
export const backtestStatusText = (r: Result): string => {
  if (r.status === "NONE") return "No backtest yet for this strategy.";
  if (isBusy(r)) return `Backtest ${r.status.toLowerCase()} - ${Math.round(r.progressPct ?? 0)}%`;
  if (r.status === "DONE") return `Covers ${r.periodStart} to ${r.periodEnd}`;
  if (r.status === "FAILED" || r.status === "CANCELLED") return `Backtest ${r.status.toLowerCase()}${r.error ? `: ${r.error.slice(0, 160)}` : ""}`;
  return "";
};

// ── Day chart (DayChart.tsx) ───────────────────────────────────────────────
// Operator chart style (same as /chart): green up / black down on #DBDBDB, no grid.
export const CHART_UP = "#089981";
export const CHART_DOWN = "#000000";

export const dayStartOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;

export type DayMarker = {
  time: number;
  position: "belowBar" | "aboveBar";
  shape: "arrowUp" | "arrowDown" | "circle";
  color: string;
  text: string;
}

/** An arrow at every entry and a circle at every exit, snapped to its minute bar, sorted by time. */
export const dayMarkers = (trades: Trade[], dayStart: number): DayMarker[] => {
  const snap = (t: number) => t - (t % 60);
  const markers: DayMarker[] = [];
  trades.forEach((t, i) => {
    const buy = t.side === "BUY";
    markers.push({
      time: snap(t.entryTime),
      position: buy ? "belowBar" : "aboveBar",
      shape: buy ? "arrowUp" : "arrowDown",
      color: buy ? "#007AFF" : "#FF3B30",
      text: `${i + 1} ${t.side}`,
    });
    markers.push({
      time: snap(Math.min(t.exitTime - 1, dayStart + 86399)),
      position: buy ? "aboveBar" : "belowBar",
      shape: "circle",
      color: t.pnlUsd >= 0 ? CHART_UP : "#FF3B30",
      text: `${i + 1} ${fmtTradeUsd(t.pnlUsd)}`,
    });
  });
  return markers.sort((a, b) => Number(a.time) - Number(b.time));
};
