// Formatters and converters for the Accounts screens, copied from the web:
//   kronos_frontend/app/(main)/accounts/[id]/page.tsx   (PRESETS, presetRange, fmtUsd/fmtPct/fmtNum, error text)
//   kronos_frontend/utils/dateFormatter.ts               (localDateKey)
//   kronos_frontend/utils/format.ts                      (pnlColor -> pnlTone)
//   kronos_frontend/app/(main)/manager-backtest/_components/EquityChart.tsx (toSeries)
//   kronos_frontend/app/(main)/accounts/_components/AccountsManager.tsx    (token label)
// Relative import (not "@/"): jest has no path alias.
import { isAuthMessage } from "../../lib/authErrors";

export type Preset = "all" | "30d" | "90d" | "ytd" | "custom";

export const PRESETS: { key: Preset; label: string }[] = [
  { key: "all", label: "All-time" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

// YYYY-MM-DD of a Date in the USER'S local time zone. Never use toISOString() for a calendar day: it
// converts to UTC, so in India (UTC+5:30) a date picked at local midnight became the PREVIOUS day.
export const localDateKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Local calendar day (toISOString() shifted it to the previous day in IST).
const toIsoDate = (d: Date): string => localDateKey(d);

// Resolves a preset (plus the custom-range inputs) to concrete fromDate/toDate ISO strings. "All-time"
// (and an unfilled "Custom") omit both, which the backend treats as no lower/upper bound.
// `today` is a parameter only so tests can pin the clock; the web uses new Date().
export const presetRange = (
  preset: Preset,
  customFrom: string,
  customTo: string,
  today: Date = new Date(),
): { fromDate?: string; toDate?: string } => {
  switch (preset) {
    case "30d": {
      const from = new Date(today);
      from.setDate(from.getDate() - 30);
      return { fromDate: toIsoDate(from), toDate: toIsoDate(today) };
    }
    case "90d": {
      const from = new Date(today);
      from.setDate(from.getDate() - 90);
      return { fromDate: toIsoDate(from), toDate: toIsoDate(today) };
    }
    case "ytd": {
      const from = new Date(today.getFullYear(), 0, 1);
      return { fromDate: toIsoDate(from), toDate: toIsoDate(today) };
    }
    case "custom":
      return { fromDate: customFrom || undefined, toDate: customTo || undefined };
    case "all":
    default:
      return {};
  }
};

export const fmtUsd = (n: number | null | undefined): string => (n === null || n === undefined ? "—" : `$${n.toFixed(2)}`);

export const fmtPct = (n: number | null | undefined): string => (n === null || n === undefined ? "—" : `${n.toFixed(1)}%`);

export const fmtNum = (n: number | null | undefined, digits = 2): string => (n === null || n === undefined ? "—" : n.toFixed(digits));

/** The web's pnlColor as a theme tone: down below zero, up otherwise (zero is up), muted for empty/invalid. */
export const pnlTone = (v: string | number | null | undefined): "up" | "down" | "muted" => {
  if (v === null || v === undefined || v === "") return "muted";
  const n = Number(v);
  if (Number.isNaN(n)) return "muted";
  return n < 0 ? "down" : "up";
};

/** The list's token column: masked last 4, or "no token set". */
export const tokenLabel = (a: { hasToken: boolean; metaApiTokenLast4: string }): string =>
  a.hasToken ? `••••${a.metaApiTokenLast4}` : "no token set";

// deal_time.isoformat() can carry microseconds ("…T10:30:00.123456+05:30"). V8 reads only the first three
// fraction digits; trimming to three gives Hermes the same input V8 effectively parses.
const toMs = (iso: string): number => new Date(iso.replace(/(\.\d{3})\d+/, "$1")).getTime();

/**
 * The web EquityChart's toSeries: cumulative-equity points keyed by exit time. Lightweight-charts requires
 * strictly ascending unique timestamps: collapse same-second exits to the last value.
 */
export const toSeries = (points: [string, number][]): { time: number; value: number }[] => {
  const bySec = new Map<number, number>();
  for (const [iso, cum] of points) {
    bySec.set(Math.floor(toMs(iso) / 1000), cum);
  }
  return Array.from(bySec.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([t, value]) => ({ time: t, value }));
};

/**
 * The analytics page's error text. The backend answers "account not found" whether the id doesn't exist
 * or isn't the caller's (it never leaks existence), so that's what a backend refusal shows; a bad range
 * gets its own line. Beyond the web: a network failure or an auth refresh that could not complete shows
 * its own message instead of a misleading "not found".
 */
export const analyticsError = (err: unknown): string => {
  const e = err as any;
  const backend: string | undefined = e?.graphQLErrors?.[0]?.message ?? e?.networkError?.result?.errors?.[0]?.message;
  if (backend === undefined || isAuthMessage(backend)) return backend || e?.message || "Something went wrong";
  const raw = `${backend}\n${e?.message ?? ""}`;
  return /fromDate must be/i.test(raw)
    ? "From date must be on or before the to date."
    : "This account was not found, or you don't have access to it.";
};
