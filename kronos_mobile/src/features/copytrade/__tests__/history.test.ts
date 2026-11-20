import {
  dayKey,
  dayLabel,
  entryText,
  groupByDay,
  historyTotals,
  orderState,
  ordersByAccount,
  plural,
  pnlText,
  px,
  signalResult,
  time,
  tpLabel,
  tpsText,
  type HistoryOrder,
  type HistorySignal,
} from "../history";

const IST = "Asia/Kolkata";
// The web's dayKey, verbatim.
const webDayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: IST });

const sig = (o: Partial<HistorySignal>): HistorySignal => ({
  msgId: "1",
  postedAt: "2026-11-20T09:00:00+00:00",
  side: "buy",
  entryLow: 4010,
  entryHigh: 4012,
  sl: 4000,
  tps: [4015, 4020],
  totalVolume: 0.2,
  status: "open",
  closeReason: null,
  realizedPnl: null,
  closedAt: null,
  raw: null,
  traded: true,
  rejectionReason: null,
  orders: [],
  ...o,
});

const ord = (o: Partial<HistoryOrder>): HistoryOrder => ({
  account: "Winprofx-Demo",
  tpIndex: 1,
  kind: "market",
  volume: 0.04,
  entry: 4011,
  fillPrice: null,
  sl: 4000,
  tp: 4015,
  brokerState: "filled",
  realizedPnl: null,
  createdAt: null,
  closedAt: null,
  ticketId: "t1",
  ...o,
});

test("dayKey is the IST calendar day, same as the web's en-CA formula", () => {
  for (const iso of [
    "2026-11-19T18:29:59+00:00", // 23:59:59 IST on the 19th
    "2026-11-19T18:30:00+00:00", // 00:00 IST on the 20th
    "2026-11-20T23:59:00.123456+00:00",
    "2026-03-31T20:00:00Z",
  ]) {
    expect(dayKey(iso)).toBe(webDayKey(iso.replace(/(\.\d{3})\d+/, "$1")));
  }
  expect(dayKey("2026-11-19T18:30:00+00:00")).toBe("2026-11-20");
});

test("dayLabel and time use the web's en-IN IST formatting", () => {
  expect(dayLabel("2026-11-20")).toBe(
    new Date("2026-11-20T12:00:00+05:30").toLocaleDateString("en-IN", { timeZone: IST, weekday: "short", day: "2-digit", month: "short", year: "numeric" }),
  );
  const iso = "2026-11-20T09:05:00+00:00";
  expect(time(iso)).toBe(new Date(iso).toLocaleTimeString("en-IN", { timeZone: IST, hour: "2-digit", minute: "2-digit" }));
  expect(time(null)).toBe("—");
});

test("px / pnlText / tpsText / entryText", () => {
  expect(px(4012.346)).toBe("4012.35");
  expect(px(null)).toBe("—");
  expect(pnlText(12.5)).toBe("+12.50");
  expect(pnlText(-3.1)).toBe("-3.10");
  expect(pnlText(0)).toBe("0.00");
  expect(pnlText(null)).toBe("—");
  expect(tpsText([4015, 4020.5])).toBe("4015.00 · 4020.50");
  expect(tpsText([])).toBe("—");
  expect(entryText(sig({}))).toBe("4010.00 – 4012.00");
  expect(entryText(sig({ entryLow: 4010, entryHigh: 4010 }))).toBe("4010.00");
});

test("signalResult: not traded, open, close reason (or closed_<reason> status)", () => {
  expect(signalResult(sig({ traded: false }))).toEqual({ text: "Not traded", tone: "muted" });
  expect(signalResult(sig({}))).toEqual({ text: "Open", tone: "accent" });
  expect(signalResult(sig({ closeReason: "broker_sl" })).text).toBe("SL hit");
  expect(signalResult(sig({ status: "closed_expired" })).text).toBe("Expired (12h)");
  expect(signalResult(sig({ closeReason: "something_new" })).text).toBe("something_new");
});

test("order labels", () => {
  expect(orderState("filled")).toBe("Open");
  expect(orderState("cancelled")).toBe("Cancelled (not filled)");
  expect(orderState("weird")).toBe("weird");
  expect(orderState(null)).toBe("—");
  expect(tpLabel(3)).toBe("TP3");
  expect(tpLabel(203)).toBe("TP3 re-entry 2");
  expect(plural(1, "order")).toBe("1 order");
  expect(plural(2, "signal")).toBe("2 signals");
});

test("historyTotals counts traded signals and booked wins / losses", () => {
  const rows = [
    sig({ realizedPnl: 20 }),
    sig({ realizedPnl: -5.5 }),
    sig({ realizedPnl: null }),
    sig({ traded: false, realizedPnl: null }),
  ];
  expect(historyTotals(rows)).toEqual({ signals: 4, traded: 3, wins: 1, losses: 1, pnl: 14.5 });
  expect(historyTotals(null)).toEqual({ signals: 0, traded: 0, wins: 0, losses: 0, pnl: 0 });
});

test("groupByDay groups by IST day in API order; day P&L null when nothing is booked", () => {
  const rows = [
    sig({ postedAt: "2026-11-20T10:00:00+00:00", realizedPnl: 10 }),
    sig({ postedAt: "2026-11-19T19:00:00+00:00", realizedPnl: -4, traded: false }), // 00:30 IST on the 20th
    sig({ postedAt: "2026-11-19T10:00:00+00:00" }),
    sig({ postedAt: null }),
  ];
  const days = groupByDay(rows);
  expect(days.map((d) => [d.day, d.signals.length, d.traded, d.pnl])).toEqual([
    ["2026-11-20", 2, 1, 6],
    ["2026-11-19", 1, 1, null],
  ]);
});

test("ordersByAccount groups a signal's orders with each account's P&L", () => {
  const s = sig({
    orders: [
      ord({ ticketId: "1", realizedPnl: 5 }),
      ord({ ticketId: "2", account: "XM", realizedPnl: null }),
      ord({ ticketId: "3", realizedPnl: -2 }),
    ],
  });
  expect(ordersByAccount(s).map((a) => [a.account, a.orders.map((o) => o.ticketId), a.pnl])).toEqual([
    ["Winprofx-Demo", ["1", "3"], 3],
    ["XM", ["2"], null],
  ]);
});
