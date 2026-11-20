// Master switch + risk state, the top of the Manager tab. The web's master bar
// (kronos_frontend/app/(main)/manager/_components/main.tsx) plus the soft brake and LIVE totals.
import React from "react";
import { Switch, View } from "react-native";
import { Badge, Button, Card, Col, Divider, Row, Stat, T } from "@/components/ui";
import { space, useTheme } from "@/lib/theme";
import {
  formatCapital,
  killSwitchText,
  killSwitchTripped,
  liveTotals,
  parseJson,
  softBrakeUsd,
  todayPnlTone,
  type ManagedStrategy,
  type ManagerConfig,
  type MasterMode,
} from "./helpers";

export function MasterCard({
  config,
  strategies,
  onToggle,
  onConfigure,
}: {
  config: ManagerConfig | null;
  strategies: ManagedStrategy[];
  onToggle: (mode: MasterMode) => void;
  onConfigure: () => void;
}) {
  const { c } = useTheme();
  const managerOn = config?.masterMode === "ON";
  const state = parseJson(config?.state);
  const tripped = killSwitchTripped(state);
  const brake = softBrakeUsd(state);
  const live = liveTotals(strategies);
  const max = config?.maxConcurrentPositions;

  return (
    <Card style={{ gap: space.md }}>
      <Row justify="space-between">
        <Col gap={2} style={{ flex: 1 }}>
          <T v="title" tone={managerOn ? "up" : "muted"}>
            Manager {managerOn ? "ON" : "OFF"}
          </T>
          <T v="caption" tone="muted">
            {managerOn ? "Gating armed strategies by regime" : "Observing only — flips nothing"}
          </T>
        </Col>
        <Switch
          value={managerOn}
          onValueChange={(v) => onToggle(v ? "ON" : "OFF")}
          disabled={!config}
          accessibilityLabel="Manager master switch"
          trackColor={{ true: c.up, false: c.surface2 }}
          thumbColor={c.onAccent}
          style={{ transform: [{ scale: 1.15 }] }}
        />
      </Row>

      <View>
        <Badge label={tripped ? "KILL-SWITCH TRIPPED" : "Nominal"} tone={tripped ? "down" : "up"} />
      </View>

      <Divider />

      <Row wrap gap={space.md} align="flex-start">
        <Stat label="Kill-switch" value={killSwitchText(config)} />
        <Stat label="Soft brake" value={brake != null ? `−$${brake.toFixed(0)}/day` : "Off"} tone={brake != null ? "primary" : "muted"} />
      </Row>
      <Row wrap gap={space.md} align="flex-start">
        <Stat
          label="Open · LIVE"
          value={`${live.open} / ${max ?? "—"}`}
          tone={max != null && live.open >= max ? "warn" : "primary"}
          sub={`${max ?? "—"} positions max`}
        />
        <Stat
          label="Today P&L · LIVE"
          value={formatCapital(Number(live.pnl.toFixed(2)))}
          tone={todayPnlTone(live.pnl)}
          sub={`${live.count} LIVE ${live.count === 1 ? "strategy" : "strategies"}`}
        />
      </Row>

      <Button title="Configure" variant="secondary" icon="sliders" onPress={onConfigure} disabled={!config} />
    </Card>
  );
}
