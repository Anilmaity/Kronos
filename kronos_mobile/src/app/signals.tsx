// Signals: month calendar of fired / placed / rejected strategy signals, status filter, day drill-down.
// Port of kronos_frontend/app/(main)/signals/_components/main.tsx (+ SignalMonthGrid.tsx). The web's
// month stamp / race guard is Apollo's: useQuery only returns data for the current month's variables.
import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@apollo/client";
import { errorMessage } from "@/lib/toast";
import { space, useTheme } from "@/lib/theme";
import { Card, Chip, Col, EmptyState, ErrorState, LoadingCards, Row, Screen, Segmented, T, type Tone } from "@/components/ui";
import { ALL_STRATEGY_SIGNAL } from "@/graphql/signals";
import { MonthCalendar, MonthNav, type CellData, type CellLine } from "@/features/calendar/MonthCalendar";
import { monthLabel, stepMonth, toIndex } from "@/features/calendar/month";
import { bucketByDay, dayLabel, istDayKey, monthSummary, monthWindowUtc, type StatusFilter } from "@/features/signals/signalCalendar";
import { fmtNum, fmtTime } from "@/features/signals/format";

interface StrategySignal {
  id: string;
  symbol: string;
  side: string;
  entryPrice: string | null;
  stopLoss: string | null;
  takeProfit: string | null;
  reason: string | null;
  status: string;
  rejectionReason: string | null;
  signalAt: string | null;
  strategyName: string | null;
  strategyId: string | null;
  positionId: string | null;
}

const STATUS_FILTERS: StatusFilter[] = ["ALL", "FIRED", "PLACED", "REJECTED"];
// Known bound (web spec): a month with >5000 signals would undercount.
const MONTH_LIMIT = 5000;
// Month navigation clamp, as the web.
const MIN_IDX = toIndex(2026, 1);
const MAX_IDX = toIndex(new Date().getFullYear() + 1, 12);
const EMPTY: StrategySignal[] = [];

const sideTone = (side: string): Tone => (side === "BUY" ? "up" : side === "SELL" ? "down" : "muted");
// The web's FIRED_COLOR amber is not a theme token; the theme's amber (warn) stands in so both themes work.
const statusTone = (status: string): Tone => (status === "PLACED" ? "up" : status === "REJECTED" ? "down" : status === "FIRED" ? "warn" : "muted");

function SignalCard({ s }: { s: StrategySignal }) {
  const reason = s.status === "REJECTED" ? s.rejectionReason ?? "—" : s.reason ?? "—";
  return (
    <Card>
      <Row justify="space-between">
        <Row gap={6} style={{ flex: 1 }}>
          <T v="label" tone={sideTone(s.side)}>
            {s.side}
          </T>
          <T v="label">{s.symbol}</T>
        </Row>
        <T v="label" tone={statusTone(s.status)}>
          {s.status}
        </T>
      </Row>
      <T numberOfLines={1} style={{ fontWeight: "600" }}>
        {s.strategyName ?? "—"}
      </T>
      <Row>
        {(
          [
            ["Entry", s.entryPrice],
            ["SL", s.stopLoss],
            ["TP", s.takeProfit],
          ] as const
        ).map(([label, v]) => (
          <Col key={label} gap={0} style={{ flex: 1 }}>
            <T v="overline" tone="muted">
              {label}
            </T>
            <T num>{fmtNum(v, 2)}</T>
          </Col>
        ))}
      </Row>
      <T v="caption" tone="muted" num>
        {s.signalAt ? `${fmtTime(s.signalAt)} IST` : "—"}
      </T>
      {reason ? (
        <T v="caption" tone="secondary">
          {reason}
        </T>
      ) : null}
    </Card>
  );
}

