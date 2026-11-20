// Pure P&L calendar helpers, copied from kronos_frontend/app/(main)/reports/_components/MonthGrid.tsx.
import type { CellData } from "@/features/calendar/MonthCalendar";
import type { DayCell } from "@/features/signals/signalCalendar";
import type { PnlDay } from "./types";

// Rounds to whole dollars and prefixes a sign, e.g. 212.4 -> "+$212",
// -42 -> "-$42", 0 -> "$0".
export const fmtSignedUsd = (n: number): string => {
  const rounded = Math.round(n);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded)}`;
};

/** A day's P&L as a percentage of `pctBase` (the web cell's "0.42%" line on /strategy-data). */
export const fmtPct = (pnlUsd: number, pctBase: number): string => `${((pnlUsd / pctBase) * 100).toFixed(2)}%`;

/**
 * Calendar cells, as the web MonthGrid fills them: signed whole-dollar P&L, then (with `pctBase`, on
 * /strategy-data) the % of that account, then "Nt". A day whose P&L is exactly 0 shows nothing but stays
 * tappable (the web keeps its click handler).
 */
export const dayCells = (days: PnlDay[], pctBase?: number): Record<string, CellData> => {
  const out: Record<string, CellData> = {};
  days.forEach((d) => {
    if (d.pnlUsd === 0) {
      out[d.date] = { lines: [] };
      return;
    }
    const tone = d.pnlUsd > 0 ? "up" : "down";
    out[d.date] = {
      tint: tone,
      lines: [
        { text: fmtSignedUsd(d.pnlUsd), tone },
        ...(pctBase ? [{ text: fmtPct(d.pnlUsd, pctBase), tone: "muted" as const }] : []),
        { text: `${d.trades}t`, tone: "muted" as const },
      ],
    };
  });
  return out;
};

/** The web's "Week" column: sum of the week's in-month days. */
export const weekTotal = (week: DayCell[], dayMap: Map<string, PnlDay>) => {
  let pnlUsd = 0;
  let trades = 0;
  week.forEach((cell) => {
    if (!cell.inMonth) return;
    const day = dayMap.get(cell.key);
    if (day) {
      pnlUsd += day.pnlUsd;
      trades += day.trades;
    }
  });
  return { pnlUsd, trades };
};

/** Week cell text: "-" when the week has no trades. */
export const fmtWeek = (t: { pnlUsd: number; trades: number }) => (t.trades > 0 ? fmtSignedUsd(t.pnlUsd) : "-");
