// Strategy Manager tab: port of kronos_frontend/app/(main)/manager/_components/main.tsx.
// Master switch + risk state first, then one card per managed strategy (arm OFF/PAPER/LIVE),
// the regime panel with its 24 h strip, and the action log. Polls every 30 s, as the web.
import React, { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import { Card, Col, ConfirmSheet, EmptyState, ErrorState, KV, ListItem, LoadingCards, Screen, SectionHeader, T } from "@/components/ui";
import { space } from "@/lib/theme";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { ARM_STRATEGY, REGIME_HISTORY, SET_MANAGER_MODE, STRATEGY_MANAGER_STATE } from "@/graphql/manager";
import { ActionLog } from "@/features/manager/ActionLog";
import { ConfigSheet } from "@/features/manager/ConfigSheet";
import { MasterCard } from "@/features/manager/MasterCard";
import { RegimeCard } from "@/features/manager/RegimeCard";
import { StrategyCard, strategyLabel } from "@/features/manager/StrategyCard";
import {
  PAPER_CEILING_TEXT,
  type ArmMode,
  type ManagedStrategy,
  type ManagerAction,
  type ManagerConfig,
  type MasterMode,
  type RegimeHistoryPoint,
  type RegimeSnapshot,
} from "@/features/manager/helpers";

const POLL_MS = 30_000; // web: setInterval(fetchState + fetchHistory, 30_000)

type StateData = {
  managerConfig: ManagerConfig | null;
  managedStrategies: ManagedStrategy[] | null;
  latestRegime: RegimeSnapshot | null;
  managerActions: ManagerAction[] | null;
};

const brokerOf = (s: ManagedStrategy) => s.userStrategy?.brokerName || "its broker account";

export default function ManagerScreen() {
  const [config, setConfig] = useState<ManagerConfig | null>(null);
  const [strategies, setStrategies] = useState<ManagedStrategy[]>([]);
  const [regime, setRegime] = useState<RegimeSnapshot | null>(null);
  const [actions, setActions] = useState<ManagerAction[]>([]);
  const [history, setHistory] = useState<RegimeHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [modeConfirm, setModeConfirm] = useState<{ open: boolean; mode: MasterMode }>({ open: false, mode: "ON" });
  const [liveConfirm, setLiveConfirm] = useState<{ open: boolean; s: ManagedStrategy | null }>({ open: false, s: null });
  const [armingId, setArmingId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);

  // Promise chains, not async/await: every setState sits in a callback (react-hooks/set-state-in-effect).
  const fetchState = useCallback(
    () =>
      client
        .query<StateData>({ query: STRATEGY_MANAGER_STATE, fetchPolicy: "no-cache" })
        .then(
          ({ data }) => {
            setConfig(data.managerConfig ?? null);
            setStrategies(data.managedStrategies ?? []);
            setRegime(data.latestRegime ?? null);
            setActions(data.managerActions ?? []);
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

  const fetchHistory = useCallback(
    () =>
      client
        .query<{ regimeHistory: RegimeHistoryPoint[] | null }>({
          query: REGIME_HISTORY,
          variables: { symbol: "XAU_USD", hours: 24 },
          fetchPolicy: "no-cache",
        })
        // The strip is decorative: the state query already surfaces the failure (web: console only).
        .then(({ data }) => setHistory(data.regimeHistory ?? []), () => {}),
    [],
  );

  const refreshAll = useCallback(() => Promise.all([fetchState(), fetchHistory()]), [fetchState, fetchHistory]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);
  usePolling(refreshAll, POLL_MS);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  };

  /* ------------------------------ mutations ------------------------ */

  const setMode = async (mode: MasterMode) => {
    const { data } = await client.mutate<{ SetManagerMode: { Response: string } }>({
      mutation: SET_MANAGER_MODE,
      variables: { masterMode: mode },
      fetchPolicy: "no-cache",
    });
    const message = data?.SetManagerMode?.Response ?? "Failed to change the manager mode";
    if (message !== "Success") throw new Error(message);
    toast.success(`Manager ${mode === "ON" ? "enabled" : "disabled"}`);
    fetchState();
  };

  /** Resolves with the backend's Response; refetches either way, as the web's handleArm. */
  const arm = async (s: ManagedStrategy, armMode: ArmMode): Promise<string> => {
    setArmingId(s.id);
    try {
      const { data } = await client.mutate<{ ArmStrategy: { Response: string } }>({
        mutation: ARM_STRATEGY,
        variables: { managedStrategyId: s.id, armMode },
        fetchPolicy: "no-cache",
      });
      const message = data?.ArmStrategy?.Response ?? "Arm failed";
      if (message === "Success") toast.success(`Armed ${armMode}`);
      // Stay locked until the cards show the new arm mode, so a stale segment can't be tapped again.
      await fetchState();
      return message;
    } finally {
      setArmingId(null);
    }
  };

  const onArm = (s: ManagedStrategy, mode: ArmMode) => {
    if (armingId || mode === s.armMode) return;
    if (mode === "LIVE") {
      // The web disables LIVE for a strategy that is not live-eligible.
      if (!s.liveEligible) return toast.error(PAPER_CEILING_TEXT);
      return setLiveConfirm({ open: true, s });
    }
    // OFF and PAPER apply directly.
    arm(s, mode).then(
      (message) => message !== "Success" && toast.error(message),
      (e) => toast.error(errorMessage(e)),
    );
  };

  /* ------------------------------ render --------------------------- */

  const armed = strategies.filter((s) => s.armMode !== "OFF");
  const target = liveConfirm.s;

  return (
    <>
      <Screen onRefresh={onRefresh} refreshing={refreshing}>
        {loading ? (
          <LoadingCards count={3} />
        ) : loadFailed && !config ? (
          <ErrorState message="Could not reach the strategy manager — retrying every 30 seconds" onRetry={refreshAll} />
        ) : (
          <>
            <MasterCard
              config={config}
              strategies={strategies}
              onToggle={(mode) => setModeConfirm({ open: true, mode })}
              onConfigure={() => setConfigOpen(true)}
            />

            <SectionHeader title={`Managed strategies (${strategies.length})`} />
            {strategies.length === 0 ? (
              <Card>
                <EmptyState icon="sliders" title="No managed strategies configured" />
              </Card>
            ) : (
              <Col gap={space.md}>
                {strategies.map((s) => (
                  <StrategyCard key={s.id} s={s} busy={armingId === s.id} locked={armingId !== null} onArm={onArm} />
                ))}
              </Col>
            )}

            <SectionHeader title="Regime" />
            <RegimeCard regime={regime} history={history} />

            <SectionHeader title="Action log" />
            <ActionLog actions={actions} />

            <Card padded={false}>
              <ListItem icon="cpu" title="Manager Backtest" subtitle="Replay the manager over a past window" onPress={() => router.push("/manager-backtest")} />
            </Card>
          </>
        )}
      </Screen>

      <ConfirmSheet
        visible={modeConfirm.open}
        onClose={() => setModeConfirm((m) => ({ ...m, open: false }))}
        title={`Turn manager ${modeConfirm.mode}?`}
        confirmLabel={modeConfirm.mode === "ON" ? "Turn ON" : "Turn OFF"}
        danger={modeConfirm.mode === "ON"}
        onConfirm={() => setMode(modeConfirm.mode)}
        message={
          <>
            <T tone="secondary">
              {modeConfirm.mode === "ON"
                ? "The manager will start pausing and resuming armed strategies according to their regime policies. Strategies armed OFF are never touched."
                : "The manager will stop managing. Strategies keep their current running state; the regime engine keeps recording snapshots."}
            </T>
            {armed.length > 0 && (
              <Col gap={2}>
                <T v="overline" tone="muted">
                  Armed strategies
                </T>
                {armed.map((s) => (
                  <KV
                    key={s.id}
                    label={`${strategyLabel(s)}${s.userStrategy?.brokerName ? ` · ${s.userStrategy.brokerName}` : ""}`}
                    value={s.armMode}
                    tone={s.armMode === "LIVE" ? "up" : "warn"}
                  />
                ))}
              </Col>
            )}
          </>
        }
      />

      <ConfirmSheet
        visible={liveConfirm.open}
        onClose={() => setLiveConfirm((l) => ({ ...l, open: false }))}
        title={target ? `Arm ${strategyLabel(target)} LIVE?` : "Arm LIVE?"}
        confirmLabel="Arm LIVE"
        danger
        onConfirm={async () => {
          if (!target) return;
          const message = await arm(target, "LIVE");
          if (message !== "Success") throw new Error(message);
        }}
        message={
          target ? (
            <>
              <T tone="secondary">
                {strategyLabel(target)} will trade real orders on {brokerOf(target)} whenever the manager starts it.
              </T>
              <KV label="Broker" value={target.userStrategy?.brokerName || "—"} />
              <KV label="Slot · policy" value={`${target.slot || "—"} · ${target.policyKey || "—"}`} />
              <KV label="Now" value={target.armMode} />
            </>
          ) : (
            ""
          )
        }
      />

      {configOpen && config && (
        <ConfigSheet
          config={config}
          onClose={() => setConfigOpen(false)}
          onSaved={() => {
            setConfigOpen(false);
            fetchState();
          }}
        />
      )}
    </>
  );
}
