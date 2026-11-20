import {
  MULTIPLIERS,
  accountTotals,
  brokerLabel,
  closedOpen,
  exitThenDelete,
  filterBySource,
  isOpen,
  isTimeExit,
  mergeEquity,
  orderAmount,
  pendingExits,
  positionEntry,
  positionSide,
  requiredCapital,
  strategyDataParams,
  totals,
  triggerValue,
  visibleBrokers,
  type Broker,
  type Position,
  type Trigger,
  type UserStrategy,
} from "../model";

const us = (o: Partial<UserStrategy>): UserStrategy => ({
  id: "us",
  name: "S93 FVG Scalp",
  isActive: true,
  multiplyer: 1,
  lotSize: null,
  tradeSlUsd: null,
  maxSlPerTradeUsd: null,
  createdAt: "2026-11-01T10:00:00",
  activePositionsCount: 0,
  totalPositionCount: 0,
  totalProfitLoss: 0,
  realizedProfitLoss: 0,
  strategy: { id: "s", isActive: true, capitalRequired: "100000.00" },
  positions: [],
  ...o,
});

const broker = (o: Partial<Broker>): Broker => ({
  id: "b",
  isActive: true,
  name: "Anil Maity",
  label: "Winprofx-Demo",
  accountHolderName: "Anil Maity",
  marginAvailable: "",
  dailyDdFloor: null,
  maxDdFloor: null,
  dailyDdOffset: null,
  maxDdOffset: null,
  ddStatus: "",
  ddEquity: null,
  ddEquityAt: null,
  ddBlockedDay: null,
  userstrategys: [],
  ...o,
});

const trig = (o: Partial<Trigger>): Trigger => ({
  id: "t",
  createdAt: "2026-11-20T10:00:00",
  modifiedAt: "2026-11-20T10:00:00",
  triggerType: "STOPLOSS",
  triggerPrice: "4000.00",
  orderType: "LIMIT",
  side: "SELL",
  status: "PENDING",
  quantity: "0.10",
  ...o,
});

const pos = (o: Partial<Position>): Position => ({
  id: "p",
  symbol: "XAU_USD",
  quantity: "0.10",
  profitLoss: 0,
  avgBuyPrice: "0.00",
  avgSellPrice: "0.00",
  totalValue: 0,
  ltp: 4010,
  triggers: [],
  Orders: [],
  ...o,
});

const VIP = "c708a216-5c5f-41b4-a63b-7e13d15ce090";

test("filterBySource keeps the family's rows (by id or name prefix) and drops empty accounts", () => {
  const data = [
    broker({ id: "a", userstrategys: [us({ id: "1", strategy: { id: VIP, isActive: true, capitalRequired: "0" } }), us({ id: "2" })] }),
    broker({ id: "b", userstrategys: [us({ id: "3", name: "Neymar VIP (copy)" })] }),
    broker({ id: "c", userstrategys: [us({ id: "4" })] }),
  ];
  expect(filterBySource(data).length).toBe(3);
  const vip = filterBySource(data, "neymar-vip");
  expect(vip.map((b) => b.id)).toEqual(["a", "b"]);
  expect(vip[0].userstrategys.map((s) => s.id)).toEqual(["1"]);
  expect(filterBySource(data, "neymar")).toEqual([]);
});

test("visibleBrokers hides removed rows and empty accounts", () => {
  const data = [broker({ id: "a", userstrategys: [us({ id: "1" }), us({ id: "2" })] }), broker({ id: "b", userstrategys: [us({ id: "3" })] })];
  const v = visibleBrokers(data, ["2", "3"]);
  expect(v.map((b) => b.id)).toEqual(["a"]);
  expect(v[0].userstrategys.map((s) => s.id)).toEqual(["1"]);
});

test("mergeEquity overlays the live drawdown fields by account id", () => {
  const data = [broker({ id: "a", ddEquity: "100", ddStatus: "" }), broker({ id: "b", ddEquity: "5" })];
  const out = mergeEquity(data, [{ id: "a", ddEquity: "120.50", ddStatus: "blocked_today" }]);
  expect(out[0].ddEquity).toBe("120.50");
  expect(out[0].ddStatus).toBe("blocked_today");
  expect(out[0].label).toBe("Winprofx-Demo");
  expect(out[1]).toBe(data[1]);
});

test("totals: total, closed (realized), open = total − closed, open trades, rows", () => {
  const data = [
    broker({ userstrategys: [us({ totalProfitLoss: -40, realizedProfitLoss: -55.5, activePositionsCount: 2 }), us({ totalProfitLoss: 12.25, realizedProfitLoss: null })] }),
    broker({ userstrategys: [us({ totalProfitLoss: 100, realizedProfitLoss: 100, activePositionsCount: 1 })] }),
  ];
  expect(totals(data)).toEqual({ total: 72.25, closed: 44.5, open: 27.75, openTrades: 3, rows: 3 });
  expect(accountTotals(data[1])).toEqual({ total: 100, closed: 100, open: 0, openTrades: 1, rows: 1 });
  expect(totals([])).toEqual({ total: 0, closed: 0, open: 0, openTrades: 0, rows: 0 });
});

