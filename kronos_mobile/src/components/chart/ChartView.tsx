// TradingView lightweight-charts (same library + version as the web) inside a WebView, script bundled
// in the app (no CDN). Pass series exactly as you'd build them for lightweight-charts v5 on the web:
// `type` names the series definition (CandlestickSeries -> "Candlestick"), `data`/`options` go to
// addSeries/setData, `markers` to createSeriesMarkers, `priceLines` to series.createPriceLine.
// Times are UTC seconds, as on the web. The FIRST series is the primary one (scroll-back, crosshair).
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useTheme } from "@/lib/theme";
import { LWC_SCRIPT } from "./lwcScript";

export type ChartSeriesType = "Candlestick" | "Line" | "Area" | "Histogram" | "Baseline" | "Bar";
export type ChartSeries = {
  /** Stable id so updates reuse the series (defaults to its index). */
  id?: string;
  type: ChartSeriesType;
  data: readonly Record<string, unknown>[];
  options?: Record<string, unknown>;
  markers?: readonly Record<string, unknown>[];
  priceLines?: readonly Record<string, unknown>[];
};

/** The primary series' data item under the crosshair (e.g. {time, open, high, low, close}), or null. */
export type CrosshairBar = Record<string, unknown> | null;

/** Imperative handle (pass `ref`). */
export type ChartHandle = { scrollToLatest: () => void };

type Props = {
  series: ChartSeries[];
  height?: number;
  /** Deep-merged over the theme defaults (layout, grid, scales, time scale). */
  chartOptions?: Record<string, unknown>;
  /**
   * "fit" (default): fitContent after every update, for static charts.
   * "auto": a live chart: open on the latest bars at the zoom set by timeScale.barSpacing/rightOffset
   *   (resetTimeScale; again whenever `resetKey` changes), then leave the user's view alone across polls; when bars are prepended (scroll-back), shift the view
   *   by the number added so it doesn't jump. New bars are followed by lightweight-charts itself.
   * "keep": restore the exact previous visible time range after every update.
   */
  range?: "fit" | "auto" | "keep";
  /** With range="auto": change it (e.g. the timeframe) to fit the next data again. */
  resetKey?: string | number;
  /** Fired (throttled) when the view comes within `leftEdgeBars` of the oldest loaded bar. */
  onReachLeftEdge?: () => void;
  /** Bars from the left edge that trigger onReachLeftEdge (the web's LOAD_MORE_AT = 30). */
  leftEdgeBars?: number;
  /** The primary series' bar under the finger while scrubbing; null when the crosshair leaves. */
  onCrosshair?: (bar: CrosshairBar) => void;
  /** Called with false when the user scrolls away from the latest bar, true when back at it. */
  onLatestChange?: (atLatest: boolean) => void;
  style?: StyleProp<ViewStyle>;
  ref?: React.Ref<ChartHandle>;
};

const BOOT = `
(function(){
  var L = window.LightweightCharts, chart = null, items = {}, primary = null, lastEdge = 0, edgeBars = 30;
  var fitted = false, resetKey = null, crossOn = false, lastCross, lastAt = true;
  function post(m){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  function lt(a, b){ return typeof a === 'number' && typeof b === 'number' ? a < b : String(a) < String(b); }
  window.onerror = function(msg){ post({type:'error', message:String(msg)}); };
  window.__render = function(p){
    try {
      edgeBars = p.leftEdgeBars; crossOn = p.crosshair;
      if (p.resetKey !== resetKey) { resetKey = p.resetKey; fitted = false; }
      if (!chart) {
        chart = L.createChart(document.getElementById('c'), p.chartOptions);
        chart.timeScale().subscribeVisibleLogicalRangeChange(function(r){
          if (r && r.from < edgeBars && Date.now() - lastEdge > 1500) { lastEdge = Date.now(); post({type:'leftEdge'}); }
          var at = chart.timeScale().scrollPosition() > -2;
          if (at !== lastAt) { lastAt = at; post({type:'latest', at: at}); }
        });
        chart.subscribeCrosshairMove(function(param){
          if (!crossOn) return;
          var it = primary && items[primary];
          var d = param && param.time !== undefined && it ? param.seriesData.get(it.series) : null;
          var key = d ? JSON.stringify(d.time) : null;
          if (key === lastCross) return;
          lastCross = key;
          post({type:'crosshair', bar: d || null});
        });
        window.addEventListener('resize', function(){ chart.applyOptions({ width: window.innerWidth, height: window.innerHeight }); });
      } else chart.applyOptions(p.chartOptions);
      var ts = chart.timeScale();
      var prevLogical = ts.getVisibleLogicalRange();
      var prevTime = p.range === 'keep' ? ts.getVisibleRange() : null;
      var pIt = primary && items[primary];
      var oldFirst = pIt && pIt.first;
      var seen = {};
      primary = null;
      p.series.forEach(function(s, i){
        var id = s.id || String(i); seen[id] = true;
        if (primary === null) primary = id;
        var it = items[id];
        if (it && it.type !== s.type) { chart.removeSeries(it.series); it = null; }
        if (!it) {
          it = { type: s.type, series: chart.addSeries(L[s.type + 'Series'], s.options || {}), lines: [], markers: null };
          items[id] = it;
        } else if (s.options) it.series.applyOptions(s.options);
        var data = s.data || [];
        it.series.setData(data);
        it.first = data.length ? data[0].time : undefined;
        it.lines.forEach(function(l){ it.series.removePriceLine(l); });
        it.lines = (s.priceLines || []).map(function(pl){ return it.series.createPriceLine(pl); });
        var mk = (s.markers || []).slice().sort(function(a,b){ return lt(a.time, b.time) ? -1 : lt(b.time, a.time) ? 1 : 0; });
        if (it.markers) it.markers.setMarkers(mk); else if (mk.length) it.markers = L.createSeriesMarkers(it.series, mk);
      });
      Object.keys(items).forEach(function(id){ if (!seen[id]) { chart.removeSeries(items[id].series); delete items[id]; } });
      var prim = primary && items[primary];
      var hasData = !!(prim && prim.first !== undefined);
      if (p.range === 'fit') ts.fitContent();
      else if (p.range === 'auto' && !fitted) {
        ts.resetTimeScale();
        if (hasData) fitted = true;
      } else if (p.range === 'keep') {
        if (prevTime) { try { ts.setVisibleRange(prevTime); } catch (e) {} }
      } else if (p.range === 'auto' && hasData && oldFirst !== undefined && lt(prim.first, oldFirst) && prevLogical) {
        var added = 0;
        (p.series[0].data || []).forEach(function(d){ if (lt(d.time, oldFirst)) added++; });
        ts.setVisibleLogicalRange({ from: prevLogical.from + added, to: prevLogical.to + added });
      }
    } catch (e) { post({type:'error', message:String(e && e.message || e)}); }
  };
  window.__toLatest = function(){ if (chart) chart.timeScale().scrollToRealTime(); };
  post({type:'ready'});
})();`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** Deep merge for chart options (plain objects only; arrays and values replace). */
export function mergeOptions(base: Obj, over: Obj | undefined): Obj {
  if (!over) return base;
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObj(v) && isObj(out[k]) ? mergeOptions(out[k] as Obj, v) : v;
  return out;
}

