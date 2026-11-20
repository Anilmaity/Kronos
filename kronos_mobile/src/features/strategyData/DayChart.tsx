// 1-minute candles for one UTC day with an arrow at every entry and a circle at every exit.
// Port of kronos_frontend/app/(main)/strategy-data/_components/DayChart.tsx (same query, style and markers).
import React, { useMemo } from "react";
import { useQuery } from "@apollo/client";
import { ChartView, type ChartSeries } from "@/components/chart/ChartView";
import { Col, T } from "@/components/ui";
import { DAY_CANDLES } from "@/graphql/strategyData";
import { useTheme } from "@/lib/theme";
import { chartPalette } from "@/features/chart/model";
import { dayMarkers, dayStartOf, type Trade } from "./trades";

type Bar = { time: number; open: number; high: number; low: number; close: number };

// The operator's candle style (green up, black down with black borders and wicks) on the app's own
// background (operator request 2026-11-20); on the dark theme "black" becomes light grey, as on the Chart tab.
export function DayChart({ day, trades }: { day: string; trades: Trade[] }) {
  const { c, scheme } = useTheme();
  const { chartOptions, seriesOptions } = useMemo(() => {
    const pal = chartPalette(scheme, c);
    return {
      chartOptions: {
        layout: { background: { type: "solid", color: c.surface }, textColor: pal.text, attributionLogo: false },
        grid: { vertLines: { visible: false }, horzLines: { visible: false } },
        rightPriceScale: { borderColor: pal.scaleBorder },
        timeScale: { borderColor: pal.scaleBorder, timeVisible: true },
      },
      seriesOptions: {
        priceFormat: { type: "price", precision: 2, minMove: 0.01 },
        upColor: pal.up,
        downColor: pal.down,
        borderUpColor: pal.down,
        borderDownColor: pal.down,
        wickUpColor: pal.down,
        wickDownColor: pal.down,
      },
    };
  }, [scheme, c]);
  const dayStart = dayStartOf(day);
  // useQuery answers only for the current day's variables, so a previous day's candles never show here.
  const { data, loading, error } = useQuery<{ candles: Bar[] | null }>(DAY_CANDLES, {
    variables: { before: dayStart + 86400 },
    fetchPolicy: "no-cache",
  });

  const bars = useMemo(
    () => (data?.candles ?? []).filter((c) => c.time >= dayStart).map(({ time, open, high, low, close }) => ({ time, open, high, low, close })),
    [data, dayStart],
  );
  const state = loading ? "loading" : error ? "failed" : bars.length ? "ok" : "empty";

  const series = useMemo<ChartSeries[]>(
    () => [{ id: "candles", type: "Candlestick", data: bars, options: seriesOptions, markers: bars.length ? dayMarkers(trades, dayStart) : [] }],
    [bars, trades, dayStart, seriesOptions],
  );

  return (
    <Col>
      {state !== "ok" && (
        <T v="caption" tone="muted">
          {state === "loading" ? "Loading candles..." : state === "empty" ? "No candles for this day." : "Failed to load candles."}
        </T>
      )}
      <ChartView series={series} height={320} chartOptions={chartOptions} />
    </Col>
  );
}
