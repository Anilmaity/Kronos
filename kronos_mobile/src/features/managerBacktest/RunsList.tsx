// Runs list (port of kronos_frontend/app/(main)/manager-backtest/_components/RunsTable.tsx) as cards.
// Tap a run for its results; an active run has a Cancel action behind a confirmation, as on the web.
import React, { useState } from "react";
import { View } from "react-native";
import { Badge, Button, Card, Col, ConfirmSheet, EmptyState, ErrorState, LoadingCards, Row, T } from "@/components/ui";
import { radius, space, useTheme } from "@/lib/theme";
import { client } from "@/lib/apollo";
import { toast } from "@/lib/toast";
import { CANCEL_MANAGER_BACKTEST } from "@/graphql/managerBacktest";
import { fmtLocal, isActiveStatus, STATUS_TONE, type RunSummary } from "./helpers";

function Progress({ run }: { run: RunSummary }) {
  const { c } = useTheme();
  return (
    <Col gap={4}>
      <View style={{ height: 6, borderRadius: radius.sm, backgroundColor: c.border, overflow: "hidden" }}>
        <View style={{ height: 6, width: `${Math.min(100, Math.max(0, run.progressPct))}%`, backgroundColor: c.accent }} />
      </View>
      <T v="caption" tone="muted" num>
        {run.phase || "queued"} ({run.progressPct.toFixed(0)}%)
      </T>
    </Col>
  );
}

export function RunsList({
  runs,
  loading,
  loadFailed,
  selectedRunId,
  onSelect,
  onChanged,
}: {
  runs: RunSummary[];
  loading: boolean;
  loadFailed: boolean;
  selectedRunId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const { c } = useTheme();
  const [cancel, setCancel] = useState<{ open: boolean; run: RunSummary | null }>({ open: false, run: null });

  const confirmCancel = async () => {
    const run = cancel.run;
    if (!run) return;
    const { data } = await client.mutate<{ cancelManagerBacktest: { ok: boolean; error: string | null } }>({
      mutation: CANCEL_MANAGER_BACKTEST,
      variables: { runId: run.id },
      fetchPolicy: "no-cache",
    });
    const res = data?.cancelManagerBacktest;
    if (res?.ok) toast.success(`Cancelled ${run.label}`);
    else toast.error(res?.error ?? "Cancel failed");
    onChanged();
  };

  if (loading) return <LoadingCards count={3} />;

  return (
    <Col gap={space.md}>
      {loadFailed && <ErrorState message="Failed to load runs." onRetry={onChanged} />}
      {!loadFailed && runs.length === 0 && (
        <Card>
          <EmptyState icon="cpu" title="No backtests yet" message="Queue one with New run." />
        </Card>
      )}
      {runs.map((run) => {
        const active = isActiveStatus(run.status);
        return (
          <Card key={run.id} onPress={() => onSelect(run.id)} style={run.id === selectedRunId ? { borderColor: c.accent } : undefined}>
            <Row justify="space-between" align="flex-start">
              <T style={{ fontWeight: "600", flex: 1 }}>{run.label}</T>
              <Badge label={run.status} tone={STATUS_TONE[run.status]} />
            </Row>
            <T v="caption" tone="secondary" num>
              {run.periodStart} → {run.periodEnd}
            </T>
            {active && <Progress run={run} />}
            <Row justify="space-between">
              <T v="caption" tone="muted" num>
                {fmtLocal(run.createdAt)}
              </T>
              {active && <Button title="Cancel" variant="secondary" onPress={() => setCancel({ open: true, run })} />}
            </Row>
          </Card>
        );
      })}

      <ConfirmSheet
        visible={cancel.open}
        onClose={() => setCancel((x) => ({ ...x, open: false }))}
        title="Cancel backtest?"
        confirmLabel="Cancel run"
        danger
        onConfirm={confirmCancel}
        message={cancel.run ? `"${cancel.run.label}" will stop at the next progress checkpoint. This cannot be resumed.` : ""}
      />
    </Col>
  );
}
