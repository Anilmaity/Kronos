// Chart tab: the web's /chart (kronos_frontend/app/(main)/chart/_components/main.tsx) as a phone chart with
// MetaTrader-style controls: a fixed quick timeframe row (M1 … D1) plus a full timeframe sheet, chart type
// (candles / bars / line), the operator's zigzag + HH-LL trend overlays, a crosshair data window, a
// jump-to-latest button and full screen. Same data as the web: candles polled every 10 s, scroll-back
// history via candles(before:). No pull-to-refresh: a downward drag on the chart must pan it.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Pressable, Text, View } from "react-native";
import { useNavigation } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ChartView, type ChartHandle, type CrosshairBar } from "@/components/chart/ChartView";
import { Chip, Col, EmptyState, ErrorState, Feather, IconButton, ListItem, Row, Screen, Segmented, Sheet, Skeleton, T } from "@/components/ui";
import { font, radius, space, useTheme } from "@/lib/theme";
import type { Candle } from "@/features/chart/candles";
import {
  barStats,
  barTime,
  CHART_TYPES,
  chartOptions,
  chartPalette,
  chartSeries,
  legend,
  PREFS,
  QUICK_INTERVALS,
  SYMBOL,
  TF_GROUPS,
  TF_LABEL,
  TREND_OPTIONS,
  ZIGZAG_OPTIONS,
  type ChartPalette,
  type ChartType,
  type Interval,
} from "@/features/chart/model";
import { useCandles, useStoredOption } from "@/features/chart/useCandles";

const zigzagOptions = ZIGZAG_OPTIONS.map((o) => ({ label: o, value: o }));
const trendOptions = TREND_OPTIONS.map((o) => ({ label: o, value: o }));
const quickOptions = QUICK_INTERVALS.map((tf) => ({ label: TF_LABEL[tf], value: tf }));
const TYPE_ICON: Record<ChartType, React.ComponentProps<typeof Feather>["name"]> = { Candles: "bar-chart-2", Bars: "bar-chart", Line: "trending-up" };

type SheetName = null | "tf" | "type" | "structure";

