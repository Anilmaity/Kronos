// Strategy data: one strategy's Backtest / Paper / Live / Lab trades as a month calendar, lot chips that
// rescale the dollars, a day chart with entry/exit markers and the day's trades.
// Port of kronos_frontend/app/(main)/strategy-data/_components/main.tsx (route params us, view, name).
import React, { useMemo, useState } from "react";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@apollo/client";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { space } from "@/lib/theme";
import { Button, Card, Chip, Col, ConfirmSheet, EmptyState, ErrorState, KV, Pnl, Row, Screen, Segmented, Sheet, T } from "@/components/ui";
import { RUN_STRATEGY_BACKTEST, STRATEGY_TRADES } from "@/graphql/strategyData";
import { MonthNav } from "@/features/calendar/MonthCalendar";
import { monthLabel } from "@/features/calendar/month";
import { MonthGrid } from "@/features/reports/MonthGrid";
import { fmtPct, fmtSignedUsd } from "@/features/reports/pnl";
import { fmtNum } from "@/features/signals/format";
import { DayChart } from "@/features/strategyData/DayChart";
import {
  ACCOUNT_USD,
  POLL_MS,
  VIEWS,
  VIEW_LABEL,
  VIEW_NOTE,
  backtestStatusText,
  fmtTradeUsd,
  isBusy,
  lotChoices,
  normalizeView,
  rescale,
  shownLotOf,
  toPayload,
  utcDay,
  utcTime,
  type Result,
  type View,
} from "@/features/strategyData/trades";

