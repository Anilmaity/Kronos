// The web dashboard (kronos_frontend/app/(main)/dashboard/_components/main.tsx + StrategyTable.tsx) for a
// phone. Day P&L first (total, realized vs open, open trades, per account with drawdown status), then
// accounts -> strategies -> positions. With a `source` it is the Neymar / Neymar VIP "Accounts" tab.
import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Badge, Button, Card, Chip, Col, DateField, Divider, EmptyState, ErrorState, LoadingCards, Pnl, Row, Screen, SectionHeader, Skeleton, Stat, T } from "@/components/ui";
import { space } from "@/lib/theme";
import { AddCopyTradeSheet } from "@/features/copytrade/CopyTradeSheets";
import { ddStatusLabel, formatUsd } from "@/features/copytrade/risk";
import type { StrategySource } from "@/features/copytrade/sources";
import { formatLocalDate, localDateKey, money } from "./format";
import { accountTotals, brokerLabel, totals, visibleBrokers } from "./model";
import { StrategyCard } from "./StrategyCard";
import { useDashboard, useRemovedRows } from "./useDashboard";

// The web's DatePicker: nothing before 2024-01-01 (createdAtDate) and nothing in the future.
const FIRST_DAY = new Date(2024, 0, 1);

export function DashboardView({
  source,
  date,
  onDate,
  header,
}: { source?: StrategySource; date: Date; onDate: (d: Date) => void; header?: React.ReactNode }) {
  const copyTrade = Boolean(source);
  const { brokers, error, refreshing, refresh, reload } = useDashboard(source, date);
  const { removed, save: saveRemoved } = useRemovedRows(source);
  const [addOpen, setAddOpen] = useState(false);

  const visible = useMemo(() => (brokers ? visibleBrokers(brokers, copyTrade ? removed : []) : null), [brokers, removed, copyTrade]);
  const sum = useMemo(() => (visible ? totals(visible) : null), [visible]);
  const isToday = localDateKey(date) === localDateKey(new Date());
  const restore =
    copyTrade && removed.length > 0 ? <Button small variant="ghost" title={`Show ${removed.length} removed`} onPress={() => saveRemoved([])} /> : null;

  // Global "No." across accounts, as on the web.
  const firstRow = (bi: number) => (visible ?? []).slice(0, bi).reduce((n, b) => n + b.userstrategys.length, 0);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      {header}
      <Card style={{ gap: space.md }}>
        <Row justify="space-between">
          <T v="overline" tone="muted">
            {isToday ? "Today's P&L" : "Day P&L"}
          </T>
          <Row gap={space.sm}>
            {!isToday && <Chip label="Today" onPress={() => onDate(new Date())} />}
            <DateField value={date} onChange={onDate} minimumDate={FIRST_DAY} maximumDate={new Date()} label={formatLocalDate(date)} />
          </Row>
        </Row>
        {sum ? (
          <>
            <Pnl value={sum.total} v="display" style={{ fontSize: 36 }}>
              {money(sum.total)}
            </Pnl>
            {/* minWidth 0: three 96 dp Stats + gaps overflow the 296 dp card body at 360 dp. */}
            <Row gap={space.md}>
              <Stat label="Realized" value={money(sum.closed)} tone={sum.closed < 0 ? "down" : sum.closed > 0 ? "up" : "primary"} style={{ minWidth: 0 }} />
              <Stat label="Open" value={money(sum.open)} tone={sum.open < 0 ? "down" : sum.open > 0 ? "up" : "primary"} style={{ minWidth: 0 }} />
              <Stat label="Open trades" value={String(sum.openTrades)} style={{ minWidth: 0 }} />
            </Row>
          </>
        ) : error ? null : (
          <Col>
            <Skeleton height={36} width="55%" />
            <Skeleton width="80%" />
          </Col>
        )}
        {visible && visible.length > 0 && (
          <Col gap={space.sm}>
            <Divider />
            {visible.map((b) => {
              const t = accountTotals(b);
              const dd = ddStatusLabel(b.ddStatus);
              return (
                <Row key={b.id} justify="space-between" align="flex-start">
                  <View style={{ flex: 1, gap: 2 }}>
                    <T style={{ fontWeight: "600" }} numberOfLines={1}>
                      {brokerLabel(b)}
                    </T>
                    <Row wrap gap={6}>
                      <T v="caption" tone="muted" num>
                        {t.openTrades} open · {t.rows} {t.rows === 1 ? "strategy" : "strategies"}
                        {b.ddEquity ? ` · equity ${formatUsd(b.ddEquity)}` : ""}
                      </T>
                      {dd ? <Badge label={dd.text} tone={dd.tone} /> : null}
                    </Row>
                  </View>
                  <Pnl value={t.total}>{money(t.total)}</Pnl>
                </Row>
              );
            })}
          </Col>
        )}
        {copyTrade && <Button title="Add Data" icon="plus" onPress={() => setAddOpen(true)} />}
      </Card>

      {brokers && error ? (
        <T v="caption" tone="warn">
          Couldn&apos;t refresh: {error}
        </T>
      ) : null}

      {!visible ? (
        error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingCards />
        )
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState icon="calendar" title="No data available for selected date" />
          {restore}
        </Card>
      ) : (
        <>
          {visible.map((b, bi) => (
            <Col key={b.id} gap={space.md}>
              {!copyTrade && <SectionHeader title={brokerLabel(b) || "Account"} />}
              {b.userstrategys.map((us, i) => (
                <StrategyCard
                  key={us.id}
                  us={us}
                  broker={b}
                  index={firstRow(bi) + i}
                  copyTrade={copyTrade}
                  onChanged={reload}
                  onRemove={() => saveRemoved([...removed, us.id])}
                />
              ))}
            </Col>
          ))}
          {restore}
        </>
      )}

      {source && <AddCopyTradeSheet open={addOpen} onClose={() => setAddOpen(false)} source={source} nextNumber={(sum?.rows ?? 0) + 1} onAdded={reload} />}
    </Screen>
  );
}
