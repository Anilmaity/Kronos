// History of a copy-trade tab (kronos_frontend/app/(main)/dashboard/_components/CopyTradeHistory.tsx):
// every signal the channel posted, day by day, with the orders each account placed and how they ended.
// A FlatList of days (up to a year of signals); a signal's details and orders open on tap.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Badge, Card, Chip, Col, Divider, EmptyState, ErrorState, Feather, LoadingCards, Pnl, Row, T } from "@/components/ui";
import { client } from "@/lib/apollo";
import { errorMessage } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { radius, space, useTheme } from "@/lib/theme";
import { COPY_TRADE_HISTORY } from "@/graphql/copyTrade";
import {
  dayLabel,
  entryText,
  groupByDay,
  historyTotals,
  orderState,
  ordersByAccount,
  plural,
  pnlText,
  px,
  signalResult,
  time,
  tpLabel,
  tpsText,
  type HistoryDay,
  type HistorySignal,
} from "./history";
import type { StrategySource } from "./sources";

const RANGES = [7, 30, 90, 365];
const HISTORY_MS = 30000; // web: setInterval(load, 30000)

function PnlText({ v, big }: { v: number | null; big?: boolean }) {
  return (
    <Pnl value={v} v={big ? "heading" : "caption"}>
      {pnlText(v)}
    </Pnl>
  );
}

function SignalRow({ s }: { s: HistorySignal }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [showMsg, setShowMsg] = useState(false);
  const res = signalResult(s);
  const accounts = ordersByAccount(s);
  return (
    <View style={{ gap: space.sm }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 44, gap: 4, paddingVertical: space.xs }}>
        <Row justify="space-between">
          <Row gap={space.sm} style={{ flexShrink: 1 }}>
            <T num style={{ fontWeight: "700" }}>
              {time(s.postedAt)}
            </T>
            <T style={{ fontWeight: "700", textTransform: "uppercase" }} tone={s.side === "buy" ? "up" : "down"}>
              {s.side}
            </T>
            <T v="caption" num tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {entryText(s)}
            </T>
          </Row>
          <Row gap={6}>
            <PnlText v={s.realizedPnl} />
            <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color={c.text3} />
          </Row>
        </Row>
        <Row wrap gap={6}>
          <Badge label={res.text} tone={res.tone} />
          {s.totalVolume !== null ? <T v="caption" tone="muted" num>Lot {s.totalVolume.toFixed(2)}</T> : null}
          {s.traded && accounts.length > 0 ? <T v="caption" tone="muted">{plural(s.orders.length, "order")}</T> : null}
        </Row>
      </Pressable>
      {!s.traded && s.rejectionReason ? (
        <T v="caption" tone="muted">
          Why not traded: {s.rejectionReason}
        </T>
      ) : null}
      {open && (
        <Col gap={space.sm}>
          <Row wrap gap={space.md}>
            <T v="caption" num>Entry {entryText(s)}</T>
            <T v="caption" num>SL {px(s.sl)}</T>
            <T v="caption" num>TP {tpsText(s.tps)}</T>
          </Row>
          <Row wrap gap={space.md}>
            {s.msgId ? <T v="caption" tone="muted">msg {s.msgId}</T> : null}
            {s.raw ? (
              <Pressable onPress={() => setShowMsg((m) => !m)} hitSlop={14} accessibilityRole="button">
                <T v="caption" tone="accent" style={{ fontWeight: "600" }}>
                  {showMsg ? "Hide message" : "Message"}
                </T>
              </Pressable>
            ) : null}
          </Row>
          {showMsg && s.raw ? (
            <View style={{ backgroundColor: c.surface2, borderRadius: radius.sm, padding: space.md }}>
              <T v="caption" tone="secondary" selectable>
                {s.raw}
              </T>
            </View>
          ) : null}
          {accounts.map((a) => (
            <View key={a.account} style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, overflow: "hidden" }}>
              <Row justify="space-between" style={{ backgroundColor: c.surface2, paddingHorizontal: space.md, paddingVertical: 6 }}>
                <T v="caption" style={{ fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
                  {a.account}
                </T>
                <Row gap={4}>
                  <T v="caption" tone="muted">{plural(a.orders.length, "order")} · P&L</T>
                  <PnlText v={a.pnl} />
                </Row>
              </Row>
              {a.orders.map((o, i) => (
                <View key={o.ticketId} style={{ paddingHorizontal: space.md, paddingVertical: 6, gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
                  <Row justify="space-between">
                    <T v="caption" num style={{ fontWeight: "700" }}>
                      {tpLabel(o.tpIndex)} · {o.kind} · {o.volume?.toFixed(2) ?? "—"}
                    </T>
                    <PnlText v={o.realizedPnl} />
                  </Row>
                  <T v="caption" tone="secondary" num>
                    Entry {px(o.fillPrice ?? o.entry)} · SL {px(o.sl)} · TP {o.tp === null ? "open" : px(o.tp)}
                  </T>
                  <T v="caption" tone="muted" num>
                    {orderState(o.brokerState)} · opened {time(o.createdAt)} · closed {time(o.closedAt)}
                  </T>
                </View>
              ))}
            </View>
          ))}
          {s.traded && accounts.length === 0 ? (
            <T v="caption" tone="muted">
              No orders on your accounts for this signal.
            </T>
          ) : null}
        </Col>
      )}
    </View>
  );
}

function DayCard({ d }: { d: HistoryDay }) {
  return (
    <Card style={{ gap: space.sm }}>
      <Row justify="space-between" align="flex-start">
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontWeight: "700" }}>{dayLabel(d.day)}</T>
          <T v="caption" tone="muted">
            {plural(d.signals.length, "signal")} · {d.traded} traded
          </T>
        </View>
        <PnlText v={d.pnl} big />
      </Row>
      {d.signals.map((s, i) => (
        <React.Fragment key={`${s.msgId ?? "x"}-${s.postedAt}-${i}`}>
          <Divider />
          <SignalRow s={s} />
        </React.Fragment>
      ))}
    </Card>
  );
}