export default function StrategyData() {
  const params = useLocalSearchParams<{ us?: string; view?: string; name?: string }>();
  const userStrategyId = typeof params.us === "string" ? params.us : "";
  const name = typeof params.name === "string" && params.name ? params.name : null;

  const [view, setView] = useState<View>(() => normalizeView(params.view));
  const [ym, setYm] = useState(() => {
    const now = new Date();
    return now.getUTCFullYear() * 12 + now.getUTCMonth();
  });
  const year = Math.floor(ym / 12);
  const month = (ym % 12) + 1;
  const [day, setDay] = useState<string | null>(null);
  // null = the lot the results were produced at; otherwise rescale the dollars.
  const [lot, setLot] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmRun, setConfirmRun] = useState(false);

  // A new tab or month clears the selected day (the web's reset effect). The result itself is per
  // variables: useQuery returns nothing for a new tab/month until its own response lands, and drops
  // responses for a tab/month no longer on screen (the web's request-id guard).
  const changeView = (v: View) => {
    setView(v);
    setDay(null);
  };
  const changeMonth = (delta: number) => {
    setYm((n) => n + delta);
    setDay(null);
  };

  const { data, error, refetch } = useQuery<{ strategyTrades: Result }>(STRATEGY_TRADES, {
    variables: { userStrategyId, kind: view, year, month },
    skip: !userStrategyId,
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });
  const result = data?.strategyTrades ?? null;
  const failed = !!error;
  const reload = () => refetch().catch(() => {});

  const busy = isBusy(result);
  // A queued or running replay: re-read every 5 s until it lands (the web's POLL_MS).
  usePolling(reload, busy ? POLL_MS : null);

  const runBacktest = async () => {
    // A poll may have shown a queued/running replay while the sheet was open: don't queue a second one.
    if (busy) return toast.info("A backtest is already queued or running.");
    const { data: m } = await client.mutate({ mutation: RUN_STRATEGY_BACKTEST, variables: { userStrategyId } });
    const r = m?.runStrategyBacktest;
    if (r?.ok) {
      toast.success("Backtest queued");
      // Wait for the PENDING status before the sheet closes, so the button is already disabled.
      await reload();
    } else {
      toast.error(r?.error ?? "Could not queue the backtest");
    }
  };

  const baseLot = result?.baseLot ?? null; // null on Live: real fills are never rescaled
  const shownLot = shownLotOf(baseLot, lot);
  const trades = useMemo(() => rescale(result?.trades ?? [], baseLot, lot), [result, baseLot, lot]);
  const payload = useMemo(() => (result ? toPayload(trades) : null), [result, trades]);
  const dayTrades = useMemo(() => trades.filter((t) => utcDay(t.entryTime) === day), [trades, day]);
  const dayPnl = dayTrades.reduce((s, t) => s + t.pnlUsd, 0);

  if (!userStrategyId) {
    return (
      <Screen>
        <EmptyState icon="bar-chart-2" title="No strategy selected" message="Open this page from a strategy's menu on the dashboard." />
      </Screen>
    );
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        refetch()
          .catch(() => {})
          .finally(() => setRefreshing(false));
      }}
    >
      {name ? <Stack.Screen options={{ title: name }} /> : null}
      <T v="caption" tone="muted">
        {VIEW_NOTE[view]} Days in UTC, by entry time.
      </T>
      <Segmented options={VIEWS.map((v) => ({ label: VIEW_LABEL[v], value: v }))} value={view} onChange={changeView} />

      <Card style={{ paddingHorizontal: space.sm }}>
        <MonthNav label={monthLabel(year, month)} onPrev={() => changeMonth(-1)} onNext={() => changeMonth(1)} />

        {baseLot ? (
          <Row wrap>
            <T v="caption" tone="muted">
              Lot
            </T>
            {lotChoices(baseLot).map((l) => (
              <Chip key={l} label={l.toFixed(2)} selected={shownLot === l} onPress={() => setLot(l)} />
            ))}
          </Row>
        ) : null}

        {view === "lab" && result?.status === "NONE" && (
          <T v="caption" tone="muted">
            No lab results loaded for this strategy.
          </T>
        )}

        {view === "backtest" && result && (
          <Col gap={space.xs}>
            <Button variant="secondary" icon="play" title={result.status === "NONE" ? "Run backtest" : "Re-run backtest"} disabled={busy} onPress={() => setConfirmRun(true)} style={{ alignSelf: "flex-start" }} />
            <T v="caption" tone={result.status === "FAILED" || result.status === "CANCELLED" ? "down" : "muted"}>
              {backtestStatusText(result)}
            </T>
          </Col>
        )}

        {failed ? (
          <ErrorState message={`Failed to load trades.\n${errorMessage(error)}`} onRetry={reload} />
        ) : (
          <MonthGrid payload={payload} year={year} month={month} pctBase={ACCOUNT_USD} selectedDay={day} onDayPress={setDay} />
        )}
      </Card>

      {/* The web shows the day panel under the calendar; on a phone that is below the fold, so it opens as a sheet. */}
      <Sheet visible={day !== null} onClose={() => setDay(null)} title={day ? `${day} - ${dayTrades.length} trades` : ""}>
        {day ? (
          <Col gap={space.md}>
            <Row justify="space-between" align="flex-start">
              <T v="caption" tone="muted">
                Days in UTC, by entry time.
              </T>
              <Col gap={2} style={{ alignItems: "flex-end" }}>
                <Pnl value={dayPnl} v="heading">
                  {fmtSignedUsd(dayPnl)}
                </Pnl>
                <T v="caption" tone="muted" num>
                  {fmtPct(dayPnl, ACCOUNT_USD)} of $10k
                </T>
              </Col>
            </Row>
            <DayChart day={day} trades={dayTrades} />
            {dayTrades.map((t, i) => (
              <Card key={`${t.entryTime}-${i}`}>
                <Row justify="space-between">
                  <Row gap={6}>
                    <T v="label" tone="muted">
                      #{i + 1}
                    </T>
                    <T v="label" tone={t.side === "BUY" ? "up" : t.side === "SELL" ? "down" : "primary"}>
                      {t.side}
                    </T>
                    <T v="label" tone="secondary">
                      {t.outcome}
                    </T>
                  </Row>
                  <T v="heading" num tone={t.pnlUsd >= 0 ? "up" : "down"}>
                    {fmtTradeUsd(t.pnlUsd)}
                  </T>
                </Row>
                <KV label="In (UTC)" value={`${utcTime(t.entryTime)}  @ ${fmtNum(t.entryPrice, 2)}`} />
                <KV label="Out (UTC)" value={`${utcTime(t.exitTime)}  @ ${fmtNum(t.exitPrice, 2)}`} />
                {t.note ? (
                  <T v="caption" tone="muted">
                    {t.note}
                  </T>
                ) : null}
              </Card>
            ))}
          </Col>
        ) : null}
      </Sheet>

      <ConfirmSheet
        visible={confirmRun}
        onClose={() => setConfirmRun(false)}
        title={result?.status === "NONE" ? "Run backtest?" : "Re-run backtest?"}
        message={`Queues a replay of ${name ?? "this strategy"}'s own code over the last two months on the production backtest worker. It places no trades.`}
        confirmLabel="Queue backtest"
        onConfirm={runBacktest}
      />
    </Screen>
  );
}
