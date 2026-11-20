// New run form (port of kronos_frontend/app/(main)/manager-backtest/_components/NewRunCard.tsx) as a
// bottom sheet. Stays mounted so the dates and advanced knobs survive closing it, like the web card.
import React, { useState } from "react";
import { View } from "react-native";
import { Button, Col, DateField, Field, Row, Sheet, SwitchRow, T } from "@/components/ui";
import { space } from "@/lib/theme";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { RUN_MANAGER_BACKTEST } from "@/graphql/managerBacktest";
import { fromDateKey, PLACEHOLDERS, runVariables, toDateKey, type RunForm } from "./helpers";

const EMPTY: RunForm = {
  periodStart: "",
  periodEnd: "",
  label: "",
  spreadPts: "",
  slippagePts: "",
  lots: "",
  killSwitchUsd: "",
  maxConcurrent: "",
  regimeCadenceMin: "",
  includeUngated: false,
};

const ADVANCED: { key: keyof typeof PLACEHOLDERS; label: string }[] = [
  { key: "spreadPts", label: "Spread (pts)" },
  { key: "slippagePts", label: "Slippage (pts)" },
  { key: "lots", label: "Lots" },
  { key: "killSwitchUsd", label: "Kill-switch ($)" },
  { key: "maxConcurrent", label: "Max concurrent" },
  { key: "regimeCadenceMin", label: "Cadence (min)" },
];

function DateInput({ label, value, onChange, today }: { label: string; value: string; onChange: (v: string) => void; today: Date }) {
  return (
    <Col gap={6} style={{ flex: 1 }}>
      <T v="label" tone="secondary">
        {label}
      </T>
      <DateField value={fromDateKey(value) ?? today} maximumDate={today} label={value || "Pick a date"} onChange={(d) => onChange(toDateKey(d))} />
    </Col>
  );
}

export function NewRunSheet({ visible, onClose, onQueued }: { visible: boolean; onClose: () => void; onQueued: () => void }) {
  const [form, setForm] = useState<RunForm>(EMPTY);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [today] = useState(() => new Date());
  const set = <K extends keyof RunForm>(k: K, v: RunForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const handleRun = async () => {
    if (submitting) return;
    setInlineError(null);
    const r = runVariables(form);
    if (!r.ok) return setInlineError(r.error);
    setSubmitting(true);
    try {
      const { data } = await client.mutate<{ runManagerBacktest: { ok: boolean; runId: string | null; error: string | null } }>({
        mutation: RUN_MANAGER_BACKTEST,
        variables: r.variables,
        fetchPolicy: "no-cache",
      });
      const res = data?.runManagerBacktest;
      if (res?.ok) {
        toast.success("Backtest queued");
        set("label", "");
        onQueued();
        onClose();
      } else {
        setInlineError(res?.error ?? "Failed to queue backtest");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={submitting ? () => {} : onClose}
      title="New run"
      footer={<Button title={submitting ? "Queueing..." : "Run backtest"} icon="play" loading={submitting} onPress={handleRun} />}
    >
      <Row align="flex-start" gap={space.md}>
        <DateInput label="From" value={form.periodStart} onChange={(v) => set("periodStart", v)} today={today} />
        <DateInput label="To" value={form.periodEnd} onChange={(v) => set("periodEnd", v)} today={today} />
      </Row>
      <Field label="Label (optional)" value={form.label} onChangeText={(v) => set("label", v)} placeholder="audit_<from>_<to>" autoCapitalize="none" />

      <Button
        title={showAdvanced ? "Hide advanced" : "Advanced"}
        variant="ghost"
        icon={showAdvanced ? "chevron-up" : "chevron-down"}
        onPress={() => setShowAdvanced((v) => !v)}
        style={{ alignSelf: "flex-start" }}
      />
      {showAdvanced && (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
            {ADVANCED.map((a) => (
              <Field
                key={a.key}
                label={a.label}
                value={form[a.key]}
                onChangeText={(v) => set(a.key, v)}
                placeholder={PLACEHOLDERS[a.key]}
                keyboardType="numeric"
                style={{ flexBasis: "46%", flexGrow: 1 }}
              />
            ))}
          </View>
          <SwitchRow label="Ungated arm" sub="Also replay without the manager's gates" value={form.includeUngated} onChange={(v) => set("includeUngated", v)} />
        </>
      )}

      {inlineError ? <T tone="down">{inlineError}</T> : null}
    </Sheet>
  );
}
