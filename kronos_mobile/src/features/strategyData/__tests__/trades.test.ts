import {
  backtestStatusText,
  dayMarkers,
  dayStartOf,
  fmtTradeUsd,
  isBusy,
  lotChoices,
  normalizeView,
  rescale,
  shownLotOf,
  toPayload,
  utcDay,
  utcTime,
  type Result,
  type Trade,
} from "../trades";

const DAY = "2026-11-12";
const D0 = Date.parse(`${DAY}T00:00:00Z`) / 1000;

const trade = (over: Partial<Trade>): Trade => ({
  entryTime: D0 + 3600,
  exitTime: D0 + 4000,
  side: "BUY",
  entryPrice: 4000,
  exitPrice: 4008,
  stopLoss: 3976,
  takeProfit: 4008,
  pnlUsd: 8,
  outcome: "TP",
  note: "",
  ...over,
});

const result = (over: Partial<Result>): Result => ({
  status: "DONE",
  progressPct: null,
  error: null,
  periodStart: "2026-09-11",
  periodEnd: "2026-11-12",
  baseLot: 0.01,
  trades: [],
  ...over,
});

describe("normalizeView (web page.tsx)", () => {
  it("keeps paper/live/lab and falls back to backtest", () => {
    expect(normalizeView("paper")).toBe("paper");
    expect(normalizeView("live")).toBe("live");
    expect(normalizeView("lab")).toBe("lab");
    expect(normalizeView("backtest")).toBe("backtest");
    expect(normalizeView(undefined)).toBe("backtest");
    expect(normalizeView("LIVE")).toBe("backtest");
  });
});

describe("utcDay / utcTime", () => {
  it("are UTC, not local", () => {
    expect(utcDay(D0 + 86399)).toBe(DAY);
    expect(utcDay(D0 + 86400)).toBe("2026-11-13");
    expect(utcTime(D0 + 2 * 3600 + 15 * 60 + 59)).toBe("02:15");
  });
});

describe("toPayload", () => {
  it("buckets by UTC entry day and counts win/loss days", () => {
    const p = toPayload([
      trade({ pnlUsd: 8 }),
      trade({ pnlUsd: -24, entryTime: D0 + 7200 }),
      trade({ pnlUsd: 8, entryTime: D0 + 86400 + 60 }),
    ]);
    expect(p.days).toEqual([
      { date: DAY, pnlUsd: -16, trades: 2 },
      { date: "2026-11-13", pnlUsd: 8, trades: 1 },
    ]);
    expect(p.monthPnlUsd).toBe(-8);
    expect(p.monthTrades).toBe(3);
    expect(p.winDays).toBe(1);
    expect(p.lossDays).toBe(1);
    expect(p.accounts).toEqual([]);
  });
});

describe("lot rescale", () => {
  const ts = [trade({ pnlUsd: 8 }), trade({ pnlUsd: -24 })];

  it("shows the results' own lot until a chip is picked", () => {
    expect(shownLotOf(0.01, null)).toBe(0.01);
    expect(shownLotOf(0.01, 0.04)).toBe(0.04);
    expect(rescale(ts, 0.01, null).map((t) => t.pnlUsd)).toEqual([8, -24]);
  });

  it("multiplies pnlUsd by shownLot / baseLot", () => {
    expect(rescale(ts, 0.01, 0.04).map((t) => t.pnlUsd)).toEqual([8 * (0.04 / 0.01), -24 * (0.04 / 0.01)]);
    expect(rescale(ts, 0.12, 0.01).map((t) => t.pnlUsd)).toEqual([8 * (0.01 / 0.12), -24 * (0.01 / 0.12)]);
  });

  it("never rescales Live (baseLot null), whatever chip was picked before", () => {
    expect(shownLotOf(null, 0.12)).toBeNull();
    expect(rescale(ts, null, 0.12).map((t) => t.pnlUsd)).toEqual([8, -24]);
  });

  it("does not mutate the input trades", () => {
    rescale(ts, 0.01, 0.1);
    expect(ts[0].pnlUsd).toBe(8);
  });

  it("lists the base lot with the fixed chips, de-duplicated and ascending", () => {
    expect(lotChoices(0.01)).toEqual([0.01, 0.04, 0.1, 0.12]);
    expect(lotChoices(0.12)).toEqual([0.01, 0.04, 0.1, 0.12]);
    expect(lotChoices(0.02)).toEqual([0.01, 0.02, 0.04, 0.1, 0.12]);
  });
});

describe("fmtTradeUsd", () => {
  it("is signed with 2 dp, zero as +", () => {
    expect(fmtTradeUsd(8)).toBe("+$8.00");
    expect(fmtTradeUsd(-24)).toBe("-$24.00");
    expect(fmtTradeUsd(0)).toBe("+$0.00");
    expect(fmtTradeUsd(1.005 * 4)).toBe("+$4.02");
  });
});

describe("backtest status", () => {
  it("matches the web's status line", () => {
    expect(backtestStatusText(result({ status: "NONE" }))).toBe("No backtest yet for this strategy.");
    expect(backtestStatusText(result({ status: "RUNNING", progressPct: 41.6 }))).toBe("Backtest running - 42%");
    expect(backtestStatusText(result({ status: "PENDING", progressPct: null }))).toBe("Backtest pending - 0%");
    expect(backtestStatusText(result({ status: "DONE" }))).toBe("Covers 2026-09-11 to 2026-11-12");
    expect(backtestStatusText(result({ status: "CANCELLED" }))).toBe("Backtest cancelled");
    expect(backtestStatusText(result({ status: "FAILED", error: "x".repeat(200) }))).toBe(`Backtest failed: ${"x".repeat(160)}`);
  });

  it("is busy only while pending or running", () => {
    expect(isBusy(result({ status: "PENDING" }))).toBe(true);
    expect(isBusy(result({ status: "RUNNING" }))).toBe(true);
    expect(isBusy(result({ status: "DONE" }))).toBe(false);
    expect(isBusy(null)).toBe(false);
  });
});

describe("dayMarkers (web DayChart)", () => {
  it("puts an entry arrow and an exit circle per trade, snapped to the minute and sorted", () => {
    const start = dayStartOf(DAY);
    expect(start).toBe(D0);
    const m = dayMarkers(
      [
        trade({ side: "SELL", entryTime: D0 + 7230, exitTime: D0 + 7500, pnlUsd: -24 }),
        trade({ side: "BUY", entryTime: D0 + 3615, exitTime: D0 + 3900, pnlUsd: 8 }),
      ],
      start,
    );
    expect(m).toEqual([
      { time: D0 + 3600, position: "belowBar", shape: "arrowUp", color: "#007AFF", text: "2 BUY" },
      { time: D0 + 3840, position: "aboveBar", shape: "circle", color: "#089981", text: "2 +$8.00" },
      { time: D0 + 7200, position: "aboveBar", shape: "arrowDown", color: "#FF3B30", text: "1 SELL" },
      { time: D0 + 7440, position: "belowBar", shape: "circle", color: "#FF3B30", text: "1 -$24.00" },
    ]);
  });

  it("clamps an exit after midnight to the day's last bar", () => {
    const m = dayMarkers([trade({ entryTime: D0 + 86000, exitTime: D0 + 90000 })], D0);
    expect(m[1].time).toBe(D0 + 86340);
  });
});
