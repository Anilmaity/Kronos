import { fromIndex, monthLabel, stepMonth, toIndex } from "../month";

describe("month index", () => {
  it("round-trips year/month through the web's index", () => {
    expect(toIndex(2026, 1)).toBe(2026 * 12);
    expect(fromIndex(toIndex(2026, 12))).toEqual({ year: 2026, month: 12 });
    expect(fromIndex(toIndex(2026, 1) - 1)).toEqual({ year: 2025, month: 12 });
  });

  it("steps across the year boundary and clamps like the web navigate()", () => {
    expect(stepMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(stepMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    const min = toIndex(2020, 1);
    const max = toIndex(2027, 12);
    expect(stepMonth(2020, 1, -1, min, max)).toEqual({ year: 2020, month: 1 });
    expect(stepMonth(2027, 12, 1, min, max)).toEqual({ year: 2027, month: 12 });
  });
});

describe("monthLabel", () => {
  it("prints what the web's toLocaleString('en-US', { month: 'long', year: 'numeric' }) prints", () => {
    for (let m = 1; m <= 12; m += 1) {
      const web = new Date(2026, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
      expect(monthLabel(2026, m)).toBe(web);
    }
    expect(monthLabel(2026, 8)).toBe("August 2026");
  });
});
