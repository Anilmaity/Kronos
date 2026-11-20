// Types and pure helpers for the Manager Backtest screen.
// Types and isActiveStatus: kronos_frontend/app/(main)/manager-backtest/_components/types.ts.
// fmt, fmtRejected: ResultsPanel.tsx. toSeries: EquityChart.tsx. numOrNull, PLACEHOLDERS and the run
// variables: NewRunCard.tsx. Poll intervals: main.tsx and ResultsPanel.tsx.
import type { Tone } from "@/components/ui";
import { parseApiDate } from "@/features/manager/helpers";

/** The web's `new Date(iso).toLocaleString()` for createdAt / finishedAt. */
export const fmtLocal = (iso: string) => parseApiDate(iso).toLocaleString();

export type RunStatus = "PENDING" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED";

export interface RunSummary {
  id: string;
  label: string;
  status: RunStatus;
  progressPct: number;
  phase: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
}

export interface ArmSummary {
  pnl_pts: number;
  pnl_usd: number;
  trades: number;
  win_rate: number;
  max_dd_pts: number;
  profit_factor: number | null;
}

// Points are sizing-invariant (the primary fidelity signal); USD is matched to an inferred live
// risk-per-trade and is only present when that inference succeeded (live_risk_usd_inferred).
export interface PointsStats {
  pnl_pts: number;
  trades: number;
  win_rate: number;
  profit_factor: number | null;
}

export interface UsdStats {
  pnl_usd: number;
  trades: number;
  win_rate: number;
}

export interface DeltaStats {
  points: { pnl_pts: number; trades: number; win_rate: number };
  usd?: UsdStats;
}

export interface StrategyReconciliation {
  live_generated: number;
  live_placed: number;
  rejected: Record<string, number>;
  sim_trades: number;
}

export interface PerStrategyEntry {
  sim: { points: PointsStats; usd?: UsdStats };
  live: { points: PointsStats; usd?: UsdStats } | null;
  delta: DeltaStats | null;
  reconciliation: StrategyReconciliation | "unavailable";
}

export interface RunResult {
  summary: { gated: ArmSummary; ungated?: ArmSummary };
  per_strategy: Record<string, PerStrategyEntry>;
  equity_curve: { gated: [string, number][]; ungated?: [string, number][] };
  s5_resolution: { n_ambiguous: number; n_flipped: number; n_unresolved: number; pnl_delta_pts: number };
  trades_csv: string;
  notes: string[];
  kill_trips: string[];
  paused_pct: Record<string, number>;
  live_risk_usd_inferred: number | null;
}

export interface RunDetail extends RunSummary {
  params: Record<string, unknown>;
  result: RunResult | null;
  error: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export const isActiveStatus = (s: RunStatus) => s === "PENDING" || s === "RUNNING";

export const ACTIVE_POLL_MS = 10_000; // runs list while any run is PENDING/RUNNING
export const IDLE_POLL_MS = 60_000; // runs list otherwise
export const DETAIL_POLL_MS = 10_000; // selected run, only while active

/** RunsTable STATUS_COLORS as tones (tv-text-soft is text-3, "muted"). */
export const STATUS_TONE: Record<RunStatus, Tone> = {
  PENDING: "muted",
  RUNNING: "accent",
  DONE: "up",
  FAILED: "down",
  CANCELLED: "muted",
};

export const fmt = (n: number | null | undefined, digits = 2) => (n === null || n === undefined ? "—" : n.toFixed(digits));

export const fmtRejected = (rejected: Record<string, number>) => {
  const entries = Object.entries(rejected).filter(([, n]) => n > 0);
  if (entries.length === 0) return "none";
  return entries.map(([reason, n]) => `${reason}:${n}`).join(", ");
};

/**
 * Cumulative-equity points keyed by exit time. Lightweight-charts requires strictly ascending unique
 * timestamps: collapse same-second exits to the last value.
 */
export const toSeries = (points: [string, number][]) => {
  const bySec = new Map<number, number>();
  for (const [iso, cum] of points) bySec.set(Math.floor(parseApiDate(iso).getTime() / 1000), cum);
  return Array.from(bySec.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([time, value]) => ({ time, value }));
};

// Server-side defaults (RunManagerBacktest falls back to ManagerConfig + engine defaults when a field is empty).
export const PLACEHOLDERS = {
  spreadPts: "0.30",
  slippagePts: "0.10",
  lots: "0.02",
  killSwitchUsd: "150",
  maxConcurrent: "3",
  regimeCadenceMin: "5",
};

export const numOrNull = (s: string) => {
  if (s.trim() === "") return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
};

export type RunForm = {
  periodStart: string; // "YYYY-MM-DD" or ""
  periodEnd: string;
  label: string;
  spreadPts: string;
  slippagePts: string;
  lots: string;
  killSwitchUsd: string;
  maxConcurrent: string;
  regimeCadenceMin: string;
  includeUngated: boolean;
};

/** The web's handleRun validation + variables. */
export function runVariables(f: RunForm) {
  if (!f.periodStart || !f.periodEnd) return { ok: false as const, error: "Start and end dates are required." };
  return {
    ok: true as const,
    variables: {
      periodStart: f.periodStart,
      periodEnd: f.periodEnd,
      label: f.label.trim() || null,
      spreadPts: numOrNull(f.spreadPts),
      slippagePts: numOrNull(f.slippagePts),
      lots: numOrNull(f.lots),
      killSwitchUsd: numOrNull(f.killSwitchUsd),
      maxConcurrent: numOrNull(f.maxConcurrent) !== null ? Math.trunc(Number(f.maxConcurrent)) : null,
      regimeCadenceMin: numOrNull(f.regimeCadenceMin) !== null ? Math.trunc(Number(f.regimeCadenceMin)) : null,
      includeUngated: f.includeUngated,
    },
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A picked calendar day as the web's <input type="date"> value ("YYYY-MM-DD", the phone's local date). */
export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "YYYY-MM-DD" back to a local Date for the picker; null when empty or malformed. */
export const fromDateKey = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
