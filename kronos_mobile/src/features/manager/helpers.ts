// Types and pure helpers for the Strategy Manager tab.
// Types, parseJson, killSwitchTripped, the colour maps and the config validation are copied from
// kronos_frontend/app/(main)/manager/_components/main.tsx; formatCapital from
// kronos_frontend/utils/FormatCapital.ts; fmtDateTime and fmtNumber from kronos_frontend/utils/format.ts.
import type { Tone } from "@/components/ui";

export type ArmMode = "OFF" | "PAPER" | "LIVE";
export type MasterMode = "ON" | "OFF";
export type VolRegime = "LOW" | "NORMAL" | "HIGH" | "EXTREME";

export interface ManagerConfig {
  id: string;
  masterMode: MasterMode;
  killSwitchLossUsd: string; // GraphQL Decimal arrives as string
  maxConcurrentPositions: number;
  state: string; // JSONString
  modifiedAt: string;
}

export interface ManagedStrategy {
  id: string;
  slot: string;
  policyKey: string;
  policyParams: string; // JSONString
  armMode: ArmMode;
  liveEligible: boolean;
  desiredActive: boolean;
  lastReason: string;
  lastEvaluatedAt: string | null;
  strategyName: string | null;
  // Sum of today's (IST) realized_profit_loss, shown by the web with formatCapital as is.
  todayPnl: number | null;
  openPositions: number | null;
  userStrategy: {
    id: string;
    name: string;
    brokerName: string | null;
    isActive: boolean;
    deployed: boolean;
  };
}

export interface RegimeSnapshot {
  id: string;
  createdAt: string;
  symbol: string;
  d1Bias: string;
  h4Bias: string;
  volRegime: VolRegime;
  trendRegime: "TRENDING" | "RANGING" | "MIXED";
  session: "ASIA" | "LONDON" | "NY" | "OVERLAP" | "ROLLOVER";
  marketClosed: boolean;
  details: string; // JSONString
}

export interface RegimeHistoryPoint {
  id: string;
  createdAt: string;
  d1Bias: string;
  h4Bias: string;
  volRegime: VolRegime;
  trendRegime: RegimeSnapshot["trendRegime"];
  session: RegimeSnapshot["session"];
  marketClosed: boolean;
}

export interface ManagerAction {
  id: string;
  createdAt: string;
  action: "START" | "PAUSE" | "KILL_SWITCH" | "INFO";
  reason: string;
  managedStrategy: { id: string; slot: string; strategyName: string | null } | null;
}

/** Web tooltip on the "Paper ceiling" chip. */
export const PAPER_CEILING_TEXT = "Not live-eligible: no positive held-out backtest verdict yet. PAPER is the ceiling.";

// ── Copied web formatters ───────────────────────────────────────────────────

/** kronos_frontend/utils/FormatCapital.ts formatCapital. */
export const formatCapital = (capital: number): string => {
  const prefix = "$ ";
  if (!Number.isFinite(capital)) return `${prefix}0`;
  const minus = Math.sign(capital) === -1 ? "-" : "";
  const absCapital = Math.abs(capital);
  if (absCapital < 1000) return `${prefix}${minus}${absCapital}`;
  if (absCapital < 100000) return `${prefix}${minus}${Math.floor(absCapital / 1000)}k`;
  if (absCapital < 10000000) return `${prefix}${minus}${Number((absCapital / 100000).toFixed(2))}L`;
  return `${prefix}${minus}${Number((absCapital / 10000000).toFixed(2))}Cr`;
};

/**
 * Backend DateTimes carry microseconds ("…T10:11:12.123456", naive IST here since USE_TZ=False). V8 reads
 * only the first three fraction digits; trim to three so Hermes parses exactly what the browser does.
 * No offset = the phone's local time, as in the browser.
 */
export const parseApiDate = (s: string): Date => new Date(s.replace(/(\.\d{3})\d+/, "$1"));

