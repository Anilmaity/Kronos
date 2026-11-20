// Expected outputs come from the web code: kronos_frontend/utils/FormatCapital.test.ts,
// kronos_frontend/utils/format.test.ts and app/(main)/manager/_components/main.tsx.
import {
  actionTone,
  biasTone,
  bucketHistory,
  fmtDateTime,
  fmtNumber,
  formatCapital,
  killSwitchText,
  killSwitchTripped,
  liveTotals,
  parseApiDate,
  parseJson,
  regimeDetailEntries,
  softBrakeUsd,
  todayPnlText,
  todayPnlTone,
  validateConfig,
  volBarHeight,
  volTone,
} from "../helpers";

describe("formatCapital (web FormatCapital.test.ts)", () => {
  it("passes small values through and keeps the minus after the symbol", () => {
    expect(formatCapital(0)).toBe("$ 0");
    expect(formatCapital(999.5)).toBe("$ 999.5");
    expect(formatCapital(-500.25)).toBe("$ -500.25");
    expect(formatCapital(-1500)).toBe("$ -1k");
    expect(formatCapital(-250000)).toBe("$ -2.5L");
    expect(formatCapital(-20000000)).toBe("$ -2Cr");
  });
  it("floors thousands, trims lakhs and crores to 2 dp", () => {
    expect(formatCapital(1999)).toBe("$ 1k");
    expect(formatCapital(99999)).toBe("$ 99k");
    expect(formatCapital(123456)).toBe("$ 1.23L");
    expect(formatCapital(9999999)).toBe("$ 100L");
    expect(formatCapital(1234567890)).toBe("$ 123.46Cr");
  });
  it("renders non-finite input as zero", () => {
    expect(formatCapital(NaN)).toBe("$ 0");
    expect(formatCapital(Infinity)).toBe("$ 0");
  });
});

describe("todayPnl cell (web pnlCell)", () => {
  it("rounds to 2 dp, null as 0", () => {
    expect(todayPnlText(-0.384)).toBe("$ -0.38");
    expect(todayPnlText(12.345)).toBe("$ 12.35");
    expect(todayPnlText(null)).toBe("$ 0");
    expect(todayPnlText(1500.4)).toBe("$ 1k");
  });
  it("is red only below zero (zero is green, as on the web)", () => {
    expect(todayPnlTone(-0.01)).toBe("down");
    expect(todayPnlTone(0)).toBe("up");
    expect(todayPnlTone(null)).toBe("up");
    expect(todayPnlTone(3)).toBe("up");
  });
});

