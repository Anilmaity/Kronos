import {
  availableBrokers,
  brokerName,
  brokerOptionNote,
  ddStatusLabel,
  emptyRisk,
  equityLine,
  formatLot,
  formatUsd,
  lotError,
  lotPrefill,
  riskError,
  riskFromRow,
  riskVariables,
  usableBroker,
  type BrokerOption,
} from "../risk";
import { SOURCE_STRATEGY_IDS, matchesSource } from "../sources";

test("lotError mirrors the backend parse_lot: 0.01–100 in 0.01 steps", () => {
  expect(lotError("")).toBe("Enter a lot, e.g. 0.1");
  expect(lotError("abc")).toBe("Enter a lot, e.g. 0.1");
  expect(lotError("0.001")).toBe("Minimum is 0.01");
  expect(lotError("100.01")).toBe("Maximum is 100");
  expect(lotError("0.015")).toBe("Use steps of 0.01 (e.g. 0.1, 0.25)");
  expect(lotError("0.1")).toBeNull();
  expect(lotError("0.29")).toBeNull(); // 0.29*100 = 28.999999999999996, within 1e-6
  expect(lotError("100")).toBeNull();
});

test("riskError: positive amounts, drawdown below equity − 10", () => {
  expect(riskError(emptyRisk())).toBeNull();
  expect(riskError({ ...emptyRisk(), tradeSl: "0" })).toBe("Trade SL must be greater than 0");
  expect(riskError({ ...emptyRisk(), maxSl: "-5" })).toBe("Max SL per trade must be greater than 0");
  expect(riskError({ ...emptyRisk(), dailyAmount: "x" })).toBe("Daily drawdown must be greater than 0");
  expect(riskError({ ...emptyRisk(), dailyAmount: "991" }, 1000)).toBe("Daily drawdown must be smaller than the equity 1000.00");
  expect(riskError({ ...emptyRisk(), maxAmount: "990" }, 1000)).toBe("Max drawdown must be smaller than the equity 1000.00");
  expect(riskError({ ...emptyRisk(), dailyAmount: "989.99" }, 1000)).toBeNull();
  expect(riskError({ ...emptyRisk(), dailyAmount: "5000" }, null)).toBeNull();
});

test("riskVariables: empty = null (clears), numbers otherwise", () => {
  expect(riskVariables({ tradeSl: "200", maxSl: "90", dailyAmount: "", maxAmount: " " })).toEqual({
    tradeSlUsd: 200,
    maxSlPerTradeUsd: 90,
    dailyDdOffset: null,
    maxDdOffset: null,
  });
});

test("riskFromRow prefill: Number-normalised strings, max SL defaults to 90", () => {
  expect(riskFromRow({ tradeSlUsd: "200.00", maxSlPerTradeUsd: null }, { dailyDdOffset: "230.00", maxDdOffset: null })).toEqual({
    tradeSl: "200",
    maxSl: "90",
    dailyAmount: "230",
    maxAmount: "",
  });
});

test("equityLine under a drawdown field", () => {
  expect(equityLine(null, "230")).toBeNull();
  expect(equityLine(10012.4, "")).toBe("Live equity 10012.40");
  expect(equityLine(10012.4, "230")).toBe("Live equity 10012.40 · closes all at 9782.40");
  expect(equityLine(10012.4, "abc")).toBe("Live equity 10012.40");
});

test("lot display and prefill", () => {
  expect(formatLot("0.20")).toBe("0.2 lot");
  expect(formatLot(null)).toBe("Auto");
  expect(lotPrefill("0.20")).toBe("0.2");
  expect(lotPrefill(null)).toBe("0.1");
});

test("formatUsd: en-US grouping, up to 2 dp, dash when empty", () => {
  expect(formatUsd("10012.456")).toBe("10,012.46");
  expect(formatUsd("230.00")).toBe("230");
  expect(formatUsd(null)).toBe("—");
  expect(formatUsd("")).toBe("—");
});

test("ddStatusLabel maps the copy-trader guard status", () => {
  expect(ddStatusLabel("breached_daily")).toEqual({ text: "Daily DD hit — closed", tone: "down" });
  expect(ddStatusLabel("breached_max")?.text).toBe("Max DD hit — closed");
  expect(ddStatusLabel("near_daily")?.text).toBe("Blocked today");
  expect(ddStatusLabel("near_max")?.text).toBe("Blocked today");
  expect(ddStatusLabel("blocked_today")?.text).toBe("Blocked today");
  expect(ddStatusLabel("floor_above_equity")?.text).toBe("Floor ≥ equity — check");
  expect(ddStatusLabel("")).toBeNull();
  expect(ddStatusLabel(null)).toBeNull();
});

const opt = (o: Partial<BrokerOption>): BrokerOption => ({
  id: "12345678-aaaa",
  label: null,
  name: null,
  accountHolderName: null,
  metaAccountId: null,
  hasToken: false,
  isActive: true,
  ddEquity: null,
  userstrategys: [],
  ...o,
});

test("Add Data account picker: hide accounts on the tab, mark unusable ones", () => {
  const vip = SOURCE_STRATEGY_IDS["neymar-vip"];
  const on = opt({ id: "on", userstrategys: [{ id: "x", strategy: { id: vip[0] } }] });
  const free = opt({ id: "free", metaAccountId: "3eefc570", hasToken: true, userstrategys: [{ id: "y", strategy: null }] });
  expect(availableBrokers([on, free], vip).map((b) => b.id)).toEqual(["free"]);
  expect(usableBroker(free)).toBe(true);
  expect(brokerOptionNote(free)).toBeNull();
  expect(brokerOptionNote(opt({ isActive: false }))).toBe("inactive");
  expect(brokerOptionNote(opt({ metaAccountId: "m" }))).toBe("no MetaAPI token — add it in Accounts");
  expect(usableBroker(opt({ metaAccountId: "m" }))).toBe(false);
});

test("brokerName falls back label → name → holder → meta id → id[0:8]", () => {
  expect(brokerName(opt({ label: "L", name: "N" }))).toBe("L");
  expect(brokerName(opt({ name: "N", accountHolderName: "H" }))).toBe("N");
  expect(brokerName(opt({ accountHolderName: "H" }))).toBe("H");
  expect(brokerName(opt({ metaAccountId: "M" }))).toBe("M");
  expect(brokerName(opt({}))).toBe("12345678");
});

test("matchesSource by strategy id or name prefix", () => {
  expect(matchesSource({ strategy: { id: "d9bf1604-9ee0-4454-b3c1-b7335ff8915f" } }, "neymar")).toBe(true);
  expect(matchesSource({ name: "Neymar Telegram Copy (Account 3)", strategy: { id: "z" } }, "neymar")).toBe(true);
  expect(matchesSource({ name: "Neymar VIP", strategy: null }, "neymar")).toBe(false);
  expect(matchesSource({ name: "Neymar VIP", strategy: null }, "neymar-vip")).toBe(true);
  expect(matchesSource({ name: "S93 FVG Scalp", strategy: { id: "z" } }, "neymar-vip")).toBe(false);
});
