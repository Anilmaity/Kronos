// Port of kronos_frontend/app/(main)/backtests/_components/main.tsx: the offline backtest reports
// (points, not USD) as cards; tap one for every metric.
import React, { useState } from "react";
import { NetworkStatus, useQuery } from "@apollo/client";
import { EmptyState, ErrorState, LoadingCards, Screen, T } from "@/components/ui";
import { errorMessage } from "@/lib/toast";
import { ALL_BACKTEST_REPORT } from "@/graphql/backtests";
import type { BacktestReport } from "@/features/backtests/format";
import { ReportCard, ReportSheet } from "@/features/backtests/ReportViews";

export default function Backtests() {
  const q = useQuery<{ allBacktestReport: BacktestReport[] | null }>(ALL_BACKTEST_REPORT, {
    fetchPolicy: "no-cache", // as the web
    notifyOnNetworkStatusChange: true,
  });
  // The picked report stays set while the sheet slides out, so its content doesn't blank mid-animation.
  const [open, setOpen] = useState<BacktestReport | null>(null);
  const [visible, setVisible] = useState(false);
  const reports = q.data?.allBacktestReport ?? [];
  const refresh = () => {
    q.refetch().catch(() => {});
  };

  return (
    <Screen refreshing={q.networkStatus === NetworkStatus.refetch} onRefresh={refresh}>
      {q.loading && !q.data ? (
        <LoadingCards />
      ) : q.error ? (
        <ErrorState message={errorMessage(q.error)} onRetry={refresh} />
      ) : reports.length === 0 ? (
        <EmptyState icon="activity" title="No backtest reports" />
      ) : (
        <>
          <T v="caption" tone="muted">
            {reports.length} offline runs — points, not USD
          </T>
          {reports.map((r) => (
            <ReportCard
              key={r.id}
              r={r}
              onPress={() => {
                setOpen(r);
                setVisible(true);
              }}
            />
          ))}
        </>
      )}
      <ReportSheet r={open} visible={visible} onClose={() => setVisible(false)} />
    </Screen>
  );
}