test("brokerLabel = label || name", () => {
  expect(brokerLabel({ label: "Winprofx-Demo", name: "Anil" })).toBe("Winprofx-Demo");
  expect(brokerLabel({ label: "", name: "Anil" })).toBe("Anil");
  expect(brokerLabel({ label: null, name: null })).toBe("");
});

test("side and entry follow the backend: long has avgBuyPrice, short has avgSellPrice", () => {
  const long = pos({ avgBuyPrice: "4012.35" });
  const short = pos({ avgSellPrice: "4020.10" });
  expect(positionSide(long)).toBe("BUY");
  expect(positionEntry(long)).toBe("4012.35");
  expect(positionSide(short)).toBe("SELL");
  expect(positionEntry(short)).toBe("4020.10");
  expect(positionSide(pos({}))).toBeNull();
  expect(positionEntry(pos({}))).toBe("0.00");
});

test("isOpen: quantity != 0", () => {
  expect(isOpen(pos({ quantity: "0.10" }))).toBe(true);
  expect(isOpen(pos({ quantity: "0.00" }))).toBe(false);
});

test("TIME_EXIT is CUSTOM + orderType TIME_EXIT; its triggerPrice is an epoch shown as a time", () => {
  const te = trig({ triggerType: "CUSTOM", orderType: "TIME_EXIT", triggerPrice: "1763650800.00" });
  expect(isTimeExit(te)).toBe(true);
  expect(isTimeExit(trig({ triggerType: "CUSTOM" }))).toBe(false);
  expect(triggerValue(te)).toBe(new Date(1763650800 * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }));
  expect(triggerValue(trig({}))).toBe("4000.00");
});

test("pendingExits lists pending SL / TP / trail / time exits only", () => {
  const p = pos({
    triggers: [
      trig({ id: "1", triggerType: "STOPLOSS", triggerPrice: "3990.00" }),
      trig({ id: "2", triggerType: "TARGET", triggerPrice: "4030.00" }),
      trig({ id: "3", triggerType: "TARGET", triggerPrice: "4050.00", status: "CANCELLED" }),
      trig({ id: "4", triggerType: "TRAILING_STOPLOSS_POINTS", triggerPrice: "4001.00" }),
      trig({ id: "5", triggerType: "ENTRY", triggerPrice: "4010.00" }),
      trig({ id: "6", triggerType: "CUSTOM", orderType: "TIME_EXIT", triggerPrice: "1763650800" }),
    ],
  });
  const out = pendingExits(p);
  expect(out.map((e) => [e.label, e.kind])).toEqual([
    ["SL", "sl"],
    ["TP", "tp"],
    ["Trail SL", "sl"],
    ["Exit at", "time"],
  ]);
  expect(out[0].value).toBe("3990.00");
  expect(out[1].value).toBe("4030.00");
});

test("order amount = qty × price × 100 oz; required capital = capital × multiplier (parseInt)", () => {
  expect(orderAmount({ quantity: "0.10", price: "4012.35" })).toBeCloseTo(40123.5, 6);
  expect(requiredCapital(us({ multiplyer: 3, strategy: { id: "s", isActive: true, capitalRequired: "100000.00" } }))).toBe(300000);
  expect(requiredCapital(us({ strategy: null }))).toBeNaN();
});

test("closedOpen splits a copy row's P&L only when realized is known", () => {
  expect(closedOpen({ totalProfitLoss: -10, realizedProfitLoss: -25 })).toEqual({ closed: -25, open: 15 });
  expect(closedOpen({ totalProfitLoss: 5, realizedProfitLoss: null })).toBeNull();
});

test("strategy-data link params mirror the web's ?us=&view= and the multiplier menu is 1–15", () => {
  expect(strategyDataParams("abc", "paper", "S93 FVG Scalp")).toEqual({ us: "abc", view: "paper", name: "S93 FVG Scalp" });
  expect(MULTIPLIERS[0]).toBe(1);
  expect(MULTIPLIERS[MULTIPLIERS.length - 1]).toBe(15);
});

test("exitThenDelete: active → exit first; a failed or thrown exit never deletes", async () => {
  const calls: string[] = [];
  const del = async () => void calls.push("delete");
  const exitOk = async () => (calls.push("exit"), true);
  const exitFail = async () => (calls.push("exit"), false);

  expect(await exitThenDelete(true, exitOk, del)).toBe("deleted");
  expect(calls).toEqual(["exit", "delete"]);

  calls.length = 0;
  expect(await exitThenDelete(true, exitFail, del)).toBe("exitFailed");
  expect(calls).toEqual(["exit"]);

  calls.length = 0;
  expect(await exitThenDelete(false, exitFail, del)).toBe("deleted"); // paused: the web deletes without an exit
  expect(calls).toEqual(["delete"]);

  calls.length = 0;
  await expect(exitThenDelete(true, async () => { throw new Error("Session refreshed, tap again"); }, del)).rejects.toThrow("Session refreshed");
  expect(calls).toEqual([]);
});
