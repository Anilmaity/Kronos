// The /chart page's constants, colours and overlay drawing, ported from
// kronos_frontend/app/(main)/chart/_components/main.tsx. Pure (no React, no RN) so it is unit-tested.
import type { ChartSeries } from "@/components/chart/ChartView";
import type { Palette } from "@/lib/theme";
import type { Candle } from "./candles";
import { hhLlPath, swingLabels, zigzag, type SwingLabel } from "./zigzag";

// Every interval the backend's candles query serves (Kronos_Backend/apis/schema/query/get_candles.py
// INTERVAL_MAP). The mobile chart adds 3m and 30m, which the web does not offer.
export const INTERVALS = ["5s", "15s", "30s", "1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d"] as const;
export type Interval = (typeof INTERVALS)[number];

/** MetaTrader-style timeframe names shown in the app (the stored value stays the backend interval id). */
export const TF_LABEL: Record<Interval, string> = {
  "5s": "S5", "15s": "S15", "30s": "S30", "1m": "M1", "3m": "M3", "5m": "M5",
  "15m": "M15", "30m": "M30", "1h": "H1", "4h": "H4", "1d": "D1",
};
/** The always-visible quick row: seven fixed slots so every one fits a phone width at 44 dp+. */
export const QUICK_INTERVALS: readonly Interval[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];
/** The full timeframe sheet, grouped. */
export const TF_GROUPS: { title: string; items: readonly Interval[] }[] = [
  { title: "Seconds", items: ["5s", "15s", "30s"] },
  { title: "Minutes", items: ["1m", "3m", "5m", "15m", "30m"] },
  { title: "Hours", items: ["1h", "4h"] },
  { title: "Days", items: ["1d"] },
];
const isSeconds = (tf: Interval) => tf.endsWith("s");

export const CHART_TYPES = ["Candles", "Bars", "Line"] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export const SYMBOL = "XAU_USD";
export const CANDLE_LIMIT = 500;
// Scroll-back: fetch the CANDLE_LIMIT candles before the oldest loaded one. MAX_BARS bounds memory and
// redraw cost. (The web's LOAD_MORE_AT=30 trigger lives in ChartView as its own left-edge threshold.)
export const MAX_BARS = 20_000;
export const POLL_MS = 10_000;

// Market structure overlay (zigzag.ts): zigzag reversal %, H/L-HH/LH-HL/LL labels, and the
// HH -> LL -> HH -> LL trend line. Off by default so the chart opens plain.
export const ZIGZAG_OPTIONS = ["Off", "0.5%", "1.5%", "3%", "6%"] as const;
export type ZigzagOption = (typeof ZIGZAG_OPTIONS)[number];
export const TREND_OPTIONS = ["Off", "On"] as const;
export type TrendOption = (typeof TREND_OPTIONS)[number];

// The web's localStorage keys and defaults (SecureStore keys may not contain ":").
export const PREFS = {
  interval: { key: "kronos_chart_interval", options: INTERVALS, fallback: "5m" as Interval },
  zigzag: { key: "kronos_chart_zigzag", options: ZIGZAG_OPTIONS, fallback: "Off" as ZigzagOption },
  trend: { key: "kronos_chart_trend", options: TREND_OPTIONS, fallback: "On" as TrendOption },
  chartType: { key: "kronos_chart_type", options: CHART_TYPES, fallback: "Candles" as ChartType },
};

/** The web's stored(): a saved toolbar value if it is still a valid option, else the default. */
export function pickStored<T extends string>(v: string | null, options: readonly T[], fallback: T): T {
  return v && (options as readonly string[]).includes(v) ? (v as T) : fallback;
}

// Chart colours follow the app theme (operator request 2026-11-20: the canvas must match the app's
// background, not the web's fixed #DBDBDB). Candles keep the operator's style from db_utils.format_chart /
// plot_xau.py: green up, black down with black borders and wicks. On the dark theme "black" becomes light
// grey so down candles stay visible.
export type ChartPalette = {
  bg: string;
  text: string;
  scaleBorder: string;
  up: string;
  down: string;
  zigzag: string;
  trend: string;
  muted: string;
};

/** The light-theme palette (also the default for the pure helpers below). */
export const CHART_STYLE: ChartPalette = {
  bg: "#FAFAFC",
  text: "#4B4F58",
  scaleBorder: "rgba(18, 21, 31, 0.16)",
  up: "#089981",
  down: "#000000",
  zigzag: "#007AFF",
  trend: "#FF9500",
  muted: "#8E8E93",
};

/** The palette for the current app theme: the screen background, the theme's text and borders. */
export function chartPalette(scheme: "light" | "dark", c: Palette): ChartPalette {
  return {
    ...CHART_STYLE,
    bg: c.bg,
    text: c.text2,
    scaleBorder: c.borderStrong,
    up: c.up,
    down: scheme === "dark" ? "#D1D4DC" : "#000000",
    muted: c.text3,
  };
}

// bullish structure in the up colour, bearish in the down colour, first high/low muted
export function labelColor(label: SwingLabel, pal: ChartPalette = CHART_STYLE): string {
  if (label === "HH" || label === "HL") return pal.up;
  if (label === "LH" || label === "LL") return pal.down;
  return pal.muted;
}

/**
 * Chart options for one interval (ChartView deep-merges them over its defaults). The web's createChart
 * options, plus phone/MT5-style changes: opens on the latest ~50 readable candles (barSpacing 6, a small
 * right gap) instead of fitting every loaded bar; zoom-out floor so candles never shrink to slivers; a free
 * crosshair with price and time labels; seconds on the time axis only for second timeframes; no clock on D1.
 */
