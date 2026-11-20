// Expected values follow the web functions these are copied from (see ../format.ts header).
import {
  analyticsError,
  fmtNum,
  fmtPct,
  fmtUsd,
  localDateKey,
  pnlTone,
  presetRange,
  toSeries,
  tokenLabel,
} from "../format";

describe("localDateKey", () => {
  it("is the local calendar day, zero-padded", () => {
    expect(localDateKey(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
    expect(localDateKey(new Date(2026, 10, 20, 23, 59))).toBe("2026-11-20");
  });
});

describe("presetRange", () => {
  const today = new Date(2026, 10, 20, 9, 0); // 20 Nov 2026, local

  it("all-time omits both bounds", () => {
    expect(presetRange("all", "2026-01-01", "2026-02-01", today)).toEqual({});
  });
  it("30d / 90d go back that many calendar days to today", () => {
    expect(presetRange("30d", "", "", today)).toEqual({ fromDate: "2026-10-21", toDate: "2026-11-20" });
    expect(presetRange("90d", "", "", today)).toEqual({ fromDate: "2026-08-22", toDate: "2026-11-20" });
  });
  it("ytd starts on 1 January", () => {
    expect(presetRange("ytd", "", "", today)).toEqual({ fromDate: "2026-01-01", toDate: "2026-11-20" });
  });
  it("custom passes the picked days through, blanks as undefined", () => {
    expect(presetRange("custom", "2026-03-01", "2026-03-31", today)).toEqual({ fromDate: "2026-03-01", toDate: "2026-03-31" });
    expect(presetRange("custom", "", "", today)).toEqual({ fromDate: undefined, toDate: undefined });
    expect(presetRange("custom", "2026-03-01", "", today)).toEqual({ fromDate: "2026-03-01", toDate: undefined });
  });
});

describe("KPI formatters", () => {
  it("fmtUsd: $ then 2 dp, sign after the $ like the web, dash for null", () => {
    expect(fmtUsd(1234.5)).toBe("$1234.50");
    expect(fmtUsd(-12.345)).toBe("$-12.35");
    expect(fmtUsd(0)).toBe("$0.00");
    expect(fmtUsd(null)).toBe("—");
    expect(fmtUsd(undefined)).toBe("—");
  });
  it("fmtPct: 1 dp and %", () => {
    expect(fmtPct(56.789)).toBe("56.8%");
    expect(fmtPct(null)).toBe("—");
  });
  it("fmtNum: 2 dp by default", () => {
    expect(fmtNum(1.23456)).toBe("1.23");
    expect(fmtNum(3, 0)).toBe("3");
    expect(fmtNum(undefined)).toBe("—");
  });
  it("pnlTone matches the web's pnlColor (zero counts as up)", () => {
    expect(pnlTone(-0.01)).toBe("down");
    expect(pnlTone(0)).toBe("up");
    expect(pnlTone(5)).toBe("up");
    expect(pnlTone("-3")).toBe("down");
    expect(pnlTone(null)).toBe("muted");
    expect(pnlTone("")).toBe("muted");
    expect(pnlTone("abc")).toBe("muted");
  });
  it("tokenLabel masks all but the last 4", () => {
    expect(tokenLabel({ hasToken: true, metaApiTokenLast4: "a1b2" })).toBe("••••a1b2");
    expect(tokenLabel({ hasToken: false, metaApiTokenLast4: "" })).toBe("no token set");
  });
});

describe("toSeries (the web EquityChart's)", () => {
  it("keys by exit second, collapses same-second exits to the last value, sorts ascending", () => {
    const pts: [string, number][] = [
      ["2026-10-02T10:00:00+05:30", 105],
      ["2026-10-01", 100],
      ["2026-10-02T10:00:00.900+05:30", 106],
    ];
    expect(toSeries(pts)).toEqual([
      { time: Date.UTC(2026, 9, 1) / 1000, value: 100 },
      { time: Date.UTC(2026, 9, 2, 4, 30) / 1000, value: 106 },
    ]);
  });
  it("reads microsecond timestamps the way V8 does (first 3 fraction digits)", () => {
    const iso = "2026-11-01T10:30:00.123456+05:30";
    expect(toSeries([[iso, 1]])[0].time).toBe(Math.floor(Date.UTC(2026, 10, 1, 5, 0, 0, 123) / 1000));
  });
  it("treats an offset-less date-time as local time, like the browser", () => {
    const iso = "2026-11-01T10:30:00";
    expect(toSeries([[iso, 1]])[0].time).toBe(Math.floor(new Date(2026, 10, 1, 10, 30).getTime() / 1000));
  });
});

describe("analyticsError", () => {
  const gql = (message: string) => ({ graphQLErrors: [{ message }], message });

  it("shows the not-found line for any backend refusal (never leaks existence)", () => {
    expect(analyticsError(gql("account not found"))).toBe("This account was not found, or you don't have access to it.");
  });
  it("explains an inverted range", () => {
    expect(analyticsError(gql("fromDate must be <= toDate"))).toBe("From date must be on or before the to date.");
  });
  it("reads errors from a 400 response body too", () => {
    const e = { graphQLErrors: [], networkError: { result: { errors: [{ message: "Variable '$userBrokerId' got invalid value" }] } }, message: "Response not successful" };
    expect(analyticsError(e)).toBe("This account was not found, or you don't have access to it.");
  });
  it("shows network and auth failures as they are", () => {
    expect(analyticsError({ graphQLErrors: [], message: "Network request failed" })).toBe("Network request failed");
    expect(analyticsError(gql("Signature has expired"))).toBe("Signature has expired");
    expect(analyticsError(undefined)).toBe("Something went wrong");
  });
});
