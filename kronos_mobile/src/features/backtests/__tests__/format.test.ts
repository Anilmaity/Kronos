import { fmtNum, fmtPeriod, fmtSigned, pnlTone } from "../format";

// Expected values follow kronos_frontend/utils/format.ts.
describe("backtest formatters", () => {
  it("fmtNum", () => {
    expect(fmtNum("12.3456", 2)).toBe("12.35");
    expect(fmtNum("63.5", 1)).toBe("63.5");
    expect(fmtNum("0.000123", 4)).toBe("0.0001");
    expect(fmtNum(null)).toBe("—");
    expect(fmtNum("")).toBe("—");
    expect(fmtNum("abc")).toBe("—");
  });

  it("fmtSigned puts + on zero and positives", () => {
    expect(fmtSigned("10.5", 2)).toBe("+10.50");
    expect(fmtSigned("0", 2)).toBe("+0.00");
    expect(fmtSigned("-3.333", 2)).toBe("-3.33");
    expect(fmtSigned(undefined)).toBe("—");
  });

  it("pnlTone treats zero as up, like the web's pnlColor", () => {
    expect(pnlTone("-0.01")).toBe("down");
    expect(pnlTone("0")).toBe("up");
    expect(pnlTone("5")).toBe("up");
    expect(pnlTone(null)).toBe("muted");
    expect(pnlTone("x")).toBe("muted");
  });

  it("fmtPeriod needs both ends", () => {
    expect(fmtPeriod({ periodStart: "2025-01-01", periodEnd: "2025-12-31" })).toBe("2025-01-01 → 2025-12-31");
    expect(fmtPeriod({ periodStart: "2025-01-01", periodEnd: null })).toBe("—");
  });
});
