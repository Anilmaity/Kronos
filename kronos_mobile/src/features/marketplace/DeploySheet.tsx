// The web's inline deploy form (MarketplaceManager.tsx: account select + multiplier + "Confirm deploy"),
// as a bottom sheet. Deploying goes through ConfirmSheet (AGENTS.md: deploy is a money-moving action).
import React, { useState } from "react";
import { View } from "react-native";
import { useMutation } from "@apollo/client";
import { Badge, Button, Card, ConfirmSheet, Divider, Feather, Field, IconButton, ListItem, Row, Sheet, T } from "@/components/ui";
import { space, useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { DEPLOY_STRATEGY } from "@/graphql/marketplace";
import { accountLabel, parseMultiplier, type MarketAccount, type MarketStrategy } from "./format";

type DeployResult = { AddStrategy: { Response: string | null; UserStrategy: { id: string } | null } | null };

export function DeploySheet({
  strategy,
  accounts,
  onClose,
  onDeployed,
}: {
  strategy: MarketStrategy;
  accounts: MarketAccount[];
  onClose: () => void;
  onDeployed: () => void;
}) {
  const { c } = useTheme();
  const [picked, setPicked] = useState("");
  const [multText, setMultText] = useState("1");
  const [confirm, setConfirm] = useState(false);
  const [deploy] = useMutation<DeployResult>(DEPLOY_STRATEGY);
  const multiplier = parseMultiplier(multText);
  const pickedAccount = accounts.find((a) => a.id === picked);

  const review = () => {
    if (!picked) return toast.error("Pick an account");
    setMultText(String(multiplier));
    setConfirm(true);
  };

  // Same response handling as the web's handleDeploy. A thrown error (network, "Session refreshed, tap
  // again") keeps the confirm sheet open and is toasted by ConfirmSheet.
  const run = async () => {
    const res = await deploy({ variables: { strategyId: strategy.id, userBrokerId: picked, quantity: multiplier } });
    const resp = res.data?.AddStrategy?.Response;
    if (resp === "Success") {
      toast.success("Strategy deployed");
      onDeployed();
    } else toast.error(resp || "Something went wrong");
  };

  return (
    <>
      <Sheet
        visible
        onClose={onClose}
        title={`Deploy ${strategy.name}`}
        footer={
          <>
            <Button title="Deploy" icon="upload-cloud" onPress={review} disabled={accounts.length === 0} />
            <Button title="Cancel" variant="ghost" onPress={onClose} />
          </>
        }
      >
        <T v="label" tone="secondary">
          Account
        </T>
        {accounts.length === 0 ? (
          <T tone="muted">No accounts yet — add one on the Accounts page first.</T>
        ) : (
          <Card padded={false}>
            {accounts.map((a, i) => {
              const already = a.deployedStrategyIds.includes(strategy.id);
              const on = picked === a.id;
              return (
                <React.Fragment key={a.id}>
                  {i > 0 && <Divider />}
                  <ListItem
                    title={accountLabel(a)}
                    onPress={already ? undefined : () => setPicked(a.id)}
                    chevron={false}
                    right={
                      already ? (
                        <Badge label="Deployed" />
                      ) : (
                        <Feather name={on ? "check-circle" : "circle"} size={20} color={on ? c.accent : c.text3} />
                      )
                    }
                  />
                </React.Fragment>
              );
            })}
          </Card>
        )}
        <Row align="flex-end" gap={space.xs}>
          <IconButton icon="minus" label="Decrease multiplier" onPress={() => setMultText(String(Math.max(1, multiplier - 1)))} disabled={multiplier <= 1} />
          <View style={{ flex: 1 }}>
            <Field
              label="Multiplier"
              value={multText}
              onChangeText={setMultText}
              onBlur={() => setMultText(String(multiplier))}
              keyboardType="number-pad"
              hint="Position-size multiplier for future entries (minimum 1)"
            />
          </View>
          <IconButton icon="plus" label="Increase multiplier" onPress={() => setMultText(String(multiplier + 1))} />
        </Row>
      </Sheet>
      <ConfirmSheet
        visible={confirm}
        onClose={() => setConfirm(false)}
        title="Deploy strategy?"
        confirmLabel="Deploy"
        onConfirm={run}
        message={`${strategy.name} → ${pickedAccount ? accountLabel(pickedAccount) : ""}, multiplier ${multiplier}x. It is created active.`}
      />
    </>
  );
}