export default function ChartTab() {
  const { c, scheme } = useTheme();
  const pal = useMemo(() => chartPalette(scheme, c), [scheme, c]);
  const navigation = useNavigation();
  const [interval, setIntervalOpt, r1] = useStoredOption(PREFS.interval);
  const [zigzagOpt, setZigzagOpt, r2] = useStoredOption(PREFS.zigzag);
  const [trendOpt, setTrendOpt, r3] = useStoredOption(PREFS.trend);
  const [chartType, setChartType, r4] = useStoredOption(PREFS.chartType);
  const { candles, loaded, error, refresh, loadOlder } = useCandles(r1 && r2 && r3 && r4 ? interval : null);
  const series = useMemo(() => chartSeries(candles, zigzagOpt, trendOpt, chartType, pal), [candles, zigzagOpt, trendOpt, chartType, pal]);
  const options = useMemo(() => chartOptions(interval, pal), [interval, pal]);
  const [height, setHeight] = useState(0);
  const [hover, setHover] = useState<CrosshairBar>(null);
  const [atLatest, setAtLatest] = useState(true);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [full, setFull] = useState(false);
  const chartRef = useRef<ChartHandle>(null);

  // Full screen: hide the tab header and the tab bar; Android back leaves full screen first.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: !full,
      tabBarStyle: full ? { display: "none" } : { backgroundColor: c.surface, borderTopColor: c.border },
    });
  }, [navigation, full, c]);
  useEffect(() => {
    if (!full) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setFull(false);
      return true;
    });
    return () => sub.remove();
  }, [full]);

  const pickInterval = (tf: Interval) => {
    setHover(null);
    setAtLatest(true);
    setIntervalOpt(tf);
    setSheet(null);
  };

  const last = candles.length ? candles[candles.length - 1] : null;
  const shown = (hover as Candle | null) ?? last;

  let body: React.ReactNode;
  if (error && !candles.length) body = <ErrorState message={error} onRetry={refresh} />;
  else if (!loaded) body = <Skeleton height={height || 320} />;
  else if (!candles.length) body = <EmptyState icon="bar-chart-2" title="No candles" message={`OANDA returned no ${TF_LABEL[interval]} bars for ${SYMBOL}.`} />;
  else if (height > 0)
    body = (
      <>
        <ChartView
          ref={chartRef}
          series={series}
          height={height}
          chartOptions={options}
          range="auto"
          resetKey={interval}
          onReachLeftEdge={loadOlder}
          onCrosshair={setHover}
          onLatestChange={setAtLatest}
          style={{ borderRadius: 0, backgroundColor: pal.bg }}
        />
        {shown ? <DataWindow bar={shown} tf={interval} live={!hover} pal={pal} /> : null}
        {!atLatest ? (
          <Pressable
            onPress={() => chartRef.current?.scrollToLatest()}
            accessibilityRole="button"
            accessibilityLabel="Jump to the latest bar"
            style={{ position: "absolute", right: 64, bottom: 36, width: 44, height: 44, borderRadius: 22, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", elevation: 4 }}
          >
            <Feather name="chevrons-right" size={22} color={c.onAccent} />
          </Pressable>
        ) : null}
      </>
    );

  return (
    <Screen scroll={false} padded={false} style={{ flexGrow: 1, padding: full ? 0 : space.md, paddingBottom: full ? 0 : space.md, gap: space.sm }}>
      <StatusBar hidden={full} />
      {/* Toolbar: symbol + last price, timeframe, chart type, structure overlays, full screen. */}
      <Row gap={space.xs} style={{ paddingHorizontal: full ? space.sm : 0, paddingTop: full ? space.xs : 0 }}>
        <Col gap={0} style={{ flex: 1 }}>
          <T v="label" tone="muted">
            XAUUSD
          </T>
          {last ? (
            <T v="heading" num tone={last.close >= last.open ? "up" : "down"}>
              {last.close.toFixed(2)}
            </T>
          ) : (
            <Skeleton width={80} height={20} />
          )}
        </Col>
        <Pressable
          onPress={() => setSheet("tf")}
          accessibilityRole="button"
          accessibilityLabel={`Timeframe ${TF_LABEL[interval]}`}
          hitSlop={4}
          style={{ minHeight: 40, minWidth: 64, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}
        >
          <Text style={{ color: c.text1, fontWeight: "700", fontSize: font.md }}>{TF_LABEL[interval]}</Text>
          <Feather name="chevron-down" size={16} color={c.text2} />
        </Pressable>
        <IconButton icon={TYPE_ICON[chartType]} label={`Chart type: ${chartType}`} onPress={() => setSheet("type")} />
        <IconButton icon="layers" label="Market structure overlays" tone={zigzagOpt === "Off" ? "secondary" : "accent"} onPress={() => setSheet("structure")} />
        <IconButton icon={full ? "minimize-2" : "maximize-2"} label={full ? "Exit full screen" : "Full screen"} onPress={() => setFull((f) => !f)} />
      </Row>
      {!full ? <Segmented options={quickOptions} value={interval} onChange={pickInterval} /> : null}
      <View style={{ flex: 1, minHeight: 240 }} onLayout={(e) => setHeight(Math.floor(e.nativeEvent.layout.height))}>
        {body}
      </View>

      <Sheet visible={sheet === "tf"} onClose={() => setSheet(null)} title="Timeframe">
        {TF_GROUPS.map((g) => (
          <Col key={g.title} gap={space.sm}>
            <T v="overline" tone="muted">
              {g.title}
            </T>
            <Row wrap gap={space.sm}>
              {g.items.map((tf) => (
                <Chip key={tf} label={TF_LABEL[tf]} selected={tf === interval} onPress={() => pickInterval(tf)} />
              ))}
            </Row>
          </Col>
        ))}
        <T v="caption" tone="muted">
          Weekly and monthly bars are not served by the backend yet.
        </T>
      </Sheet>

      <Sheet visible={sheet === "type"} onClose={() => setSheet(null)} title="Chart type">
        <View style={{ marginHorizontal: -space.lg }}>
          {CHART_TYPES.map((t) => (
            <ListItem
              key={t}
              icon={TYPE_ICON[t]}
              title={t}
              chevron={false}
              right={t === chartType ? <Feather name="check" size={18} color={c.accent} /> : null}
              onPress={() => {
                setChartType(t);
                setSheet(null);
              }}
            />
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === "structure"} onClose={() => setSheet(null)} title="Market structure">
        <Col gap={space.xs}>
          <T v="overline" tone="muted">
            Zigzag (reversal %)
          </T>
          <Segmented options={zigzagOptions} value={zigzagOpt} onChange={setZigzagOpt} />
        </Col>
        <Col gap={space.xs}>
          <T v="overline" tone="muted">
            HH-LL trend line
          </T>
          {/* The web disables Trend while the zigzag is off: the HH-LL line is drawn from its pivots. */}
          <Segmented options={trendOptions} value={trendOpt} onChange={setTrendOpt} disabled={zigzagOpt === "Off"} />
        </Col>
        <T v="caption" tone="muted">
          Swing labels (H/L, HH, HL, LH, LL) are drawn on the zigzag pivots.
        </T>
      </Sheet>
    </Screen>
  );
}

/**
 * The data window (the web's OHLC legend, extended MT5-style): bar time, O/H/L/C, change and range, on the
 * fixed chart background. Shows the bar under the crosshair while scrubbing, otherwise the latest bar.
 */
function DataWindow({ bar, tf, live, pal }: { bar: Candle; tf: Interval; live: boolean; pal: ChartPalette }) {
  const { c } = useTheme();
  const l = legend(bar, pal);
  const st = barStats(bar);
  const v = (s: string) => <Text style={{ color: l.color }}>{s}</Text>;
  const txt = { color: c.text1, fontSize: 12, lineHeight: 18, fontVariant: ["tabular-nums" as const] };
  return (
    <View
      style={{
        position: "absolute",
        left: 8,
        top: 8,
        pointerEvents: "none",
        backgroundColor: `${c.surface}E6`, // the theme surface at 90% opacity
        paddingVertical: 6,
        paddingHorizontal: 8,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: c.border,
      }}
    >
      <Text style={{ ...txt, fontWeight: "700" }}>
        {barTime(bar.time, tf)}
        {live ? "  · live" : ""}
      </Text>
      <Text style={{ ...txt, fontWeight: "500" }}>
        O {v(l.o)} H {v(l.h)} L {v(l.l)} C {v(l.c)}
      </Text>
      <Text style={{ ...txt, fontWeight: "500" }}>
        Chg <Text style={{ color: st.up ? pal.up : pal.down }}>{st.change}</Text> Range {st.range}
      </Text>
    </View>
  );
}
