// Expected outputs derived from kronos_frontend/app/(main)/manager-backtest/_components/{ResultsPanel,
// EquityChart,NewRunCard,types}.tsx.
import { fmt, fmtRejected, fromDateKey, isActiveStatus, numOrNull, runVariables, toDateKey, toSeries, type RunForm } from "../helpers";

const form = (over: Partial<RunForm> = {}): RunForm => ({
  periodStart: "2026-10-01",
  periodEnd: "2026-11-01",
  label: "",
  spreadPts: "",
  slippagePts: "",
  lots: "",
  killSwitchUsd: "",
  maxConcurrent: "",
  regimeCadenceMin: "",
  includeUngated: false,
  ...over,
});

test("isActiveStatus", () => {
  expect(["PENDING", "RUNNING", "DONE", "FAILED", "CANCELLED"].map((s) => isActiveStatus(s as any))).toEqual([true, true, false, false, false]);
});

test("fmt: fixed digits, em-dash for null/undefined", () => {
  expect(fmt(1.2345)).toBe("1.23");
  expect(fmt(-12.34, 1)).toBe("-12.3");
  expect(fmt(0, 1)).toBe("0.0");
  expect(fmt(null)).toBe("—");
  expect(fmt(undefined)).toBe("—");
});

test("fmtRejected lists only non-zero reasons", () => {
  expect(fmtRejected({})).toBe("none");
  expect(fmtRejected({ brake: 0 })).toBe("none");
  expect(fmtRejected({ brake: 2, entry_drift: 0, dup: 1 })).toBe("brake:2, dup:1");
});

test("toSeries: UTC seconds, ascending, same-second exits collapse to the last value", () => {
  expect(
    toSeries([
      ["2026-10-02T10:00:00.900Z", 3],
      ["2026-10-01T09:00:00Z", 1],
      ["2026-10-02T10:00:00.100Z", 2],
    ]),
  ).toEqual([
    { time: Date.UTC(2026, 9, 1, 9) / 1000, value: 1 },
    { time: Date.UTC(2026, 9, 2, 10) / 1000, value: 2 },
  ]);
  expect(toSeries([])).toEqual([]);
  // The worker's isoformat() carries microseconds; trimmed to ms so Hermes parses them like V8.
  expect(toSeries([["2026-10-01T09:00:00.999999+00:00", 5]])).toEqual([{ time: Date.UTC(2026, 9, 1, 9) / 1000, value: 5 }]);
});

test("numOrNull: blank and non-numeric are null", () => {
  expect(numOrNull("")).toBeNull();
  expect(numOrNull("  ")).toBeNull();
  expect(numOrNull("abc")).toBeNull();
  expect(numOrNull("0.3")).toBe(0.3);
  expect(numOrNull("0")).toBe(0);
});

describe("runVariables (web handleRun)", () => {
  it("requires both dates", () => {
    expect(runVariables(form({ periodStart: "" }))).toEqual({ ok: false, error: "Start and end dates are required." });
    expect(runVariables(form({ periodEnd: "" }))).toEqual({ ok: false, error: "Start and end dates are required." });
  });
  it("sends nulls for blank knobs so the server defaults apply", () => {
    expect(runVariables(form())).toEqual({
      ok: true,
      variables: {
        periodStart: "2026-10-01",
        periodEnd: "2026-11-01",
        label: null,
        spreadPts: null,
        slippagePts: null,
        lots: null,
        killSwitchUsd: null,
        maxConcurrent: null,
        regimeCadenceMin: null,
        includeUngated: false,
      },
    });
  });
  it("trims the label and truncates the integer knobs", () => {
    const r = runVariables(form({ label: "  audit x ", spreadPts: "0.4", lots: "0.05", killSwitchUsd: "200", maxConcurrent: "3.9", regimeCadenceMin: "-2.5", includeUngated: true }));
    expect(r.ok && r.variables).toMatchObject({ label: "audit x", spreadPts: 0.4, lots: 0.05, killSwitchUsd: 200, maxConcurrent: 3, regimeCadenceMin: -2, includeUngated: true });
  });
});

test("date keys round-trip the phone's local calendar day", () => {
  expect(toDateKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  expect(toDateKey(fromDateKey("2026-11-20")!)).toBe("2026-11-20");
  expect(fromDateKey("")).toBeNull();
  expect(fromDateKey("2026/11/20")).toBeNull();
});
