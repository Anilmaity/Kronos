// Port of kronos_frontend/app/(main)/archive/_components/main.tsx: archived strategies with Restore
// (UnarchiveStrategy: back on the dashboard, still stopped; no redeploy).
import React, { useState } from "react";
import { NetworkStatus, useMutation, useQuery } from "@apollo/client";
import { Button, Card, Col, EmptyState, ErrorState, LoadingCards, Pnl, Row, Screen, Stat, T } from "@/components/ui";
import { space } from "@/lib/theme";
import { errorMessage, toast } from "@/lib/toast";
import { GET_ARCHIVED_STRATEGIES, UNARCHIVE_STRATEGY } from "@/graphql/archive";
import { archivedPnlValue, fmtArchivedDate, fmtArchivedPnl, type ArchivedStrategy } from "@/features/archive/format";

export default function Archive() {
  const q = useQuery<{ archivedStrategies: ArchivedStrategy[] | null }>(GET_ARCHIVED_STRATEGIES, {
    fetchPolicy: "no-cache", // as the web
    notifyOnNetworkStatusChange: true,
  });
  const [unarchive] = useMutation<{ UnarchiveStrategy: { Response: string | null } | null }>(UNARCHIVE_STRATEGY);
  const [busyId, setBusyId] = useState<string | null>(null);
  const rows = q.data?.archivedStrategies ?? [];
  const refresh = () => {
    q.refetch().catch(() => {});
  };

  // Same response handling as the web's handleUnarchive.
  const restore = async (userStrategyId: string) => {
    if (busyId) return;
    setBusyId(userStrategyId);
    try {
      const res = await unarchive({ variables: { userStrategyId } });
      const message = res.data?.UnarchiveStrategy?.Response;
      if (message === "Success") {
        toast.success("Strategy Restored");
        refresh();
      } else toast.error(message || "Something went wrong");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen refreshing={q.networkStatus === NetworkStatus.refetch} onRefresh={refresh}>
      <T v="caption" tone="muted">
        Archived strategies — restore returns them to the dashboard (stopped)
      </T>
      {q.loading && !q.data ? (
        <LoadingCards />
      ) : q.error ? (
        <ErrorState message={errorMessage(q.error)} onRetry={refresh} />
      ) : rows.length === 0 ? (
        <EmptyState icon="archive" title="Nothing archived" />
      ) : (
        rows.map((row) => (
          <Card key={row.id}>
            <Row justify="space-between" align="flex-start" gap={space.md}>
              <Col gap={2} style={{ flex: 1 }}>
                <T v="heading" numberOfLines={1}>
                  {row.name}
                </T>
                <T v="caption" tone="muted" numberOfLines={1}>
                  {row.brokerName || "—"}
                </T>
              </Col>
              <Pnl value={archivedPnlValue(row)} v="heading">
                {fmtArchivedPnl(row)}
              </Pnl>
            </Row>
            <Row wrap gap={space.md}>
              <Stat label="Mult" value={`${row.multiplyer}x`} style={{ minWidth: 72 }} />
              <Stat label="Created" value={fmtArchivedDate(row.createdAt)} style={{ minWidth: 72 }} />
              <Stat label="Positions" value={String(row.totalPositionCount ?? 0)} style={{ minWidth: 72 }} />
            </Row>
            <Button
              title="Restore"
              variant="secondary"
              icon="rotate-ccw"
              loading={busyId === row.id}
              disabled={!!busyId && busyId !== row.id}
              onPress={() => restore(row.id)}
            />
          </Card>
        ))
      )}
    </Screen>
  );
}
