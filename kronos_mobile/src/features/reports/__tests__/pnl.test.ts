import { buildWeeks } from "@/features/signals/signalCalendar";
import { dayCells, fmtPct, fmtSignedUsd, fmtWeek, weekTotal } from "../pnl";
import type { PnlDay } from "../types";

describe("fmtSignedUsd (web MonthGrid)", () => {
  it("rounds to whole dollars with a sign", () => {
    expect(fmtSignedUsd(212.4)).toBe("+$212");
    expect(fmtSignedUsd(-42)).toBe("-$42");
    expect(fmtSignedUsd(0)).toBe("$0");
    expect(fmtSignedUsd(0.5)).toBe("+$1");
    expect(fmtSignedUsd(-0.4)).toBe("$0");
    expect(fmtSignedUsd(-0.5)).toBe("$0"); // Math.round(-0.5) is -0: no sign, as on the web
    expect(fmtSignedUsd(-1234.56)).toBe("-$1235");
  });
});

describe("fmtPct", () => {
  it("is the day's P&L as a % of the base, 2 dp", () => {
    expect(fmtPct(64, 10000)).toBe("0.64%");
    expect(fmtPct(-42.96, 10000)).toBe("-0.43%");
  });
});

describe("weekTotal / fmtWeek", () => {
  const days: PnlDay[] = [
    { date: "2026-07-31", pnlUsd: 999, trades: 9 }, // July: out of the August grid's month
    { date: "2026-08-01", pnlUsd: 100.6, trades: 2 },
    { date: "2026-08-02", pnlUsd: -40.2, trades: 1 },
    { date: "2026-08-04", pnlUsd: -10, trades: 1 },
  ];
  const map = new Map(days.map((d) => [d.date, d]));
  const weeks = buildWeeks(2026, 8);

  it("sums only in-month days of the week", () => {
    const t = weekTotal(weeks[0], map); // Jul 27 .. Aug 2
    expect(t.trades).toBe(3);
    expect(t.pnlUsd).toBeCloseTo(60.4, 10);
    expect(fmtWeek(t)).toBe("+$60");
  });

  it("shows '-' for a week without trades", () => {
    expect(fmtWeek(weekTotal(weeks[3], map))).toBe("-");
    expect(fmtWeek(weekTotal(weeks[1], map))).toBe("-$10");
  });
});

describe("dayCells (web MonthGrid cell)", () => {
  const days: PnlDay[] = [
    { date: "2026-08-03", pnlUsd: 64.4, trades: 3 },
    { date: "2026-08-04", pnlUsd: -42.96, trades: 1 },
    { date: "2026-08-05", pnlUsd: 0, trades: 2 },
  ];

  it("shows signed whole dollars and Nt, coloured by sign (Reports: no %)", () => {
    const cells = dayCells(days);
    expect(cells["2026-08-03"]).toEqual({ tint: "up", lines: [{ text: "+$64", tone: "up" }, { text: "3t", tone: "muted" }] });
    expect(cells["2026-08-04"]).toEqual({ tint: "down", lines: [{ text: "-$43", tone: "down" }, { text: "1t", tone: "muted" }] });
  });

  it("adds the % of the account on /strategy-data (pctBase)", () => {
    expect(dayCells(days, 10000)["2026-08-04"].lines.map((l) => l.text)).toEqual(["-$43", "-0.43%", "1t"]);
  });

  it("keeps a zero-P&L day (tappable) but shows nothing in it", () => {
    expect(dayCells(days, 10000)["2026-08-05"]).toEqual({ lines: [] });
  });
});
