// Account analytics: port of kronos_frontend/app/(main)/accounts/[id]/page.tsx. Range presets, the twelve
// KPI tiles and the equity curve (the web's EquityChart, here ChartView), for one UserBroker.
import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@apollo/client";
import { ChartView } from "@/components/chart/ChartView";
import {
  Badge,
  Button,
  Card,
  Chip,
  DateField,
  EmptyState,
  ErrorState,
  LoadingCards,
  Row,
  Screen,
  SectionHeader,
  Stat,
  T,
  type Tone,
} from "@/components/ui";
import { space, useTheme } from "@/lib/theme";
import { GET_ACCOUNT_ANALYTICS, type AccountAnalytics } from "@/graphql/accounts";
import {
  analyticsError,
  fmtNum,
  fmtPct,
  fmtUsd,
  localDateKey,
  pnlTone,
  PRESETS,
  presetRange,
  toSeries,
  type Preset,
} from "@/features/accounts/format";

// "YYYY-MM-DD" -> local Date for the date dialog (the web's <input type="date"> value).
const fromKey = (k: string): Date => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export default function AccountAnalyticsScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ id: string }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? "";

  const [preset, setPreset] = useState<Preset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const { fromDate, toDate } = presetRange(preset, customFrom, customTo);

  // useQuery only ever returns the answer for the current variables, which is what the web's request
  // stamping (requestIdRef / forId / forFromDate) guarantees: a late answer for an old range is dropped.
  const q = useQuery<{ accountAnalytics: AccountAnalytics | null }>(GET_ACCOUNT_ANALYTICS, {
    variables: { userBrokerId: id, fromDate: fromDate ?? null, toDate: toDate ?? null },
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
    skip: !id,
  });
  // Errors surface through q.error.
  const refetch = () => q.refetch().catch(() => {});

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const loading = q.loading;
  const errorMsg = q.error ? analyticsError(q.error) : null;
  const data = errorMsg ? null : (q.data?.accountAnalytics ?? null);
  const showLoading = loading && data === null && !errorMsg;
  const isEmpty = data !== null && data.kpis.trades === 0 && data.equityCurve.length === 0;

  const series = useMemo(
    () =>
      data
        ? [
            {
              id: "equity",
              type: "Line" as const,
              data: toSeries(data.equityCurve.map((p) => [p.t, p.equityUsd] as [string, number])),
              options: { color: c.up, lineWidth: 2, priceFormat: { type: "price", precision: 1, minMove: 0.1 } },
            },
          ]
        : [],
    [data, c.up],
  );
  // The web EquityChart's theme: soft text, faint grid, transparent (card) background.
  const chartOptions = useMemo(
    () => ({
      layout: { background: { type: "solid", color: c.surface }, textColor: c.text3, attributionLogo: false },
      grid: { vertLines: { color: c.surface2 }, horzLines: { color: c.surface2 } },
      timeScale: { borderColor: c.surface2, timeVisible: true },
      rightPriceScale: { borderColor: c.surface2 },
    }),
    [c],
  );

  const k = data?.kpis;
  const tiles: { label: string; value: string; tone?: Tone }[] = k
    ? [
        { label: "Trades", value: String(k.trades) },
        { label: "Win Rate", value: fmtPct(k.winRate) },
        { label: "Profit Factor", value: k.profitFactor === null ? "—" : fmtNum(k.profitFactor) },
        { label: "Expectancy", value: fmtUsd(k.expectancyUsd), tone: pnlTone(k.expectancyUsd) },
        { label: "Avg Win", value: fmtUsd(k.avgWinUsd), tone: "up" },
        { label: "Avg Loss", value: fmtUsd(k.avgLossUsd), tone: "down" },
        { label: "Best Day", value: fmtUsd(k.bestDayUsd), tone: "up" },
        { label: "Worst Day", value: fmtUsd(k.worstDayUsd), tone: "down" },
        { label: "Max Drawdown", value: fmtUsd(k.maxDrawdownUsd), tone: "down" },
        { label: "Avg Trades/Day", value: fmtNum(k.avgTradesPerDay) },
      ]
    : [];

  return (
    <>
      <Stack.Screen options={{ title: data ? data.label || "(no label)" : "Account analytics" }} />
      <Screen refreshing={refreshing} onRefresh={onRefresh}>
        {data ? (
          <View style={{ gap: 2 }}>
            <Row>
              <T v="title" style={{ flexShrink: 1 }} numberOfLines={1}>
                {data.label || "(no label)"}
              </T>
              <Badge label={data.isActive ? "active" : "archived"} tone={data.isActive ? "up" : "down"} />
            </Row>
            <T v="caption" tone="muted" selectable>
              {data.metaAccountId}
            </T>
          </View>
        ) : null}

        <Row wrap gap={space.sm}>
          {PRESETS.map((p) => (
            <Chip key={p.key} label={p.label} selected={preset === p.key} onPress={() => setPreset(p.key)} />
          ))}
        </Row>
        {preset === "custom" ? (
          <Row wrap gap={space.sm}>
            <DateField
              label={customFrom || "From"}
              value={customFrom ? fromKey(customFrom) : new Date()}
              onChange={(d) => setCustomFrom(localDateKey(d))}
            />
            <T tone="muted">→</T>
            <DateField label={customTo || "To"} value={customTo ? fromKey(customTo) : new Date()} onChange={(d) => setCustomTo(localDateKey(d))} />
            {customFrom || customTo ? (
              <Button
                small
                variant="ghost"
                title="Clear"
                onPress={() => {
                  setCustomFrom("");
                  setCustomTo("");
                }}
              />
            ) : null}
          </Row>
        ) : null}

        {showLoading ? <LoadingCards count={2} /> : null}
        {errorMsg && !showLoading ? <ErrorState message={errorMsg} onRetry={refetch} /> : null}

        {data && !errorMsg && k ? (
          <View style={{ gap: space.lg, opacity: loading ? 0.6 : 1 }}>
            {isEmpty ? (
              <EmptyState icon="bar-chart-2" title="No trades in range." />
            ) : (
              <>
                <Card>
                  <T v="overline" tone="muted">
                    Net P&L
                  </T>
                  <T v="display" tone={pnlTone(k.netPnlUsd)} num>
                    {fmtUsd(k.netPnlUsd)}
                  </T>
                  <Row justify="space-between">
                    <T v="caption" tone="muted">
                      Current Balance
                    </T>
                    <T v="label" num>
                      {fmtUsd(k.currentBalanceUsd)}
                    </T>
                  </Row>
                </Card>
                <Card>
                  <Row wrap align="flex-start" gap={space.lg}>
                    {tiles.map((t) => (
                      <Stat key={t.label} label={t.label} value={t.value} tone={t.tone} style={{ flexBasis: "40%" }} />
                    ))}
                  </Row>
                </Card>
                <SectionHeader title="Equity" />
                <Card padded={false} style={{ overflow: "hidden" }}>
                  <ChartView series={series} chartOptions={chartOptions} height={260} />
                </Card>
              </>
            )}
          </View>
        ) : null}
      </Screen>
    </>
  );
}
