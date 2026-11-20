// Formatters copied from the web so the phone prints the same strings:
//   kronos_frontend/utils/FormatCapital.ts, utils/dateFormatter.ts, utils/format.ts (formatTime12h),
//   utils/currencySymbol.ts.

/** The web's backend timestamps carry microseconds ("…T10:11:12.123456"); keep milliseconds so
 *  Hermes parses them exactly like a browser does. No offset = local time, as in the browser. */
export const parseApiDate = (s: string): Date => new Date(s.replace(/(\.\d{3})\d+/, "$1"));

// utils/FormatCapital.ts — compact capital: <1k raw, <1 lakh floored "k", <1 crore "L", else "Cr".
const formatCapitalCore = (capital: number, prefix: string): string => {
  if (!Number.isFinite(capital)) return `${prefix}0`;
  const minus = Math.sign(capital) === -1 ? "-" : "";
  const abs = Math.abs(capital);
  if (abs < 1000) return `${prefix}${minus}${abs}`;
  if (abs < 100000) return `${prefix}${minus}${Math.floor(abs / 1000)}k`;
  if (abs < 10000000) return `${prefix}${minus}${Number((abs / 100000).toFixed(2))}L`;
  return `${prefix}${minus}${Number((abs / 10000000).toFixed(2))}Cr`;
};

export const formatCapital = (capital: number) => formatCapitalCore(capital, "$ ");
export const formatCapitalWithoutSymbol = (capital: number) => formatCapitalCore(capital, "");

/** utils/currencySymbol.ts: XAU trades settle in USD. */
export const CURRENCY = "$";

/** StrategyTable footer totals: `${currencySymbol}${v.toFixed(2)}`. */
export const money = (v: number) => `${CURRENCY}${v.toFixed(2)}`;

/** StrategyTableRow P&L cell: formatCapital(Number(v.toFixed(2))). */
export const rowPnl = (v: number) => formatCapital(Number(v.toFixed(2)));

// utils/dateFormatter.ts
/** d/m/yyyy in local time. */
export const dateFormatter = (date: string) => {
  const d = parseApiDate(date);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

/** YYYY-MM-DD of a Date in local time (never toISOString: that shifts IST midnight to the day before). */
export const localDateKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** d/m/yyyy label of a Date in local time. */
export const formatLocalDate = (d: Date): string => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;

// utils/format.ts
/** 12-hour local wall-clock time, en-US ("2:05:09 PM"). */
export const formatTime12h = (dateString: string): string =>
  parseApiDate(dateString).toLocaleString("en-US", { hour: "numeric", minute: "numeric", second: "numeric", hour12: true });
