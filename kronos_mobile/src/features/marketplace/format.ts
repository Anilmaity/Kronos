// Pure helpers for the Marketplace screen, ported from kronos_frontend.

/**
 * Copied from kronos_frontend/utils/FormatCapital.ts (formatCapitalCore with the "$ " prefix).
 *   < 1k → raw number · < 1 lakh → floored thousands "k" · < 1 crore → lakhs "L" (2 dp, trimmed) · else crores "Cr".
 * Non-finite input renders as 0.
 */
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

export type MarketStrategy = {
  id: string;
  name: string;
  description: string;
  capitalRequired: string;
  symbol: string;
  isActive: boolean;
};

export type MarketAccount = { id: string; label: string; deployedStrategyIds: string[] };

export type Broker = { id: string; label: string; userstrategys?: { strategy?: { id: string } | null }[] | null };

/** The web's `all.filter((s) => s.isActive)`. */
export const activeStrategies = (all: MarketStrategy[] | null | undefined): MarketStrategy[] =>
  (all ?? []).filter((s) => s.isActive);

/** The web's loadAccounts mapping: each broker with the strategy ids already deployed to it. */
export const toAccounts = (brokers: Broker[] | null | undefined): MarketAccount[] =>
  (brokers ?? []).map((b) => ({
    id: b.id,
    label: b.label,
    deployedStrategyIds: (b.userstrategys ?? []).map((us) => us.strategy?.id as string),
  }));

/** The web's card footer line: `${symbol} · Capital ${formatCapital(parseInt(capitalRequired))}`. */
export const capitalLine = (s: Pick<MarketStrategy, "symbol" | "capitalRequired">): string =>
  `${s.symbol} · Capital ${formatCapital(parseInt(s.capitalRequired))}`;

/** The web's account option text: label or "(no label)". */
export const accountLabel = (a: Pick<MarketAccount, "label">): string => a.label || "(no label)";

/**
 * The multiplier the web sends (`Math.max(1, Number(value))` from a min=1 number input). The phone keyboard
 * can leave the field empty or partial, so non-numbers fall back to 1 and fractions are truncated
 * (the API's `quantity` is an Int).
 */
export const parseMultiplier = (text: string): number => {
  const n = Math.trunc(Number(text));
  return Number.isFinite(n) ? Math.max(1, n) : 1;
};
