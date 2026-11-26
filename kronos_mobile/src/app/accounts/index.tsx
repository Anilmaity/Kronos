// Accounts list: port of kronos_frontend/app/(main)/accounts/_components/AccountsManager.tsx.
// Every MetaAPI broker account as a card (label, account id, masked token), tap for analytics,
// add/edit in a sheet, delete behind a confirmation that names the account.
import React, { useState } from "react";
import { router, Stack } from "expo-router";
import { useQuery } from "@apollo/client";
import {
  Badge,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  ErrorState,
  Feather,
  IconButton,
  LoadingCards,
  Row,
  Screen,
  T,
} from "@/components/ui";
import { client } from "@/lib/apollo";
import { space, useTheme } from "@/lib/theme";
import { errorMessage, toast } from "@/lib/toast";
import { DELETE_USER_BROKER, GET_ACCOUNTS, SET_ACCOUNT_ACTIVE, type Account } from "@/graphql/accounts";
import { AccountFormSheet } from "@/features/accounts/AccountFormSheet";
import { tokenLabel } from "@/features/accounts/format";

export default function AccountsScreen() {
  const { c } = useTheme();
  const q = useQuery<{ getuserdata: { userbrokers: Account[] | null } | null }>(GET_ACCOUNTS, {
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });
  const accounts = q.data ? (q.data.getuserdata?.userbrokers ?? []) : null;
  const error = q.error ? errorMessage(q.error) : null;
  // A failed reload surfaces through q.error; nothing to catch here.
  const load = () => q.refetch().catch(() => {});
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState<Account | "new" | null>(null);
  const [toDelete, setToDelete] = useState<Account | null>(null);
  const [toEnable, setToEnable] = useState<Account | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  // Web: window.confirm, then DeleteUserBroker; "Success" reloads, anything else is shown as an error.
  const confirmDelete = async () => {
    if (!toDelete) return;
    const res = await client.mutate({ mutation: DELETE_USER_BROKER, variables: { brokerId: toDelete.id }, fetchPolicy: "no-cache" });
    const r = res.data?.DeleteUserBroker?.Response;
    if (r === "Success") toast.success("Account deleted");
    else toast.error(r ?? "Delete failed");
    load();
  };

  // Disabled = no new trades on the account (engine + copy-trader); open trades are still managed.
  // Disabling is the safe direction and runs at once; enabling resumes trading, so it is confirmed.
  const setActive = async (a: Account, isActive: boolean) => {
    setToggling(a.id);
    try {
      const res = await client.mutate({ mutation: SET_ACCOUNT_ACTIVE, variables: { id: a.id, isActive }, fetchPolicy: "no-cache" });
      const r = res.data?.UpdateAccount?.Response;
      if (r === "Success") toast.success(isActive ? "Account enabled" : "Account disabled: no new trades");
      else toast.error(r ?? "Update failed");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setToggling(null);
      load();
    }
  };

  let body: React.ReactNode;
  if (accounts === null) body = error ? <ErrorState message={error} onRetry={load} /> : <LoadingCards count={3} />;
  else if (accounts.length === 0)
    body = (
      <>
        <EmptyState icon="briefcase" title="No accounts yet." message="MetaAPI broker accounts you add appear here." />
        <Button title="Add account" icon="plus" onPress={() => setForm("new")} />
      </>
    );
  else
    body = accounts.map((a) => (
      <Card key={a.id} onPress={() => router.push({ pathname: "/accounts/[id]", params: { id: a.id } })}>
        <Row justify="space-between">
          <T v="heading" style={{ flex: 1 }} numberOfLines={1}>
            {a.label || "(no label)"}
          </T>
          {a.isActive === false ? <Badge label="disabled" tone="down" /> : null}
          <Feather name="chevron-right" size={18} color={c.text3} />
        </Row>
        {/* Not selectable: on Android selectable text swallows the card's tap. */}
        <T v="caption" tone="muted">
          {a.metaAccountId}
        </T>
        <Row gap={6}>
          <Feather name="key" size={12} color={c.text3} />
          <T v="caption" tone="secondary" num>
            {tokenLabel(a)}
          </T>
        </Row>
        <Row gap={space.sm} style={{ marginTop: space.xs }}>
          <Button
            small
            variant="secondary"
            icon="bar-chart-2"
            title="Analytics"
            onPress={() => router.push({ pathname: "/accounts/[id]", params: { id: a.id } })}
          />
          <Button
            small
            variant="secondary"
            icon={a.isActive === false ? "play" : "pause"}
            title={a.isActive === false ? "Enable" : "Disable"}
            loading={toggling === a.id}
            onPress={() => (a.isActive === false ? setToEnable(a) : setActive(a, false))}
          />
          <Button small variant="secondary" icon="edit-2" title="Edit" onPress={() => setForm(a)} />
          <Button small variant="ghost" icon="trash-2" title="Delete" onPress={() => setToDelete(a)} style={{ marginLeft: "auto" }} />
        </Row>
      </Card>
    ));

  return (
    <>
      <Stack.Screen options={{ headerRight: () => <IconButton icon="plus" label="Add account" tone="accent" onPress={() => setForm("new")} /> }} />
      <Screen refreshing={refreshing} onRefresh={onRefresh}>
        <T tone="muted">MetaAPI broker accounts</T>
        {accounts !== null && error ? <ErrorState message={error} onRetry={load} /> : null}
        {body}
      </Screen>
      <AccountFormSheet target={form} onClose={() => setForm(null)} onSaved={load} />
      <ConfirmSheet
        visible={toEnable !== null}
        onClose={() => setToEnable(null)}
        title="Enable account?"
        confirmLabel="Enable account"
        onConfirm={async () => {
          if (toEnable) await setActive(toEnable, true);
        }}
        message={
          toEnable ? (
            <T tone="secondary">
              Enable <T style={{ fontWeight: "700" }}>{toEnable.label || "(no label)"}</T> ({toEnable.metaAccountId})? Strategies deployed on
              it will place new trades again.
            </T>
          ) : (
            ""
          )
        }
      />
      <ConfirmSheet
        visible={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Delete account?"
        danger
        confirmLabel="Delete account"
        onConfirm={confirmDelete}
        message={
          toDelete ? (
            <T tone="secondary">
              Delete <T style={{ fontWeight: "700" }}>{toDelete.label || "(no label)"}</T> ({toDelete.metaAccountId})? This also deletes every
              strategy deployed on it, with their positions and orders. This cannot be undone.
            </T>
          ) : (
            ""
          )
        }
      />
    </>
  );
}
