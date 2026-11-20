// Expected values follow the web's drawStructure / labelColor / legend / stored() in
// kronos_frontend/app/(main)/chart/_components/main.tsx.
import { chartSeries, CHART_STYLE, INTERVALS, labelColor, legend, pickStored, structureOverlay, ZIGZAG_OPTIONS } from "../model";
import { hhLlPath, swingLabels, zigzag } from "../zigzag";
import fixture from "./zigzag.fixture.json";

const bars = fixture.bars.map((b) => ({ ...b, open: b.low, close: b.high }));

describe("labelColor", () => {
  it("colours bullish structure up, bearish down, the first high/low muted", () => {
    expect(["HH", "HL", "LH", "LL", "H", "L"].map((l) => labelColor(l as any))).toEqual([
      "#089981",
      "#089981",
      "#000000",
      "#000000",
      "#8E8E93",
      "#8E8E93",
    ]);
  });
});

describe("structureOverlay (the web's drawStructure)", () => {
  it("draws nothing when the zigzag is off or there are fewer than 3 bars", () => {
    expect(structureOverlay(bars, "Off", "On")).toEqual({ zigzag: [], trend: [], markers: [] });
    expect(structureOverlay(bars.slice(0, 2), "1.5%", "On")).toEqual({ zigzag: [], trend: [], markers: [] });
  });

  it("maps pivots, the HH-LL path and labelled markers exactly as the web", () => {
    const want = fixture.cases["1.5"];
    const s = structureOverlay(bars, "1.5%", "On");
    expect(s.zigzag).toEqual(want.pivots.map((p) => ({ time: p.time, value: p.price })));
    expect(s.trend).toEqual(want.trend.map((p) => ({ time: p.time, value: p.price })));
    expect(s.markers.map((m) => m.text)).toEqual(want.labels);
    const piv = zigzag(bars, 1.5);
    const labels = swingLabels(piv);
    expect(s.markers).toEqual(
      labels.map((p) => ({
        time: p.time,
        position: p.kind === "H" ? "aboveBar" : "belowBar",
        shape: "circle",
        size: 0.6,
        color: labelColor(p.label),
        text: p.label,
      })),
    );
    expect(hhLlPath(piv, labels).length).toBeGreaterThan(1);
  });

  it("drops the trend line when Trend is off, keeps zigzag and labels", () => {
    const s = structureOverlay(bars, "0.5%", "Off");
    expect(s.trend).toEqual([]);
    expect(s.zigzag.length).toBeGreaterThan(0);
    expect(s.markers.length).toBe(s.zigzag.length);
  });

  it("parses every zigzag option the way the web does (parseFloat)", () => {
    for (const opt of ZIGZAG_OPTIONS.filter((o) => o !== "Off")) {
      expect(structureOverlay(bars, opt, "On").zigzag).toEqual(zigzag(bars, parseFloat(opt)).map((p) => ({ time: p.time, value: p.price })));
    }
  });
});

describe("chartSeries", () => {
  it("builds the candle series (with the label markers), the zigzag line and the trend line", () => {
    const s = chartSeries(bars, "3%", "On");
    expect(s.map((x) => [x.id, x.type])).toEqual([
      ["candles", "Candlestick"],
      ["zigzag", "Line"],
      ["trend", "Line"],
    ]);
    expect(s[0].data).toBe(bars);
    expect(s[0].markers).toEqual(structureOverlay(bars, "3%", "On").markers);
    expect(s[0].options).toMatchObject({ upColor: "#089981", downColor: "#000000", wickUpColor: "#000000", borderUpColor: "#000000" });
    expect(s[1].options).toMatchObject({ color: "#007AFF", lineWidth: 2 });
    expect(s[2].options).toMatchObject({ color: "#FF9500", lineWidth: 3 });
  });
});

describe("legend", () => {
  it("formats O/H/L/C to 2 dp, up colour when close >= open, else down", () => {
    expect(legend({ time: 1, open: 4000, high: 4012.345, low: 3999.1, close: 4000 })).toEqual({
      color: CHART_STYLE.up,
      o: "4000.00",
      h: "4012.34", // JS toFixed on the binary float, identical to the web
      l: "3999.10",
      c: "4000.00",
    });
    expect(legend({ time: 1, open: 4001, high: 4002, low: 3990, close: 3995.5 }).color).toBe(CHART_STYLE.down);
  });
});

describe("pickStored (the web's stored())", () => {
  it("keeps a valid saved option and falls back otherwise", () => {
    expect(pickStored("1h", INTERVALS, "5m")).toBe("1h");
    expect(pickStored("2h", INTERVALS, "5m")).toBe("5m");
    expect(pickStored(null, INTERVALS, "5m")).toBe("5m");
    expect(pickStored("", INTERVALS, "5m")).toBe("5m");
  });
});

describe("mobile timeframes and data window", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const m = require("../model");
  test("every interval has an MT5-style label; quick row and sheet use valid intervals only", () => {
    for (const tf of m.INTERVALS) expect(m.TF_LABEL[tf]).toMatch(/^[SMHD]\d+$/);
    for (const tf of m.QUICK_INTERVALS) expect(m.INTERVALS).toContain(tf);
    const grouped = m.TF_GROUPS.flatMap((g: { items: string[] }) => g.items);
    expect([...grouped].sort()).toEqual([...m.INTERVALS].sort());
  });
  test("time axis: seconds only on second timeframes, no clock on D1, readable first zoom", () => {
    expect(m.chartOptions("5s").timeScale).toMatchObject({ secondsVisible: true, timeVisible: true });
    expect(m.chartOptions("5m").timeScale).toMatchObject({ secondsVisible: false, timeVisible: true });
    expect(m.chartOptions("1d").timeScale).toMatchObject({ timeVisible: false });
    expect(m.chartOptions("1h").timeScale.barSpacing).toBeGreaterThanOrEqual(4);
  });
  test("barTime formats UTC per timeframe", () => {
    const t = Date.UTC(2026, 10, 20, 9, 5, 7) / 1000;
    expect(m.barTime(t, "1d")).toBe("20 Nov 2026");
    expect(m.barTime(t, "5m")).toBe("20 Nov 2026 09:05 UTC");
    expect(m.barTime(t, "15s")).toBe("20 Nov 2026 09:05:07 UTC");
  });
  test("barStats: signed change and range", () => {
    expect(m.barStats({ time: 1, open: 4000, high: 4010.5, low: 3995, close: 4003.25 })).toEqual({ change: "+3.25", range: "15.50", up: true });
    expect(m.barStats({ time: 1, open: 4000, high: 4001, low: 3990, close: 3992 }).change).toBe("-8.00");
  });
  test("chart types swap the primary series but keep the overlays", () => {
    const bars = [1, 2, 3].map((i) => ({ time: i, open: 1, high: 2, low: 0.5, close: 1.5 }));
    expect(m.chartSeries(bars, "Off", "On", "Bars")[0]).toMatchObject({ id: "candles", type: "Bar" });
    const line = m.chartSeries(bars, "Off", "On", "Line")[0];
    expect(line).toMatchObject({ id: "candles", type: "Line" });
    expect(line.data[0]).toEqual({ time: 1, value: 1.5 });
    expect(m.chartSeries(bars, "Off", "On").map((s: { id: string }) => s.id)).toEqual(["candles", "zigzag", "trend"]);
  });
});