export function ChartView({
  series,
  height = 260,
  chartOptions,
  range = "fit",
  resetKey,
  onReachLeftEdge,
  leftEdgeBars = 30,
  onCrosshair,
  onLatestChange,
  style,
  ref: handleRef,
}: Props) {
  const { c } = useTheme();
  // WebView<object>: the default generic (undefined) collapses its props to never under TypeScript 6.
  const ref = useRef<WebView<object>>(null);
  const ready = useRef(false);
  const handlers = useRef({ onReachLeftEdge, onCrosshair, onLatestChange });
  useEffect(() => {
    handlers.current = { onReachLeftEdge, onCrosshair, onLatestChange };
  });
  useImperativeHandle(handleRef, () => ({ scrollToLatest: () => ref.current?.injectJavaScript("window.__toLatest();true;") }), []);

  const wantsCrosshair = !!onCrosshair;

  const html = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">` +
      `<style>html,body,#c{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent}</style></head>` +
      `<body><div id="c"></div><script>${LWC_SCRIPT}</script><script>${BOOT}</script></body></html>`,
    [],
  );

  const payload = useMemo(
    () => ({
      range,
      resetKey: resetKey ?? null,
      leftEdgeBars,
      crosshair: wantsCrosshair,
      series,
      chartOptions: mergeOptions(
        {
          autoSize: true,
          layout: { background: { type: "solid", color: c.surface }, textColor: c.text2, attributionLogo: false },
          grid: { vertLines: { color: c.border }, horzLines: { color: c.border } },
          rightPriceScale: { borderColor: c.borderStrong },
          timeScale: { borderColor: c.borderStrong, timeVisible: true, secondsVisible: false },
          // Vertical drags scroll the screen, not the chart.
          handleScroll: { vertTouchDrag: false },
        },
        chartOptions,
      ),
    }),
    [series, chartOptions, range, resetKey, leftEdgeBars, wantsCrosshair, c],
  );

  const push = useCallback(() => {
    if (ready.current) ref.current?.injectJavaScript(`window.__render(${JSON.stringify(payload)});true;`);
  }, [payload]);

  useEffect(push, [push]);

  const onMessage = (e: WebViewMessageEvent) => {
    let m: any;
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === "ready") {
      ready.current = true;
      push();
    } else if (m.type === "leftEdge") handlers.current.onReachLeftEdge?.();
    else if (m.type === "crosshair") handlers.current.onCrosshair?.(m.bar ?? null);
    else if (m.type === "latest") handlers.current.onLatestChange?.(!!m.at);
    else if (m.type === "error") console.warn("[ChartView]", m.message);
  };

  return (
    <View style={[{ height, borderRadius: 8, overflow: "hidden", backgroundColor: c.surface }, style]}>
      <WebView<object>
        ref={ref}
        source={{ html }}
        originWhitelist={["*"]}
        onMessage={onMessage}
        javaScriptEnabled
        scrollEnabled={false}
        nestedScrollEnabled
        overScrollMode="never"
        style={{ backgroundColor: "transparent" }}
        setBuiltInZoomControls={false}
      />
    </View>
  );
}