describe("fmtDateTime / fmtNumber (web format.test.ts)", () => {
  it("returns an em-dash for empty or invalid input", () => {
    expect(fmtDateTime(null)).toBe("—");
    expect(fmtDateTime(undefined)).toBe("—");
    expect(fmtDateTime("")).toBe("—");
    expect(fmtDateTime("nope")).toBe("—");
  });
  it("renders short month + day + time", () => {
    const d = new Date("2026-01-15T12:00:00Z");
    const expected = `${d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
    expect(fmtDateTime("2026-01-15T12:00:00Z")).toBe(expected);
  });
  it("reads backend microsecond timestamps as the browser does (first 3 fraction digits, no offset = local)", () => {
    expect(parseApiDate("2026-11-20T10:11:12.123456").getTime()).toBe(new Date(2026, 10, 20, 10, 11, 12, 123).getTime());
    expect(parseApiDate("2026-11-20T10:11:12.123456+00:00").getTime()).toBe(Date.UTC(2026, 10, 20, 10, 11, 12, 123));
    expect(parseApiDate("2026-11-20T10:11:12").getTime()).toBe(new Date(2026, 10, 20, 10, 11, 12).getTime());
    expect(fmtDateTime("2026-11-20T10:11:12.123456")).toBe(fmtDateTime("2026-11-20T10:11:12.123"));
  });
  it("uses 1 decimal for |value| >= 100 and 3 below; stringifies the rest", () => {
    expect(fmtNumber(123.456)).toBe("123.5");
    expect(fmtNumber(-250.04)).toBe("-250.0");
    expect(fmtNumber(99.12345)).toBe("99.123");
    expect(fmtNumber(0)).toBe("0.000");
    expect(fmtNumber("abc")).toBe("abc");
    expect(fmtNumber(null)).toBe("null");
  });
});

describe("page helpers", () => {
  it("parseJson returns {} for empty, invalid and non-object JSON", () => {
    expect(parseJson(null)).toEqual({});
    expect(parseJson("not json")).toEqual({});
    expect(parseJson("3")).toEqual({});
    expect(parseJson('{"soft_brake_usd":120}')).toEqual({ soft_brake_usd: 120 });
  });
  it("killSwitchTripped looks for a truthy kill/trip key", () => {
    expect(killSwitchTripped({ kill_tripped_date: "2026-11-20" })).toBe(true);
    expect(killSwitchTripped({ kill_tripped_date: null })).toBe(false);
    expect(killSwitchTripped({ soft_brake_usd: 120 })).toBe(false);
    expect(killSwitchTripped({})).toBe(false);
  });
  it("colour maps match the web", () => {
    expect(biasTone("Bullish")).toBe("up");
    expect(biasTone("long")).toBe("up");
    expect(biasTone("bearish")).toBe("down");
    expect(biasTone("neutral")).toBe("muted");
    expect(biasTone("")).toBe("muted");
    expect([volTone("LOW"), volTone("NORMAL"), volTone("HIGH"), volTone("EXTREME"), volTone("?")]).toEqual(["muted", "up", "warn", "down", "muted"]);
    expect([actionTone("START"), actionTone("PAUSE"), actionTone("KILL_SWITCH"), actionTone("INFO")]).toEqual(["up", "warn", "down", "muted"]);
    expect([volBarHeight("EXTREME"), volBarHeight("HIGH"), volBarHeight("NORMAL"), volBarHeight("LOW")]).toEqual([24, 18, 12, 7]);
  });
  it("killSwitchText formats the Decimal string to whole dollars", () => {
    expect(killSwitchText({ killSwitchLossUsd: "250.00" })).toBe("−$250/day");
    expect(killSwitchText({ killSwitchLossUsd: "149.50" })).toBe("−$150/day");
    expect(killSwitchText(null)).toBe("−$—/day");
  });
  it("regimeDetailEntries keeps the first 8 number/string values", () => {
    const raw = JSON.stringify({ a: 1, b: "x", c: { nested: 1 }, d: [1], e: true, f: 2, g: 3, h: 4, i: 5, j: 6, k: 7 });
    expect(regimeDetailEntries(raw).map(([k]) => k)).toEqual(["a", "b", "f", "g", "h", "i", "j", "k"]);
    expect(regimeDetailEntries(null)).toEqual([]);
  });
});

describe("validateConfig (web handleSaveConfig)", () => {
  it("accepts a positive kill-switch and an integer max >= 1", () => {
    expect(validateConfig("250", "5")).toEqual({ ok: true, killSwitch: 250, maxPos: 5 });
    expect(validateConfig("99.5", "1")).toEqual({ ok: true, killSwitch: 99.5, maxPos: 1 });
  });
  it("rejects with the web's messages", () => {
    const ks = "Kill-switch loss must be a positive dollar amount";
    const mp = "Max concurrent positions must be an integer of at least 1";
    expect(validateConfig("", "5")).toEqual({ ok: false, error: ks });
    expect(validateConfig("0", "5")).toEqual({ ok: false, error: ks });
    expect(validateConfig("-10", "5")).toEqual({ ok: false, error: ks });
    expect(validateConfig("abc", "5")).toEqual({ ok: false, error: ks });
    expect(validateConfig("250", "0")).toEqual({ ok: false, error: mp });
    expect(validateConfig("250", "2.5")).toEqual({ ok: false, error: mp });
    expect(validateConfig("250", "")).toEqual({ ok: false, error: mp });
  });
});

describe("risk summary", () => {
  it("softBrakeUsd reads state.soft_brake_usd, null when absent or 0", () => {
    expect(softBrakeUsd({ soft_brake_usd: 120 })).toBe(120);
    expect(softBrakeUsd({ soft_brake_usd: "80" })).toBe(80);
    expect(softBrakeUsd({ soft_brake_usd: 0 })).toBeNull();
    expect(softBrakeUsd({})).toBeNull();
  });
  it("liveTotals sums LIVE-armed strategies only", () => {
    const t = liveTotals([
      { armMode: "LIVE", openPositions: 2, todayPnl: -0.5 },
      { armMode: "PAPER", openPositions: 4, todayPnl: -9 },
      { armMode: "LIVE", openPositions: null, todayPnl: null },
      { armMode: "OFF", openPositions: 1, todayPnl: 3 },
    ]);
    expect(t).toEqual({ count: 2, open: 2, pnl: -0.5 });
  });
});

describe("bucketHistory", () => {
  const pts = (vols: string[]) => vols.map((v, i) => ({ id: String(i), volRegime: v }));
  it("returns the points untouched when they fit", () => {
    const p = pts(["LOW", "HIGH"]);
    expect(bucketHistory(p, 5)).toBe(p);
    expect(bucketHistory(p, 0)).toEqual([]);
  });
  it("keeps the highest-vol snapshot of each slice, latest on ties", () => {
    const p = pts(["LOW", "EXTREME", "NORMAL", "NORMAL", "LOW", "LOW"]);
    expect(bucketHistory(p, 3).map((x) => x.id)).toEqual(["1", "3", "5"]);
  });
  it("always yields exactly n bars", () => {
    expect(bucketHistory(pts(Array(1440).fill("NORMAL")), 57)).toHaveLength(57);
  });
});
