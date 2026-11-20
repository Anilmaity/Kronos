// Reports tab: realized P&L month calendar per account.
// Port of kronos_frontend/app/(main)/reports/_components/main.tsx. The web stamps each payload with the
// month/account it answers and drops late responses; Apollo's useQuery does the same (it only returns a
// result for the current variables), so a new month's header can never show an old month's money.
import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { useQuery } from "@apollo/client";
import { errorMessage } from "@/lib/toast";
import { space } from "@/lib/theme";
import { Card, Chip, Col, ErrorState, KV, Pnl, Screen, Sheet, T } from "@/components/ui";
import { PNL_CALENDAR } from "@/graphql/reports";
import { MonthNav } from "@/features/calendar/MonthCalendar";
import { monthLabel, stepMonth, toIndex } from "@/features/calendar/month";
import { MonthGrid } from "@/features/reports/MonthGrid";
import { fmtSignedUsd } from "@/features/reports/pnl";
import type { CalendarPayload, PnlAccount } from "@/features/reports/types";
import { dayLabel } from "@/features/signals/signalCalendar";

// Month navigation is clamped to 2020-01 .. (current year + 1)-12 (the backend's year check).
const MIN_IDX = toIndex(2020, 1);
const MAX_IDX = toIndex(new Date().getFullYear() + 1, 12);
const NO_ACCOUNTS: PnlAccount[] = [];

export default function Reports() {
  // Init to the current month (server days are IST wall clock; the phone's local date is the proxy, as on the web).
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [month, setMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedBrokerId, setSelectedBrokerId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sheetDay, setSheetDay] = useState<string | null>(null);

  // Fetched on mount and on every month/account change. No polling: historical data (as the web).
  const { data, previousData, loading, error, refetch } = useQuery<{ pnlCalendar: CalendarPayload | null }>(PNL_CALENDAR, {
    variables: { year, month, userBrokerId: selectedBrokerId },
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });
  const payload = data?.pnlCalendar ?? null;
  // Chips bypass the month gate: the accounts list is month-independent, so keep the last one while loading.
  const accounts = (data ?? previousData)?.pnlCalendar?.accounts ?? NO_ACCOUNTS;

  const navigate = (delta: number) => {
    const next = stepMonth(year, month, delta, MIN_IDX, MAX_IDX);
    setYear(next.year);
    setMonth(next.month);
  };
  const idx = toIndex(year, month);
  const sheetData = sheetDay ? payload?.days.find((d) => d.date === sheetDay) : undefined;
  const scope = selectedBrokerId === null ? "All accounts" : accounts.find((a) => a.id === selectedBrokerId)?.label ?? "Account";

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
      <T v="caption" tone="muted">
        Realized PnL per account - days in IST
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        <Chip label="All accounts" selected={selectedBrokerId === null} onPress={() => setSelectedBrokerId(null)} />
        {accounts.map((a) => (
          <View key={a.id} style={{ opacity: a.isActive ? 1 : 0.5 }}>
            <Chip label={`${a.label}${!a.isActive ? " (archived)" : ""}`} selected={selectedBrokerId === a.id} onPress={() => setSelectedBrokerId(a.id)} />
          </View>
        ))}
      </ScrollView>

      <Card style={{ paddingHorizontal: space.sm }}>
        <MonthNav label={monthLabel(year, month)} onPrev={() => navigate(-1)} onNext={() => navigate(1)} prevDisabled={idx <= MIN_IDX} nextDisabled={idx >= MAX_IDX} />
        {error && !loading ? (
          <ErrorState message={`Failed to load the PnL calendar.\n${errorMessage(error)}`} onRetry={() => refetch().catch(() => {})} />
        ) : (
          <MonthGrid payload={payload} year={year} month={month} dim={loading} selectedDay={sheetDay} onDayPress={setSheetDay} />
        )}
      </Card>

      <Sheet visible={sheetDay !== null} onClose={() => setSheetDay(null)} title={sheetDay ? dayLabel(sheetDay) : ""}>
        {sheetData ? (
          <Col gap={space.md}>
            <Col gap={2}>
              <T v="overline" tone="muted">
                Realized P&L · {scope}
              </T>
              <Pnl value={sheetData.pnlUsd} v="display">
                {fmtSignedUsd(sheetData.pnlUsd)}
              </Pnl>
            </Col>
            <KV label="Closed trades" value={String(sheetData.trades)} />
          </Col>
        ) : null}
      </Sheet>
    </Screen>
  );
}
