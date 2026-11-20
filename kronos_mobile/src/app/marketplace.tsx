// Port of kronos_frontend/app/(main)/marketplace/_components/MarketplaceManager.tsx: active strategies,
// each deployable to one of the user's accounts (accounts that already run it are marked "Deployed").
import React, { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { NetworkStatus, useQuery } from "@apollo/client";
import { Button, Card, EmptyState, ErrorState, LoadingCards, Screen, T } from "@/components/ui";
import { space, useTheme } from "@/lib/theme";
import { errorMessage } from "@/lib/toast";
import { GET_ACCOUNTS_WITH_DEPLOYMENTS, GET_MARKETPLACE } from "@/graphql/marketplace";
import { activeStrategies, capitalLine, toAccounts, type Broker, type MarketStrategy } from "@/features/marketplace/format";
import { DeploySheet } from "@/features/marketplace/DeploySheet";

export default function Marketplace() {
  const { c } = useTheme();
  // fetchPolicy "no-cache" as on the web: keeps these partial UserBroker/UserStrategy shapes out of the shared
  // Apollo cache that other screens' getuserdata queries read and write.
  const sq = useQuery<{ allStrategy: MarketStrategy[] | null }>(GET_MARKETPLACE, { fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true });
  const aq = useQuery<{ getuserdata: { userbrokers: Broker[] | null } | null }>(GET_ACCOUNTS_WITH_DEPLOYMENTS, {
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });
  const [deployFor, setDeployFor] = useState<MarketStrategy | null>(null);

  const strategies = activeStrategies(sq.data?.allStrategy);
  const accounts = toAccounts(aq.data?.getuserdata?.userbrokers);
  const error = sq.error ?? aq.error;
  const firstLoad = (sq.loading && !sq.data) || (aq.loading && !aq.data);
  const refreshing = sq.networkStatus === NetworkStatus.refetch || aq.networkStatus === NetworkStatus.refetch;
  const refresh = () => {
    sq.refetch().catch(() => {});
    aq.refetch().catch(() => {});
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <T v="caption" tone="muted">
        Deployable strategies
      </T>
      <Card style={{ borderLeftWidth: 3, borderLeftColor: c.accent }}>
        <T v="caption" tone="secondary">
          Deployed strategies trade on the configured runner account until per-account trading is enabled. The account you
          choose here records the deployment but does not yet route trades.
        </T>
      </Card>

      {firstLoad ? (
        <LoadingCards />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={refresh} />
      ) : (
        <>
          {accounts.length === 0 && (
            <Card style={{ gap: space.md }}>
              <T tone="muted">No accounts yet — add one on the Accounts page first.</T>
              <Button title="Open Accounts" variant="secondary" icon="briefcase" onPress={() => router.push("/accounts")} />
            </Card>
          )}
          {strategies.length === 0 ? (
            <EmptyState icon="shopping-bag" title="No strategies available." />
          ) : (
            strategies.map((s) => (
              <Card key={s.id}>
                <T v="heading">{s.name}</T>
                <T tone="secondary">{s.description || "—"}</T>
                <T v="caption" tone="muted" num>
                  {capitalLine(s)}
                </T>
                <View style={{ marginTop: space.xs }}>
                  <Button title="Deploy" icon="upload-cloud" onPress={() => setDeployFor(s)} />
                </View>
              </Card>
            ))
          )}
        </>
      )}

      {deployFor && (
        <DeploySheet
          strategy={deployFor}
          accounts={accounts}
          onClose={() => setDeployFor(null)}
          onDeployed={() => {
            setDeployFor(null);
            aq.refetch().catch(() => {});
          }}
        />
      )}
    </Screen>
  );
}