/** Short "Mon DD HH:MM" in the device locale, "—" for empty/invalid (web fmtDateTime). */
export const fmtDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = parseApiDate(iso);
  if (isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })} ${d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

/** Adaptive-precision number for regime metrics (web fmtNumber). */
export const fmtNumber = (value: any): string => {
  if (typeof value === "number") return Math.abs(value) >= 100 ? value.toFixed(1) : value.toFixed(3);
  return String(value);
};

// ── Copied page helpers ─────────────────────────────────────────────────────

export const parseJson = (raw: string | null | undefined): Record<string, any> => {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

/** Kill-switch trip is stored in ManagerConfig.state JSON by the manager loop. */
export const killSwitchTripped = (state: Record<string, any>): boolean =>
  Object.entries(state).some(([key, value]) => /kill|trip/i.test(key) && !!value);

export const biasTone = (bias: string): Tone => {
  const b = (bias || "").toLowerCase();
  if (b === "bullish" || b === "long") return "up";
  if (b === "bearish" || b === "short") return "down";
  return "muted";
};

export const volTone = (vol: string): Tone => {
  switch (vol) {
    case "NORMAL":
      return "up";
    case "HIGH":
      return "warn";
    case "EXTREME":
      return "down";
    default:
      return "muted";
  }
};

export const actionTone = (action: string): Tone => {
  switch (action) {
    case "START":
      return "up";
    case "PAUSE":
      return "warn";
    case "KILL_SWITCH":
      return "down";
    default:
      return "muted";
  }
};

/** History-strip bar height (px), as the web's 24h strip. */
export const volBarHeight = (vol: string): number =>
  vol === "EXTREME" ? 24 : vol === "HIGH" ? 18 : vol === "NORMAL" ? 12 : 7;

/** The web's pnlCell text: formatCapital(Number(v.toFixed(2))) with null as 0. */
export const todayPnlText = (value: number | null | undefined): string => {
  const v = Number(value ?? 0);
  return formatCapital(Number(v.toFixed(2)));
};

/** The web's pnlCell colour: red below zero, green otherwise (zero included). */
export const todayPnlTone = (value: number | null | undefined): Tone => (Number(value ?? 0) < 0 ? "down" : "up");

/** Master-bar "Kill-switch" value, e.g. "−$250/day". */
export const killSwitchText = (config: Pick<ManagerConfig, "killSwitchLossUsd"> | null): string =>
  `−$${config ? Number(config.killSwitchLossUsd).toFixed(0) : "—"}/day`;

/** Regime details shown under the chips: number/string values only, first 8, as the web. */
export const regimeDetailEntries = (details: string | null | undefined): [string, unknown][] =>
  Object.entries(parseJson(details))
    .filter(([, v]) => typeof v === "number" || typeof v === "string")
    .slice(0, 8);

/** Config form validation (kill-switch USD, max concurrent): same rules and messages as the web's handleSaveConfig. */
export function validateConfig(
  killSwitchInput: string,
  maxPosInput: string,
): { ok: true; killSwitch: number; maxPos: number } | { ok: false; error: string } {
  const killSwitch = Number(killSwitchInput);
  const maxPos = Number(maxPosInput);
  if (!isFinite(killSwitch) || killSwitch <= 0) return { ok: false, error: "Kill-switch loss must be a positive dollar amount" };
  if (!Number.isInteger(maxPos) || maxPos < 1) return { ok: false, error: "Max concurrent positions must be an integer of at least 1" };
  return { ok: true, killSwitch, maxPos };
}

// ── Native-only risk summary (the web shows these numbers per card, not totalled) ──

/**
 * Soft daily brake in USD from ManagerConfig.state.soft_brake_usd (the manager loop's key);
 * null when absent or 0, which the manager treats as disabled.
 */
export const softBrakeUsd = (state: Record<string, any>): number | null => {
  const v = Number(state?.soft_brake_usd);
  return Number.isFinite(v) && v > 0 ? v : null;
};

/**
 * Open positions and today's P&L summed over LIVE-armed strategies only: the manager's kill-switch,
 * soft brake and max-concurrent cap count LIVE strategies, never PAPER ones.
 */
export function liveTotals(strategies: Pick<ManagedStrategy, "armMode" | "openPositions" | "todayPnl">[]) {
  let open = 0;
  let pnl = 0;
  let count = 0;
  for (const s of strategies) {
    if (s.armMode !== "LIVE") continue;
    count += 1;
    open += Number(s.openPositions ?? 0);
    pnl += Number(s.todayPnl ?? 0);
  }
  return { count, open, pnl };
}

const VOL_RANK: Record<string, number> = { LOW: 0, NORMAL: 1, HIGH: 2, EXTREME: 3 };

/**
 * Fit the 24 h strip (a snapshot a minute) into `n` bars: each bar is the highest-volatility
 * snapshot of its slice (the latest on ties), so spikes stay visible on a narrow screen.
 */
export function bucketHistory<P extends { volRegime: string }>(points: P[], n: number): P[] {
  if (n <= 0) return [];
  if (points.length <= n) return points;
  const size = points.length / n;
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * size);
    const to = Math.max(from + 1, Math.floor((i + 1) * size));
    let best = points[from];
    for (let j = from + 1; j < to; j++) {
      if ((VOL_RANK[points[j].volRegime] ?? 0) >= (VOL_RANK[best.volRegime] ?? 0)) best = points[j];
    }
    out.push(best);
  }
  return out;
}
