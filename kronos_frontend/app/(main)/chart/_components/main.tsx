'use client';

import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  createChart,
  createSeriesMarkers,
  CandlestickSeries,
  LineSeries,
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesMarker,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import { gql } from "@apollo/client";
import { useTheme } from "next-themes";
import { client } from "@/GraphQL/client";
import { toast } from "sonner";
import { Maximize2, Minimize2, Play, Pause, SkipForward, X } from "lucide-react";

import { zigzag, swingLabels, hhLlPath, type SwingLabel } from "@/utils/zigzag";
import { mergeLatest, prependOlder } from "@/utils/candles";
import {
  SPEEDS,
  speedToMs,
  nearestBarIndex,
  stepForward,
  atEnd,
  visibleSlice,
  type Speed,
} from "@/utils/replay";

// Red replay cursor — the tv-down red, clearly visible on both the light (#FAFAFC) and the
// dark (#12151F) canvas.
const REPLAY_LINE = "#F23645";

// A lightweight-charts@5 series primitive that draws a single vertical line at the cursor
// bar's time. Preferred over a marker: a full-height line reads unmistakably in both themes.
class ReplayCursor implements ISeriesPrimitive<Time> {
  private _time: UTCTimestamp | null = null;
  private _chart: SeriesAttachedParameter<Time>["chart"] | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _paneView: ReplayCursorPaneView;

  constructor() {
    this._paneView = new ReplayCursorPaneView(this);
  }
  attached(param: SeriesAttachedParameter<Time>): void {
    this._chart = param.chart;
    this._requestUpdate = param.requestUpdate;
  }
  detached(): void {
    this._chart = null;
    this._requestUpdate = null;
  }
  updateAllViews(): void {}
  paneViews(): readonly IPrimitivePaneView[] {
    return [this._paneView];
  }
  setCursor(time: UTCTimestamp | null): void {
    this._time = time;
    this._requestUpdate?.();
  }
  get time(): UTCTimestamp | null {
    return this._time;
  }
  get chart() {
    return this._chart;
  }
}

class ReplayCursorPaneView implements IPrimitivePaneView {
  constructor(private _source: ReplayCursor) {}
  zOrder() {
    return "top" as const;
  }
  renderer(): IPrimitivePaneRenderer | null {
    const chart = this._source.chart;
    const time = this._source.time;
    if (!chart || time == null) return null;
    const x = chart.timeScale().timeToCoordinate(time);
    if (x == null) return null;
    return {
      draw(target) {
        target.useBitmapCoordinateSpace((scope) => {
          const ctx = scope.context;
          const px = Math.round((x as number) * scope.horizontalPixelRatio);
          ctx.save();
          ctx.strokeStyle = REPLAY_LINE;
          ctx.lineWidth = Math.max(1, Math.floor(2 * scope.horizontalPixelRatio));
          ctx.beginPath();
          ctx.moveTo(px, 0);
          ctx.lineTo(px, scope.bitmapSize.height);
          ctx.stroke();
          ctx.restore();
        });
      },
    };
  }
}

interface CandleData {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
}

const INTERVALS = ["5s", "15s", "30s", "1m", "5m", "15m", "1h", "4h", "1d"] as const;
type Interval = (typeof INTERVALS)[number];

const SYMBOL = "XAU_USD";
const CANDLE_LIMIT = 500;
// Scroll-back: when the view gets within LOAD_MORE_AT bars of the oldest loaded candle, fetch
// the CANDLE_LIMIT candles before it. MAX_BARS bounds memory and redraw cost.
const LOAD_MORE_AT = 30;
const MAX_BARS = 20_000;
const POLL_MS = 10_000;
const STORAGE_KEY = "kronos:chart:interval";

