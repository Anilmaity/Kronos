import { fmtNum, fmtTime } from "../format";

describe("fmtNum (web utils/format.ts)", () => {
  it("formats numbers and numeric strings to fixed digits", () => {
    expect(fmtNum("4012.346")).toBe("4012.35");
    expect(fmtNum(4012, 2)).toBe("4012.00");
    expect(fmtNum("1.5", 0)).toBe("2");
  });
  it("returns an em dash for empty or invalid input", () => {
    expect(fmtNum(null)).toBe("—");
    expect(fmtNum(undefined)).toBe("—");
    expect(fmtNum("")).toBe("—");
    expect(fmtNum("abc")).toBe("—");
  });
});

describe("fmtTime (web utils/format.ts)", () => {
  it("prints the instant in IST, en-IN, 24h", () => {
    expect(fmtTime("2026-08-01T04:05:06Z")).toBe("01/08/26, 09:35:06");
    expect(fmtTime("2026-07-31T18:30:00.000Z")).toBe("01/08/26, 00:00:00");
  });
  it("returns an em dash when empty and the input when unparseable", () => {
    expect(fmtTime(null)).toBe("—");
    expect(fmtTime("")).toBe("—");
    expect(fmtTime("nope")).toBe("nope");
  });
});
