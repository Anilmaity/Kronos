// Copied from kronos_frontend/utils/format.ts (the two formatters the signals page uses).

/** Fixed-digit number, "—" for empty/invalid. (signals + backtests) */
export const fmtNum = (v: string | number | null | undefined, digits = 2): string => {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return "—";
  return n.toFixed(digits);
};

/** Full date-time in IST (en-IN, 24h), returns the input on parse failure. (signals) */
export const fmtTime = (v: string | null | undefined): string => {
  if (!v) return "—";
  // Trim Python microseconds to ms: Hermes may not parse more than 3 fractional digits.
  const d = new Date(v.replace(/(\.\d{3})\d+/, "$1"));
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
};
