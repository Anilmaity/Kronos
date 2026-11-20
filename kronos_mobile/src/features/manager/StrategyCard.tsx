// One managed strategy (the web's strategy card in kronos_frontend/app/(main)/manager/_components/main.tsx).
import React from "react";
import { ActivityIndicator } from "react-native";
import { Badge, Card, Col, Divider, KV, Row, Segmented, Stat, T } from "@/components/ui";
import { space, useTheme } from "@/lib/theme";
import { fmtDateTime, PAPER_CEILING_TEXT, todayPnlText, todayPnlTone, type ArmMode, type ManagedStrategy } from "./helpers";

const ARM_OPTIONS: { label: string; value: ArmMode; tone?: "up" | "down" | "warn" | "accent" }[] = [
  { label: "OFF", value: "OFF" },
  { label: "PAPER", value: "PAPER", tone: "warn" },
  { label: "LIVE", value: "LIVE", tone: "up" },
];

export const strategyLabel = (s: ManagedStrategy) => s.strategyName || s.userStrategy?.name || "—";

/** busy: this card's arm is in flight (spinner). locked: any arm is in flight (all cards disabled). */
export function StrategyCard({ s, busy, locked, onArm }: { s: ManagedStrategy; busy: boolean; locked: boolean; onArm: (s: ManagedStrategy, mode: ArmMode) => void }) {
  const { c } = useTheme();
  const running = s.userStrategy?.isActive;
  return (
    <Card style={{ gap: space.md }}>
      <Row justify="space-between" align="flex-start">
        <Col gap={2} style={{ flex: 1 }}>
          <T v="heading">{strategyLabel(s)}</T>
          <T v="overline" tone="muted">
            {s.slot}
            {s.userStrategy?.brokerName ? ` · ${s.userStrategy.brokerName}` : ""}
          </T>
        </Col>
        <Badge label={running ? "Running" : "Paused"} tone={running ? "up" : "muted"} />
      </Row>

      <Row gap={space.sm}>
        <Col style={{ flex: 1 }}>
          {/* The web disables LIVE for strategies that are not live-eligible (paper ceiling). */}
          <Segmented
            options={s.liveEligible ? ARM_OPTIONS : ARM_OPTIONS.map((o) => (o.value === "LIVE" ? { ...o, disabled: true } : o))}
            value={s.armMode}
            onChange={(m) => onArm(s, m)}
            disabled={locked}
          />
        </Col>
        {busy ? <ActivityIndicator size="small" color={c.accent} /> : null}
      </Row>
      {!s.liveEligible && (
        <Row align="flex-start">
          <Badge label="Paper ceiling" tone="warn" />
          <T v="caption" tone="muted" style={{ flex: 1 }}>
            {PAPER_CEILING_TEXT}
          </T>
        </Row>
      )}

      {/* wrap: three 96 dp stats do not fit a 360 dp phone's card */}
      <Row align="flex-start" gap={space.md} wrap>
        <Stat label="Today P&L" value={todayPnlText(s.todayPnl)} tone={todayPnlTone(s.todayPnl)} />
        <Stat label="Open" value={String(s.openPositions ?? 0)} />
        <Stat label="Desired" value={s.desiredActive ? "Active" : "Paused"} tone={s.desiredActive ? "up" : "muted"} />
      </Row>
      <KV label="Policy" value={s.policyKey || "—"} />

      <Divider />
      <T v="caption" tone="secondary">
        {s.lastReason || "Not evaluated yet"}
      </T>
      <T v="overline" tone="muted">
        Evaluated {fmtDateTime(s.lastEvaluatedAt)}
      </T>
    </Card>
  );
}
