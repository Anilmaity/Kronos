// Manager Backtest: port of kronos_frontend/app/(main)/manager-backtest/_components/main.tsx.
// Runs list polls every 10 s while a run is PENDING/RUNNING, else every 60 s, as the web.
import React, { useCallback, useEffect, useState } from "react";
import { Button, Screen, SectionHeader, T } from "@/components/ui";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { MANAGER_BACKTEST_RUNS } from "@/graphql/managerBacktest";
import { ACTIVE_POLL_MS, IDLE_POLL_MS, isActiveStatus, type RunSummary } from "@/features/managerBacktest/helpers";
import { NewRunSheet } from "@/features/managerBacktest/NewRunSheet";
import { ResultsSheet } from "@/features/managerBacktest/ResultsSheet";
import { RunsList } from "@/features/managerBacktest/RunsList";

export default function ManagerBacktestScreen() {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [selected, setSelected] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });

  // A promise chain, not async/await: every setState sits in a callback (react-hooks/set-state-in-effect).
  const fetchRuns = useCallback(
    () =>
      client
        .query<{ managerBacktestRuns: RunSummary[] | null }>({ query: MANAGER_BACKTEST_RUNS, fetchPolicy: "no-cache" })
        .then(
          ({ data }) => {
            setRuns(data.managerBacktestRuns ?? []);
            setLoadFailed(false);
          },
          (e) => {
            setLoadFailed(true);
            toast.error(errorMessage(e));
          },
        )
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  const hasActive = runs.some((r) => isActiveStatus(r.status));
  usePolling(fetchRuns, hasActive ? ACTIVE_POLL_MS : IDLE_POLL_MS);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchRuns();
    setRefreshing(false);
  };

  const selectedLabel = runs.find((r) => r.id === selected.id)?.label ?? "";

  return (
    <>
      <Screen onRefresh={onRefresh} refreshing={refreshing}>
        <T tone="secondary">Historical audit: replay the manager&apos;s roster and gates over a past window, then compare against live.</T>
        <Button title="New run" icon="plus" onPress={() => setNewOpen(true)} />
        <SectionHeader title="Runs" />
        <RunsList
          runs={runs}
          loading={loading}
          loadFailed={loadFailed}
          selectedRunId={selected.id}
          onSelect={(id) => setSelected({ open: true, id })}
          onChanged={fetchRuns}
        />
      </Screen>
      <NewRunSheet visible={newOpen} onClose={() => setNewOpen(false)} onQueued={fetchRuns} />
      <ResultsSheet runId={selected.id} label={selectedLabel} visible={selected.open} onClose={() => setSelected((s) => ({ ...s, open: false }))} />
    </>
  );
}