export default function Signals() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [month, setMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Fetched on mount and on month change; no polling (as the web).
  const variables = useMemo(() => ({ ...monthWindowUtc(year, month), limit: MONTH_LIMIT }), [year, month]);
  const { data, loading, error, refetch } = useQuery<{ allStrategySignal: StrategySignal[] | null }>(ALL_STRATEGY_SIGNAL, {
    variables,
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });

  // Day selection never survives a month change.
  const navigate = (delta: number) => {
    const next = stepMonth(year, month, delta, MIN_IDX, MAX_IDX);
    setSelectedDay(null);
    setYear(next.year);
    setMonth(next.month);
  };
  const idx = toIndex(year, month);

  const stampMatches = !!data;
  const monthSignals = data?.allStrategySignal ?? EMPTY;
  const summary = useMemo(() => monthSummary(monthSignals), [monthSignals]);
  const days = useMemo(() => bucketByDay(monthSignals, statusFilter), [monthSignals, statusFilter]);

  const cells = useMemo(() => {
    const out: Record<string, CellData> = {};
    Object.entries(days).forEach(([key, n]) => {
      const lines: CellLine[] = [];
      if (n.placed > 0) lines.push({ text: `${n.placed} P`, tone: "up" });
      if (n.rejected > 0) lines.push({ text: `${n.rejected} R`, tone: "down" });
      if (n.fired > 0) lines.push({ text: `${n.fired} F`, tone: "warn" });
      out[key] = { lines, tint: "accent" };
    });
    return out;
  }, [days]);

  // List rows: chip filter, then optional day drill-down. Undated rows are left out of a day and listed last.
  const tableRows = useMemo(() => {
    const filtered = monthSignals.filter((s) => statusFilter === "ALL" || s.status === statusFilter);
    if (selectedDay) return filtered.filter((s) => istDayKey(s.signalAt) === selectedDay);
    return [...filtered.filter((s) => s.signalAt !== null), ...filtered.filter((s) => s.signalAt === null)];
  }, [monthSignals, statusFilter, selectedDay]);

  const header = (
    <Col gap={space.md} style={{ marginBottom: space.md }}>
      <T v="caption" tone="muted">
        {stampMatches ? `${summary.total} signals — ${summary.placed} placed / ${summary.rejected} rejected / ${summary.fired} fired` : "—"}
      </T>
      <Segmented options={STATUS_FILTERS.map((f) => ({ label: f, value: f }))} value={statusFilter} onChange={setStatusFilter} />
      <Card style={{ paddingHorizontal: space.sm }}>
        <MonthNav label={monthLabel(year, month)} onPrev={() => navigate(-1)} onNext={() => navigate(1)} prevDisabled={idx <= MIN_IDX} nextDisabled={idx >= MAX_IDX} />
        {error && !loading ? (
          <ErrorState message={errorMessage(error)} onRetry={() => refetch().catch(() => {})} />
        ) : (
          <View style={{ opacity: loading ? 0.6 : 1 }}>
            <MonthCalendar year={year} month={month} cells={cells} selectedDay={selectedDay} onPressDay={(key) => setSelectedDay(selectedDay === key ? null : key)} />
          </View>
        )}
        <T v="caption" tone="muted">
          P placed · R rejected · F fired. Tap a day to list its signals. Days in IST.
        </T>
      </Card>
      {selectedDay ? (
        <Row>
          <Chip label={`✕  ${dayLabel(selectedDay)}`} selected onPress={() => setSelectedDay(null)} />
        </Row>
      ) : null}
    </Col>
  );

  return (
    <Screen scroll={false} padded={false}>
      <FlatList
        data={error && !loading ? EMPTY : tableRows}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => <SignalCard s={item} />}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          error ? undefined : loading && !stampMatches ? (
            <LoadingCards />
          ) : !loading ? (
            <EmptyState
              icon="radio"
              title={
                selectedDay
                  ? `No ${statusFilter === "ALL" ? "" : statusFilter.toLowerCase() + " "}signals on ${dayLabel(selectedDay)}`
                  : `No signals in ${monthLabel(year, month)}`
              }
            />
          ) : undefined
        }
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              refetch()
                .catch(() => {})
                .finally(() => setRefreshing(false));
            }}
            tintColor={c.accent}
            colors={[c.accent]}
            progressBackgroundColor={c.surface}
          />
        }
      />
    </Screen>
  );
}