export function CopyTradeHistory({ source, header }: { source: StrategySource; header?: React.ReactNode }) {
  const { c } = useTheme();
  const [days, setDays] = useState(30);
  const key = `${source}|${days}`;
  const [state, setState] = useState<{ key: string; rows: HistorySignal[] | null; error: string | null }>({ key, rows: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(() => {
    const my = ++seq.current;
    return client.query({ query: COPY_TRADE_HISTORY, variables: { source, days }, fetchPolicy: "no-cache" }).then(
      ({ data }) => {
        if (my === seq.current) setState({ key, rows: data?.copyTradeHistory ?? [], error: null });
      },
      (e) => {
        const error = errorMessage(e);
        if (my === seq.current) setState((s) => ({ key, rows: s.key === key ? s.rows : null, error }));
      },
    );
  }, [key, source, days]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, HISTORY_MS);

  const rows = state.key === key ? state.rows : null;
  const error = state.key === key ? state.error : null;

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const byDay = useMemo(() => groupByDay(rows ?? []), [rows]);
  const t = useMemo(() => historyTotals(rows), [rows]);

  const top = (
    <Col gap={space.md} style={{ marginBottom: space.md }}>
      {header}
      <Card style={{ gap: space.md }}>
        <Row justify="space-between" align="flex-start">
          <View style={{ gap: 2 }}>
            <T v="overline" tone="muted">
              P&L · {days === 365 ? "1 year" : `${days} days`}
            </T>
            <Pnl value={rows ? t.pnl : null} v="title">
              {pnlText(rows ? t.pnl : null)}
            </Pnl>
          </View>
          <View style={{ alignItems: "flex-end", gap: 2 }}>
            <T v="caption" tone="muted" num>
              Signals {t.signals} · Traded {t.traded}
            </T>
            <Row gap={4}>
              <T v="caption" tone="muted">Profit</T>
              <T v="caption" tone="up" num style={{ fontWeight: "700" }}>{t.wins}</T>
              <T v="caption" tone="muted">· Loss</T>
              <T v="caption" tone="down" num style={{ fontWeight: "700" }}>{t.losses}</T>
            </Row>
          </View>
        </Row>
        <Row gap={space.sm} wrap>
          {RANGES.map((d) => (
            <Chip key={d} label={d === 365 ? "1 year" : `${d} days`} selected={d === days} onPress={() => setDays(d)} />
          ))}
        </Row>
      </Card>
      {rows && error ? (
        <T v="caption" tone="warn">
          Couldn&apos;t refresh: {error}
        </T>
      ) : null}
      {rows === null && (error ? <ErrorState message={error} onRetry={load} /> : <LoadingCards />)}
      {rows !== null && byDay.length === 0 ? <EmptyState icon="inbox" title="No signals in this period" /> : null}
    </Col>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl * 2, gap: space.md }}
      data={byDay}
      keyExtractor={(d) => d.day}
      renderItem={({ item }) => <DayCard d={item} />}
      ListHeaderComponent={top}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.surface} />}
      initialNumToRender={4}
      windowSize={7}
    />
  );
}
