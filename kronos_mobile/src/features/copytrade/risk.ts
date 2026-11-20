// Pure helpers copied from kronos_frontend/app/(main)/dashboard/_components/CopyTradeDialogs.tsx:
// lot / stop-loss / drawdown validation, the mutation variables, prefill, and the display strings.
import type { Tone } from "@/components/ui";

export const LOT_HELP =
  "Total lot per signal, split over its 5 trades (e.g. 0.1 = 5 × 0.02). Each trade is at least 0.01, so below 0.05 still places 5 × 0.01.";

// Mirrors the backend's parse_lot: 0.01 – 100 in steps of 0.01.
export const lotError = (raw: string): string | null => {
  const v = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(v)) return "Enter a lot, e.g. 0.1";
  if (v < 0.01) return "Minimum is 0.01";
  if (v > 100) return "Maximum is 100";
  if (Math.abs(Math.round(v * 100) - v * 100) > 1e-6) return "Use steps of 0.01 (e.g. 0.1, 0.25)";
  return null;
};

export interface RiskForm {
  tradeSl: string;
  maxSl: string;
  dailyAmount: string; // Daily drawdown, USD loss amount
  maxAmount: string; // Max drawdown, USD loss amount
}

export const emptyRisk = (): RiskForm => ({ tradeSl: "", maxSl: "90", dailyAmount: "", maxAmount: "" });

const num = (v: string): number | null => (v.trim() === "" ? null : Number(v));
const DD_BUFFER = 10;

export const riskError = (f: RiskForm, equity?: number | null): string | null => {
  const fields: [string, string][] = [
    ["Trade SL", f.tradeSl],
    ["Max SL per trade", f.maxSl],
    ["Daily drawdown", f.dailyAmount],
    ["Max drawdown", f.maxAmount],
  ];
  for (const [label, raw] of fields) {
    const v = num(raw);
    if (v !== null && (!Number.isFinite(v) || v <= 0)) return `${label} must be greater than 0`;
  }
  if (equity) {
    for (const [label, raw] of [
      ["Daily drawdown", f.dailyAmount],
      ["Max drawdown", f.maxAmount],
    ] as const) {
      const v = num(raw);
      if (v !== null && v >= equity - DD_BUFFER) return `${label} must be smaller than the equity ${equity.toFixed(2)}`;
    }
  }
  return null;
};

// Drawdown goes to the backend as USD amounts (the *_offset fields); it derives the floors.
export const riskVariables = (f: RiskForm) => ({
  tradeSlUsd: num(f.tradeSl),
  maxSlPerTradeUsd: num(f.maxSl),
  dailyDdOffset: num(f.dailyAmount),
  maxDdOffset: num(f.maxAmount),
});

const str = (v: string | null | undefined) => (v ? String(Number(v)) : "");

// Prefill for the Stop Loss & Drawdown sheet from a row + its account.
export const riskFromRow = (
  us: { tradeSlUsd?: string | null; maxSlPerTradeUsd?: string | null },
  ub: { dailyDdOffset?: string | null; maxDdOffset?: string | null },
): RiskForm => ({
  tradeSl: str(us.tradeSlUsd),
  maxSl: str(us.maxSlPerTradeUsd) || "90",
  dailyAmount: str(ub.dailyDdOffset),
  maxAmount: str(ub.maxDdOffset),
});

/** "Live equity 10012.40 · closes all at 9782.40" under a drawdown field (EquityLine). */
export const equityLine = (equity: number | null, amount: string): string | null => {
  if (equity === null) return null;
  const a = amount.trim() === "" ? null : Number(amount);
  const floor = a !== null && Number.isFinite(a) ? equity - a : null;
  return `Live equity ${equity.toFixed(2)}${floor !== null ? ` · closes all at ${floor.toFixed(2)}` : ""}`;
};

/** PriceDialog lot prefill. */
export const lotPrefill = (currentLot: string | null | undefined) => (currentLot ? String(Number(currentLot)) : "0.1");

// "0.1 lot" for a fixed Price, "Auto" for the bot's risk-based sizing.
export const formatLot = (lotSize: string | null | undefined) => (lotSize ? `${Number(lotSize)} lot` : "Auto");

export const formatUsd = (v: string | null | undefined) =>
  v ? Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—";

// Guard status written by the copy-trader -> short label + tone (the web's colour was always tv-down).
export const ddStatusLabel = (status: string | null | undefined): { text: string; tone: Tone } | null => {
  switch (status) {
    case "breached_daily":
      return { text: "Daily DD hit — closed", tone: "down" };
    case "breached_max":
      return { text: "Max DD hit — closed", tone: "down" };
    case "near_daily":
    case "near_max":
    case "blocked_today":
      return { text: "Blocked today", tone: "down" };
    case "floor_above_equity":
      return { text: "Floor ≥ equity — check", tone: "down" };
    default:
      return null;
  }
};

export type BrokerOption = {
  id: string;
  label: string | null;
  name: string | null;
  accountHolderName: string | null;
  metaAccountId: string | null;
  hasToken: boolean;
  isActive: boolean;
  ddEquity: string | null;
  userstrategys: { id: string; strategy: { id: string } | null }[];
};

export const brokerName = (b: BrokerOption) => b.label || b.name || b.accountHolderName || b.metaAccountId || b.id.slice(0, 8);

/** Accounts not yet on this tab (AddCopyTradeDialog's `available`). */
export const availableBrokers = (brokers: BrokerOption[], tabStrategyIds: string[]) =>
  brokers.filter((b) => !b.userstrategys.some((us) => us.strategy && tabStrategyIds.includes(us.strategy.id)));

export const usableBroker = (b: BrokerOption) => b.isActive && Boolean(b.metaAccountId) && b.hasToken;

/** The suffix the web's <option> shows after an account name. */
export const brokerOptionNote = (b: BrokerOption) =>
  !b.isActive ? "inactive" : !b.metaAccountId || !b.hasToken ? "no MetaAPI token — add it in Accounts" : null;