// Market structure overlay (utils/zigzag.ts): zigzag reversal %, H/L-HH/LH-HL/LL labels,
// and the HH -> LL -> HH -> LL trend line. Off by default so the chart opens plain.
const ZIGZAG_OPTIONS = ["Off", "0.5%", "1.5%", "3%", "6%"] as const;
type ZigzagOption = (typeof ZIGZAG_OPTIONS)[number];
const TREND_OPTIONS = ["Off", "On"] as const;
type TrendOption = (typeof TREND_OPTIONS)[number];
const ZIGZAG_KEY = "kronos:chart:zigzag";
const TREND_KEY = "kronos:chart:trend";

function stored<T extends string>(key: string, options: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const v = window.localStorage.getItem(key) as T | null;
  return v && options.includes(v) ? v : fallback;
}

// The chart canvas uses the operator's own chart style in every app theme — the same as
// KronosStrategies/strategies/shared/db_utils.py::format_chart and ClaudeTradingRD/plot_xau.py:
// green up / black down candles with black borders and wicks on #DBDBDB, no grid.
// Canvas follows the app theme (operator 2026-11-22, same as the mobile app): the page
// background and the theme's text/borders (globals.css --tv-* tokens). Candles keep the
// operator's style: green up, black down/borders/wicks; on dark, black becomes light grey.
const BASE = { up: "#089981", zigzag: "#007AFF", trend: "#FF9500", muted: "#8E8E93" };
const PALETTES = {
  light: { ...BASE, bg: "#FAFAFC", text: "#4B4F58", scaleBorder: "rgba(18, 21, 31, 0.16)", down: "#000000", legendBg: "rgba(255,255,255,0.72)", legendBorder: "rgba(0,0,0,0.12)" },
  dark: { ...BASE, bg: "#12151F", text: "#B4B8C2", scaleBorder: "rgba(255, 255, 255, 0.14)", down: "#D1D4DC", legendBg: "rgba(26,30,41,0.72)", legendBorder: "rgba(255,255,255,0.14)" },
};
type ChartPalette = (typeof PALETTES)["light"];

// bullish structure in the up colour, bearish in the down colour, first high/low muted
function labelColor(label: SwingLabel, pal: ChartPalette): string {
  if (label === "HH" || label === "HL") return pal.up;
  if (label === "LH" || label === "LL") return pal.down;
  return pal.muted;
}

const CANDLES_QUERY = gql`
  query Candles($symbol: String!, $interval: String!, $limit: Int, $before: Int) {
    candles(symbol: $symbol, interval: $interval, limit: $limit, before: $before) {
      time
      open
      high
      low
      close
    }
  }
`;

