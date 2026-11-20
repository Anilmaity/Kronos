// Phone version of kronos_frontend/app/(main)/reports/_components/MonthGrid.tsx: the month's net P&L,
// trades and win/loss days, then the calendar (day P&L + trade count per cell, week totals under each
// week). Used by the Reports tab and by Strategy data, as on the web.
import React, { useMemo } from "react";
import { View } from "react-native";
import { Col, Pnl, Row, Skeleton, Stat, T, signTone } from "@/components/ui";
import { MonthCalendar } from "@/features/calendar/MonthCalendar";
import { space } from "@/lib/theme";
import { dayCells, fmtSignedUsd, fmtWeek, weekTotal } from "./pnl";
import type { CalendarPayload, PnlDay } from "./types";

export function MonthGrid({
  payload,
  year,
  month,
  selectedDay,
  onDayPress,
  dim,
  pctBase,
}: {
  /** null = still loading (the web's "Loading..."). */
  payload: CalendarPayload | null;
  year: number;
  month: number;
  selectedDay?: string | null;
  onDayPress?: (date: string) => void;
  /** Refetch in flight over an existing payload: dim it, as the web does. */
  dim?: boolean;
  /** /strategy-data: also show each day's P&L as a % of this account size (the web's pctBase). */
  pctBase?: number;
}) {
  const days = useMemo(() => payload?.days ?? [], [payload]);
  const dayMap = useMemo(() => new Map<string, PnlDay>(days.map((d) => [d.date, d])), [days]);
  const cells = useMemo(() => dayCells(days, pctBase), [days, pctBase]);

  if (payload === null) {
    return (
      <Col gap={space.md}>
        <Skeleton height={32} width="45%" />
        <Skeleton height={20} width="80%" />
        <Skeleton height={330} />
      </Col>
    );
  }

  return (
    <View style={{ gap: space.md, opacity: dim ? 0.6 : 1 }}>
      <Col gap={2}>
        <T v="overline" tone="muted">
          Net this month
        </T>
        <Pnl value={payload.monthPnlUsd} v="display">
          {fmtSignedUsd(payload.monthPnlUsd)}
        </Pnl>
      </Col>
      <Row gap={space.md}>
        <Stat label="Trades" value={String(payload.monthTrades)} style={{ minWidth: 0 }} />
        <Stat label="Win days" value={String(payload.winDays)} tone="up" style={{ minWidth: 0 }} />
        <Stat label="Loss days" value={String(payload.lossDays)} tone="down" style={{ minWidth: 0 }} />
      </Row>
      {days.length === 0 && <T tone="muted">No closed trades this month.</T>}
      <MonthCalendar
        year={year}
        month={month}
        cells={cells}
        selectedDay={selectedDay}
        onPressDay={onDayPress}
        weekFooter={(week) => {
          const t = weekTotal(week, dayMap);
          return { text: fmtWeek(t), tone: t.trades > 0 ? signTone(t.pnlUsd) : "muted" };
        }}
      />
    </View>
  );
}
