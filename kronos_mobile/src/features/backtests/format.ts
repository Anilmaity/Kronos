// Pure helpers for the Backtests screen. fmtNum / fmtSigned / pnlColor are copied from kronos_frontend/utils/format.ts.
import type { Tone } from "@/components/ui";

type Num = string | number | null | undefined;

export type BacktestReport = {
  id: string;
  strategyId: string;
  strategyName: string;
  runLabel: string;
  periodStart: string | null;
  periodEnd: string | null;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: string | null;
  pnlPts: string | null;
  maxDdPts: string | null;
  avgWinPts: string | null;
  avgLossPts: string | null;
  profitFactor: string | null;
  expectancyPts: string | null;
  sourceCsv: string | null;
  notes: string | null;
};

/** Fixed-digit number, "—" for empty/invalid. */
export const fmtNum = (v: Num, digits = 2): string => {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return "—";
  return n.toFixed(digits);
};

/** Like fmtNum but with an explicit "+" for non-negative values. */
export const fmtSigned = (v: Num, digits = 2): string => {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return "—";
  return (n >= 0 ? "+" : "") + n.toFixed(digits);
};

/** The web's pnlColor as a theme tone: down below zero, up otherwise (zero included), muted for empty/invalid. */
export const pnlTone = (v: Num): Tone => {
  if (v === null || v === undefined || v === "") return "muted";
  const n = Number(v);
  if (Number.isNaN(n)) return "muted";
  return n < 0 ? "down" : "up";
};

/** The web's Period cell. */
export const fmtPeriod = (r: Pick<BacktestReport, "periodStart" | "periodEnd">): string =>
  r.periodStart && r.periodEnd ? `${r.periodStart} → ${r.periodEnd}` : "—";