const CandleChart = () => {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const legendRef = useRef<HTMLDivElement | null>(null);
  const firstLoadRef = useRef(true);
  const intervalRef = useRef<string>("");
  const loadingOlderRef = useRef(false);
  const historyDoneRef = useRef(false);
  const candlesRef = useRef<CandleData[]>([]);
  const zigzagSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const trendSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const replayCursorRef = useRef<ReplayCursor | null>(null);

  // Bar-replay: a cursor index into candlesRef. While active, the candle series, overlays and
  // fit all use candles.slice(0, index+1); live polling pauses. Refs drive the stable callbacks;
  // the state mirrors render the toolbar (ref-heavy pattern, matching the rest of this component).
  const replayActiveRef = useRef(false);
  const replayIndexRef = useRef(0);
  const armingRef = useRef(false);
  const onBarClickRef = useRef<(time: number) => void>(() => {});
  const [arming, setArming] = useState(false);
  const [replayActive, setReplayActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [atLiveEdge, setAtLiveEdge] = useState(false); // cursor on the newest loaded bar
  const [speed, setSpeed] = useState<Speed>(1);
  armingRef.current = arming;

  const [interval, setIntervalState] = useState<Interval>(() => {
    if (typeof window === "undefined") return "5m";
    const stored = window.localStorage.getItem(STORAGE_KEY) as Interval | null;
    return stored && INTERVALS.includes(stored) ? stored : "5m";
  });

  const [zigzagOpt, setZigzagOpt] = useState<ZigzagOption>(() =>
    stored(ZIGZAG_KEY, ZIGZAG_OPTIONS, "Off"),
  );
  const [trendOpt, setTrendOpt] = useState<TrendOption>(() =>
    stored(TREND_KEY, TREND_OPTIONS, "On"),
  );
  const { resolvedTheme } = useTheme();
  const palRef = useRef<ChartPalette>(PALETTES.light);
  palRef.current = PALETTES[resolvedTheme === "dark" ? "dark" : "light"];

  // ref so the polling fetch always draws with the current toggles
  const overlayRef = useRef({ zigzagOpt, trendOpt });
  overlayRef.current = { zigzagOpt, trendOpt };

  const drawStructure = useCallback(() => {
    const zz = zigzagSeriesRef.current;
    const tr = trendSeriesRef.current;
    const mk = markersRef.current;
    if (!zz || !tr || !mk) return;
    const { zigzagOpt: opt, trendOpt: trend } = overlayRef.current;
    const bars = visibleSlice(candlesRef.current, replayActiveRef.current, replayIndexRef.current);
    if (opt === "Off" || bars.length < 3) {
      zz.setData([]);
      tr.setData([]);
      mk.setMarkers([]);
      return;
    }
    const pivots = zigzag(bars, parseFloat(opt));
    const labels = swingLabels(pivots);
    zz.setData(pivots.map((p) => ({ time: p.time as UTCTimestamp, value: p.price })));
    const path = trend === "On" ? hhLlPath(pivots, labels) : [];
    tr.setData(
      path.length > 1 ? path.map((p) => ({ time: p.time as UTCTimestamp, value: p.price })) : [],
    );
    const markers: SeriesMarker<Time>[] = labels.map((p) => ({
      time: p.time as UTCTimestamp,
      position: p.kind === "H" ? "aboveBar" : "belowBar",
      shape: "circle",
      size: 0.6,
      color: labelColor(p.label, palRef.current),
      text: p.label,
    }));
    mk.setMarkers(markers);
  }, []);

  // Reveal the bars up to the cursor on the candle series + overlays, and move the red line.
  const renderReplay = useCallback(() => {
    const slice = visibleSlice(candlesRef.current, true, replayIndexRef.current);
    candleSeriesRef.current?.setData(slice);
    drawStructure();
    replayCursorRef.current?.setCursor(slice.length ? slice[slice.length - 1].time : null);
    setAtLiveEdge(atEnd(replayIndexRef.current, candlesRef.current.length - 1));
  }, [drawStructure]);

  // Leave replay: restore the full series + overlays, drop the line, return to the live edge.
  const exitReplay = useCallback(() => {
    replayActiveRef.current = false;
    replayIndexRef.current = 0;
    setReplayActive(false);
    setPlaying(false);
    setArming(false);
    setAtLiveEdge(false);
    replayCursorRef.current?.setCursor(null);
    candleSeriesRef.current?.setData(candlesRef.current);
    drawStructure();
    chartRef.current?.timeScale().scrollToRealTime();
  }, [drawStructure]);

  const startReplay = useCallback(
    (index: number) => {
      replayActiveRef.current = true;
      replayIndexRef.current = index;
      setReplayActive(true);
      setPlaying(false);
      setArming(false);
      renderReplay();
      chartRef.current?.timeScale().fitContent();
    },
    [renderReplay],
  );

  // Arming: the next bar click sets the start. Clicking the newest bar is a no-op (nothing to reveal).
  onBarClickRef.current = (time: number) => {
    if (!armingRef.current) return;
    const bars = candlesRef.current;
    const idx = nearestBarIndex(
      bars.map((b) => b.time),
      time,
    );
    if (idx < 0) return;
    if (atEnd(idx, bars.length - 1)) {
      toast("Nothing to replay — that's the latest bar");
      setArming(false);
      return;
    }
    startReplay(idx);
  };

  const onStep = () => {
    setPlaying(false); // stepping implies paused, and stops the play timer double-advancing
    const last = candlesRef.current.length - 1;
    if (atEnd(replayIndexRef.current, last)) return;
    replayIndexRef.current = stepForward(replayIndexRef.current, last);
    renderReplay();
  };

  // Playback: advance the cursor one bar per tick, stopping at the newest loaded bar.
  useEffect(() => {
    if (!replayActive || !playing) return;
    if (atEnd(replayIndexRef.current, candlesRef.current.length - 1)) {
      setPlaying(false);
      return;
    }
    const id = window.setInterval(() => {
      const last = candlesRef.current.length - 1;
      const next = stepForward(replayIndexRef.current, last);
      replayIndexRef.current = next;
      renderReplay();
      // The replay series holds only revealed bars, so its real-time edge IS the cursor:
      // scroll to it each Play tick so the building bar stays in view. (Step leaves the view
      // where the user put it.)
      chartRef.current?.timeScale().scrollToRealTime();
      if (atEnd(next, last)) setPlaying(false);
    }, speedToMs(speed));
    return () => window.clearInterval(id);
  }, [replayActive, playing, speed, renderReplay]);

  // Esc cancels arming (fullscreen's own Esc is unaffected — this only clears the arm flag).
  useEffect(() => {
    if (!arming) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArming(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [arming]);

  const fetchData = useCallback(async (tf: Interval) => {
    try {
      const res = await client.query({
        query: CANDLES_QUERY,
        variables: { symbol: SYMBOL, interval: tf, limit: CANDLE_LIMIT },
        fetchPolicy: "no-cache",
      });
      if (tf !== intervalRef.current) return; // stale response from a previous interval
      const latest: CandleData[] = res.data.candles ?? [];
      // merge, don't replace: keeps candles already loaded by scrolling back
      const candles = mergeLatest(candlesRef.current, latest) as CandleData[];
      candlesRef.current = candles;
      // Replay may have started while this poll was in flight: keep candlesRef current (Exit
      // restores it) but don't overwrite the revealed replay slice. mergeLatest only touches
      // the forming tail, so replayIndexRef stays valid.
      if (replayActiveRef.current) return;
      candleSeriesRef.current?.setData(candles);
      drawStructure();
      if (firstLoadRef.current && candles.length > 0) {
        chartRef.current?.timeScale().fitContent();
        firstLoadRef.current = false;
      }
    } catch (err: any) {
      toast.error(err.message);
      console.error(err);
    }
  }, [drawStructure]);

  // Scroll-back: fetch the page before the oldest loaded candle and prepend it, shifting the
  // visible range by the number of bars added so the view does not jump.
  const loadOlder = useCallback(async () => {
    const tf = intervalRef.current;
    const loaded = candlesRef.current;
    if (replayActiveRef.current) return; // don't re-reveal the full series while replaying
    if (loadingOlderRef.current || historyDoneRef.current || !loaded.length) return;
    if (loaded.length >= MAX_BARS) {
      historyDoneRef.current = true;
      return;
    }
    loadingOlderRef.current = true;
    try {
      const res = await client.query({
        query: CANDLES_QUERY,
        variables: { symbol: SYMBOL, interval: tf, limit: CANDLE_LIMIT, before: loaded[0].time },
        fetchPolicy: "no-cache",
      });
      if (tf !== intervalRef.current) return;
      // Replay started while this scroll-back was in flight: don't prepend history over the
      // reveal, and prepending would shift replayIndexRef off its bar. Discard the page; the
      // range subscription refetches it after Exit (loadingOlderRef resets in finally).
      if (replayActiveRef.current) return;
      const { candles, added } = prependOlder(candlesRef.current, res.data.candles ?? []);
      if (added === 0) {
        historyDoneRef.current = true; // start of the available history
        return;
      }
      const ts = chartRef.current?.timeScale();
      const range = ts?.getVisibleLogicalRange();
      candleSeriesRef.current?.setData(candles as CandleData[]);
      candlesRef.current = candles as CandleData[];
      if (ts && range) ts.setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
      drawStructure();
    } catch (err: any) {
      toast.error(err.message);
      console.error(err);
    } finally {
      loadingOlderRef.current = false;
    }
  }, [drawStructure]);
  const loadOlderRef = useRef(loadOlder);
  loadOlderRef.current = loadOlder;

  // One-time chart creation — dark defaults; theme effect applies correct colours immediately after
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const pal = palRef.current;
    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      layout: {
        background: { color: pal.bg },
        textColor: pal.text,
        attributionLogo: false, // hide the TradingView logo at the chart's bottom-left
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { visible: false },
      },
      rightPriceScale: { borderColor: pal.scaleBorder },
      timeScale: { borderColor: pal.scaleBorder, timeVisible: true, secondsVisible: true },
    });
    chart.applyOptions({
      rightPriceScale: { scaleMargins: { top: 0.1, bottom: 0.1 } },
      crosshair: { horzLine: { visible: false, labelVisible: false } },
    });
    chartRef.current = chart;

    candleSeriesRef.current = chart.addSeries(CandlestickSeries, {
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
      upColor: pal.up,
      downColor: pal.down,
      borderVisible: true,
      borderUpColor: pal.down,
      borderDownColor: pal.down,
      wickUpColor: pal.down,
      wickDownColor: pal.down,
    });

    zigzagSeriesRef.current = chart.addSeries(LineSeries, {
      color: pal.zigzag,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    trendSeriesRef.current = chart.addSeries(LineSeries, {
      color: pal.trend,
      lineWidth: 3,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    markersRef.current = createSeriesMarkers(candleSeriesRef.current, []);

    replayCursorRef.current = new ReplayCursor();
    candleSeriesRef.current.attachPrimitive(replayCursorRef.current);

    // Legend overlay — uses CSS custom properties so it tracks theme changes automatically
    const legend = document.createElement("div");
    legend.style.position = "absolute";
    legend.style.left = "12px";
    legend.style.top = "12px";
    legend.style.zIndex = "1";
    legend.style.fontSize = "12px";
    legend.style.fontWeight = "500";
    legend.style.lineHeight = "20px";
    legend.style.color = pal.text;
    legend.style.backgroundColor = pal.legendBg;
    legend.style.padding = "8px 10px";
    legend.style.borderRadius = "6px";
    legend.style.border = `1px solid ${pal.legendBorder}`;
    legend.style.pointerEvents = "none";
    chartContainerRef.current.appendChild(legend);
    legendRef.current = legend;

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range && range.from < LOAD_MORE_AT) loadOlderRef.current();
    });

    // Bar-replay arming: a click while armed picks the start bar.
    chart.subscribeClick((param) => {
      if (param.time == null) return;
      onBarClickRef.current(Number(param.time));
    });

    chart.subscribeCrosshairMove((param) => {
      const candleData = param.seriesData.get(candleSeriesRef.current!);
      if (!candleData) {
        legend.innerHTML = "";
        return;
      }
      const { open, high, low, close } = candleData as CandleData;
      const isGreen = close >= open;
      const color = isGreen ? palRef.current.up : palRef.current.down;
      legend.innerHTML = `
        <div style="font-weight:600;">${SYMBOL}</div>
        <div>
          O: <span style="color:${color};">${open.toFixed(2)}</span>
          H: <span style="color:${color};">${high.toFixed(2)}</span>
          L: <span style="color:${color};">${low.toFixed(2)}</span>
          C: <span style="color:${color};">${close.toFixed(2)}</span>
        </div>
      `;
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        chart.applyOptions({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    resizeObserver.observe(chartContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      zigzagSeriesRef.current = null;
      trendSeriesRef.current = null;
      markersRef.current = null;
      replayCursorRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Recolour the canvas when the app theme changes (the chart is created once, light first)
  useEffect(() => {
    const pal = palRef.current;
    chartRef.current?.applyOptions({
      layout: { background: { color: pal.bg }, textColor: pal.text },
      rightPriceScale: { borderColor: pal.scaleBorder },
      timeScale: { borderColor: pal.scaleBorder },
    });
    candleSeriesRef.current?.applyOptions({
      upColor: pal.up,
      downColor: pal.down,
      borderUpColor: pal.down,
      borderDownColor: pal.down,
      wickUpColor: pal.down,
      wickDownColor: pal.down,
    });
    const legend = legendRef.current;
    if (legend) {
      legend.style.color = pal.text;
      legend.style.backgroundColor = pal.legendBg;
      legend.style.border = `1px solid ${pal.legendBorder}`;
    }
    drawStructure();
  }, [resolvedTheme, drawStructure]);

  // Redraw the structure overlay when a toggle changes
  useEffect(() => {
    drawStructure();
  }, [zigzagOpt, trendOpt, drawStructure]);

  // Refetch + polling whenever interval changes
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    // Changing interval tears down any active replay and restores live.
    replayActiveRef.current = false;
    replayIndexRef.current = 0;
    armingRef.current = false;
    setReplayActive(false);
    setPlaying(false);
    setArming(false);
    replayCursorRef.current?.setCursor(null);
    firstLoadRef.current = true;
    intervalRef.current = interval;
    historyDoneRef.current = false;
    candleSeriesRef.current.setData([]);
    candlesRef.current = [];
    drawStructure();
    fetchData(interval);
    // Live polling pauses while replaying; it resumes on the next tick after Exit.
    const id = window.setInterval(() => {
      if (!replayActiveRef.current) fetchData(interval);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [interval, fetchData, drawStructure]);

  // Full screen: the whole panel (toolbar + chart) so the controls stay usable; Esc exits.
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  useEffect(() => {
    setCanFullscreen(typeof document !== "undefined" && !!document.fullscreenEnabled);
    const onChange = () => setIsFullscreen(document.fullscreenElement === panelRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      panelRef.current?.requestFullscreen().catch((err) => toast.error(err.message));
    }
  };

  const onSelectZigzag = (v: ZigzagOption) => {
    setZigzagOpt(v);
    if (typeof window !== "undefined") window.localStorage.setItem(ZIGZAG_KEY, v);
  };
  const onSelectTrend = (v: TrendOption) => {
    setTrendOpt(v);
    if (typeof window !== "undefined") window.localStorage.setItem(TREND_KEY, v);
  };

  const onSelectInterval = (tf: Interval) => {
    setIntervalState(tf);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, tf);
    }
  };

  return (
    <div
      ref={panelRef}
      className={isFullscreen ? "w-full h-screen flex flex-col p-4 bg-[var(--tv-bg)]" : "w-full"}
    >
      {/* Toolbar — Task 5.1 style mapping applied */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-2">
        <ToolbarGroup label="Interval" options={INTERVALS} value={interval} onSelect={onSelectInterval} />
        <ToolbarGroup label="Zigzag" options={ZIGZAG_OPTIONS} value={zigzagOpt} onSelect={onSelectZigzag} />
        <ToolbarGroup
          label="Trend"
          options={TREND_OPTIONS}
          value={trendOpt}
          onSelect={onSelectTrend}
          disabled={zigzagOpt === "Off"}
          title={zigzagOpt === "Off" ? "Turn the zigzag on to draw the HH–LL trend line" : undefined}
        />
        {canFullscreen && (
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-pressed={isFullscreen}
            title={isFullscreen ? "Exit full screen (Esc)" : "Full screen"}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1 text-sm transition-colors bg-[var(--tv-surface)] hover:bg-[var(--tv-surface-2)]"
            style={{
              color: "var(--tv-text-2)",
              borderRadius: "6px",
              border: "1px solid var(--tv-border)",
            }}
          >
            {isFullscreen ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
            {isFullscreen ? "Exit full screen" : "Full screen"}
          </button>
        )}
      </div>
      <div className={isFullscreen ? "relative w-full flex-1 min-h-0" : "relative w-full h-[80vh]"}>
        <div ref={chartContainerRef} className="w-full h-full" />
        {/* Replay controls float at the bottom-centre of the chart, for easy reach (TradingView-style) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center z-[2]">
          <div
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-3 py-1.5"
            style={{
              backgroundColor: "var(--tv-surface)",
              border: "1px solid var(--tv-border)",
              borderRadius: "8px",
              boxShadow: "0 2px 10px rgba(0,0,0,0.22)",
            }}
          >
            {!replayActive ? (
              <button
                type="button"
                onClick={() => setArming((a) => !a)}
                aria-pressed={arming}
                title={arming ? "Click a bar to start (Esc to cancel)" : "Replay from a historical bar"}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-sm transition-colors"
                style={
                  arming
                    ? { color: "#fff", borderRadius: "6px", backgroundColor: REPLAY_LINE }
                    : {
                        color: "var(--tv-text-2)",
                        borderRadius: "6px",
                        border: "1px solid var(--tv-border)",
                        backgroundColor: "var(--tv-surface-2)",
                      }
                }
              >
                <Play size={14} aria-hidden />
                {arming ? "Click a bar…" : "Replay"}
              </button>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <ReplayButton onClick={exitReplay} title="Exit replay (back to live)">
                    <X size={14} aria-hidden /> Exit
                  </ReplayButton>
                  <ReplayButton
                    onClick={() => setPlaying((p) => !p)}
                    disabled={atLiveEdge}
                    title={atLiveEdge ? "At the live edge" : playing ? "Pause" : "Play"}
                  >
                    {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
                    {playing ? "Pause" : "Play"}
                  </ReplayButton>
                  <ReplayButton onClick={onStep} disabled={atLiveEdge} title="Step forward one bar">
                    <SkipForward size={14} aria-hidden /> Step
                  </ReplayButton>
                </div>
                <ToolbarGroup
                  label="Speed"
                  options={SPEEDS.map((s) => `${s}×`)}
                  value={`${speed}×`}
                  onSelect={(lbl) => setSpeed(Number(lbl.replace("×", "")) as Speed)}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

function ReplayButton({
  onClick,
  title,
  disabled = false,
  children,
}: {
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 px-3 py-1 text-sm transition-colors bg-[var(--tv-surface)] hover:bg-[var(--tv-surface-2)] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[var(--tv-surface)]"
      style={{ color: "var(--tv-text-2)", borderRadius: "6px", border: "1px solid var(--tv-border)" }}
    >
      {children}
    </button>
  );
}

function ToolbarGroup<T extends string>({
  label,
  options,
  value,
  onSelect,
  disabled = false,
  title,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onSelect: (v: T) => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <div
      className="flex items-center gap-2"
      role="radiogroup"
      aria-label={label}
      title={title}
      style={disabled ? { opacity: 0.5 } : undefined}
    >
      <span
        className="mr-2"
        style={{
          fontSize: 11,
          fontWeight: 500,
          textTransform: "uppercase",
          letterSpacing: "0.4px",
          color: "var(--tv-text-3)",
        }}
      >
        {label}:
      </span>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onSelect(opt)}
            className={
              active
                ? "px-3 py-1 text-sm transition-colors bg-[var(--tv-accent)] hover:bg-[var(--tv-accent-hover)]"
                : "px-3 py-1 text-sm transition-colors bg-[var(--tv-surface)] hover:bg-[var(--tv-surface-2)]"
            }
            style={
              active
                ? { color: "#fff", borderRadius: "6px" }
                : {
                    color: "var(--tv-text-2)",
                    borderRadius: "6px",
                    border: "1px solid var(--tv-border)",
                  }
            }
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

export default CandleChart;
