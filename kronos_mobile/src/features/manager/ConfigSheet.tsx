// Manager configuration (the web's "Manager configuration" dialog in
// kronos_frontend/app/(main)/manager/_components/main.tsx): edit, then confirm the change.
// Mount it only while open: the inputs start from the config at open time, like the web's openConfigDialog,
// so a 30 s poll never overwrites what is being typed.
import React, { useState } from "react";
import { Button, ConfirmSheet, Field, KV, Sheet, T } from "@/components/ui";
import { client } from "@/lib/apollo";
import { toast } from "@/lib/toast";
import { UPDATE_MANAGER_CONFIG } from "@/graphql/manager";
import { validateConfig, type ManagerConfig } from "./helpers";

export function ConfigSheet({ config, onClose, onSaved }: { config: ManagerConfig; onClose: () => void; onSaved: () => void }) {
  const [killSwitchInput, setKillSwitchInput] = useState(() => String(Number(config.killSwitchLossUsd)));
  const [maxPosInput, setMaxPosInput] = useState(() => String(config.maxConcurrentPositions));
  const [step, setStep] = useState<"form" | "confirm">("form");
  const v = validateConfig(killSwitchInput, maxPosInput);

  const review = () => {
    if (!v.ok) return toast.error(v.error);
    setStep("confirm");
  };

  const save = async () => {
    if (!v.ok) throw new Error(v.error);
    const { data } = await client.mutate<{ UpdateManagerConfig: { Response: string } }>({
      mutation: UPDATE_MANAGER_CONFIG,
      variables: { killSwitchLossUsd: v.killSwitch, maxConcurrentPositions: v.maxPos },
      fetchPolicy: "no-cache",
    });
    const message = data?.UpdateManagerConfig?.Response ?? "Update failed";
    if (message !== "Success") throw new Error(message);
    toast.success("Manager config updated");
    onSaved();
  };

  return (
    <>
      <Sheet
        visible={step === "form"}
        onClose={onClose}
        title="Manager configuration"
        footer={
          <>
            <Button title="Review change" onPress={review} />
            <Button title="Cancel" variant="ghost" onPress={onClose} />
          </>
        }
      >
        <T tone="secondary">Global guards applied across all managed strategies.</T>
        <Field label="Daily kill-switch loss (USD)" value={killSwitchInput} onChangeText={setKillSwitchInput} keyboardType="numeric" placeholder="150" />
        <Field label="Max concurrent open positions" value={maxPosInput} onChangeText={setMaxPosInput} keyboardType="number-pad" placeholder="3" />
      </Sheet>
      <ConfirmSheet
        visible={step === "confirm"}
        onClose={() => setStep("form")}
        title="Save manager config?"
        confirmLabel="Save"
        danger
        onConfirm={save}
        message={
          v.ok ? (
            <>
              <T tone="secondary">Global guards applied across all managed strategies.</T>
              <KV label="Kill-switch" value={`−$${Number(config.killSwitchLossUsd)} → −$${v.killSwitch} /day`} />
              <KV label="Max concurrent" value={`${config.maxConcurrentPositions} → ${v.maxPos} positions`} />
            </>
          ) : (
            <T tone="down">{v.error}</T>
          )
        }
      />
    </>
  );
}