export function chartOptions(tf: Interval, pal: ChartPalette = CHART_STYLE) {
  return {
    layout: { background: { type: "solid", color: pal.bg }, textColor: pal.text, attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { visible: false } },
    rightPriceScale: { borderColor: pal.scaleBorder, scaleMargins: { top: 0.1, bottom: 0.1 } },
    timeScale: {
      borderColor: pal.scaleBorder,
      timeVisible: tf !== "1d",
      secondsVisible: isSeconds(tf),
      barSpacing: 6,
      rightOffset: 4,
      minBarSpacing: 1.5,
      maxBarSpacing: 40,
    },
    crosshair: {
      mode: 0, // Normal: follows the finger freely (MT5-like) rather than snapping to the close
      vertLine: { labelVisible: true },
      horzLine: { visible: true, labelVisible: true },
    },
  };
}

const PRICE = { priceFormat: { type: "price", precision: 2, minMove: 0.01 }, priceLineVisible: true, lastValueVisible: true };
const candleOptions = (pal: ChartPalette) => ({
  ...PRICE,
  upColor: pal.up,
  downColor: pal.down,
  borderVisible: true,
  borderUpColor: pal.down,
  borderDownColor: pal.down,
  wickUpColor: pal.down,
  wickDownColor: pal.down,
});
const barOptions = (pal: ChartPalette) => ({ ...PRICE, upColor: pal.up, downColor: pal.down, thinBars: false });
const closeLineOptions = (pal: ChartPalette) => ({ ...PRICE, color: pal.down, lineWidth: 2 });
const LINE_BASE = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
const zigzagLine = (pal: ChartPalette) => ({ color: pal.zigzag, lineWidth: 2, ...LINE_BASE });
const trendLine = (pal: ChartPalette) => ({ color: pal.trend, lineWidth: 3, ...LINE_BASE });

type Point = { time: number; value: number };
export type Marker = { time: number; position: "aboveBar" | "belowBar"; shape: "circle"; size: number; color: string; text: string };

/** The web's drawStructure(): zigzag line, HH-LL trend line and swing-label markers for the loaded bars. */
export function structureOverlay(bars: Candle[], opt: ZigzagOption, trend: TrendOption, pal: ChartPalette = CHART_STYLE): { zigzag: Point[]; trend: Point[]; markers: Marker[] } {
  if (opt === "Off" || bars.length < 3) return { zigzag: [], trend: [], markers: [] };
  const pivots = zigzag(bars, parseFloat(opt));
  const labels = swingLabels(pivots);
  const path = trend === "On" ? hhLlPath(pivots, labels) : [];
  return {
    zigzag: pivots.map((p) => ({ time: p.time, value: p.price })),
    trend: path.length > 1 ? path.map((p) => ({ time: p.time, value: p.price })) : [],
    markers: labels.map((p) => ({
      time: p.time,
      position: p.kind === "H" ? "aboveBar" : "belowBar",
      shape: "circle",
      size: 0.6,
      color: labelColor(p.label, pal),
      text: p.label,
    })),
  };
}

/** The primary price series for a chart type: candles (the web's), OHLC bars, or a close line. */
function priceSeries(bars: Candle[], type: ChartType, markers: Marker[], pal: ChartPalette): ChartSeries {
  // Candle is an interface (no index signature), so it needs the cast to ChartView's row type.
  const ohlc = bars as unknown as Record<string, unknown>[];
  if (type === "Bars") return { id: "candles", type: "Bar", data: ohlc, options: barOptions(pal), markers };
  if (type === "Line") return { id: "candles", type: "Line", data: bars.map((b) => ({ time: b.time, value: b.close })), options: closeLineOptions(pal), markers };
  return { id: "candles", type: "Candlestick", data: ohlc, options: candleOptions(pal), markers };
}

/** The three series the web adds (price series carrying the markers, zigzag line, trend line), for ChartView. */
export function chartSeries(
  bars: Candle[],
  opt: ZigzagOption,
  trend: TrendOption,
  type: ChartType = "Candles",
  pal: ChartPalette = CHART_STYLE,
): ChartSeries[] {
  const s = structureOverlay(bars, opt, trend, pal);
  return [
    priceSeries(bars, type, s.markers, pal),
    { id: "zigzag", type: "Line", data: s.zigzag, options: zigzagLine(pal) },
    { id: "trend", type: "Line", data: s.trend, options: trendLine(pal) },
  ];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** The bar's open time for the data window, in UTC like the chart axis: date only on D1, seconds on S*. */
export function barTime(time: number, tf: Interval): string {
  const d = new Date(time * 1000);
  const date = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  if (tf === "1d") return date;
  const hm = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  return `${date} ${isSeconds(tf) ? `${hm}:${p2(d.getUTCSeconds())}` : hm} UTC`;
}

/** Data-window extras: close - open and high - low, 2 dp, change signed. */
export function barStats(bar: Candle): { change: string; range: string; up: boolean } {
  const ch = bar.close - bar.open;
  return { change: `${ch >= 0 ? "+" : ""}${ch.toFixed(2)}`, range: (bar.high - bar.low).toFixed(2), up: ch >= 0 };
}

/** The web legend's values and colour for one bar: O/H/L/C to 2 dp, up colour when close >= open. */
export function legend(bar: Candle, pal: ChartPalette = CHART_STYLE): { color: string; o: string; h: string; l: string; c: string } {
  const isGreen = bar.close >= bar.open;
  return {
    color: isGreen ? pal.up : pal.down,
    o: bar.open.toFixed(2),
    h: bar.high.toFixed(2),
    l: bar.low.toFixed(2),
    c: bar.close.toFixed(2),
  };
}
