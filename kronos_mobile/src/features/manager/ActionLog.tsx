// Manager action log (the web's "Action log" table in kronos_frontend/app/(main)/manager/_components/main.tsx),
// as rows in a card. The newest 10 show first; the rest behind "Show all".
import React, { useState } from "react";
import { View } from "react-native";
import { Badge, Button, Card, Divider, EmptyState, Row, T } from "@/components/ui";
import { space } from "@/lib/theme";
import { actionTone, fmtDateTime, type ManagerAction } from "./helpers";

const FIRST = 10;

export function ActionLog({ actions }: { actions: ManagerAction[] }) {
  const [all, setAll] = useState(false);
  if (actions.length === 0) {
    return (
      <Card>
        <EmptyState icon="list" title="No manager actions recorded yet" />
      </Card>
    );
  }
  const shown = all ? actions : actions.slice(0, FIRST);
  return (
    <Card padded={false} style={{ gap: 0 }}>
      {shown.map((a, i) => (
        <View key={a.id}>
          {i > 0 && <Divider />}
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, gap: 4 }}>
            <Row justify="space-between">
              <Row style={{ flex: 1 }}>
                <Badge label={a.action.replace("_", " ")} tone={actionTone(a.action)} />
                <T style={{ fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>
                  {a.managedStrategy ? a.managedStrategy.strategyName || a.managedStrategy.slot : "—"}
                </T>
              </Row>
              <T v="caption" tone="muted" num>
                {fmtDateTime(a.createdAt)}
              </T>
            </Row>
            <T v="caption" tone="secondary">
              {a.reason || "—"}
            </T>
          </View>
        </View>
      ))}
      {actions.length > FIRST && (
        <>
          <Divider />
          <Button title={all ? "Show fewer" : `Show all ${actions.length}`} variant="ghost" onPress={() => setAll((v) => !v)} />
        </>
      )}
    </Card>
  );
}
