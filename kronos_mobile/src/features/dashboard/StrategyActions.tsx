// Every action of the web strategy row menu and expanded box (StrategyTableRow.tsx / StrategyBox.tsx),
// as one action sheet per strategy. Pause and copy-trade Remove run at once; everything that can start
// trading, move money or lose data goes through ConfirmSheet.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { ConfirmSheet, Divider, ListItem, Sheet, T, type IconName } from "@/components/ui";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { radius, space, TOUCH, useTheme } from "@/lib/theme";
import {
  ARCHIVE_STRATEGY,
  CHANGE_STRATEGY_STATUS,
  DELETE_USER_STRATEGY,
  EXIT_STRATEGY,
  SET_USER_STRATEGY_MULTIPLIER,
} from "@/graphql/dashboard";
import { PriceSheet, RiskSheet } from "@/features/copytrade/CopyTradeSheets";
import { riskFromRow } from "@/features/copytrade/risk";
import { MULTIPLIERS, brokerLabel, exitThenDelete, strategyDataParams, type Broker, type UserStrategy } from "./model";

export type Panel = null | "menu" | "multiplier" | "price" | "risk";
type Confirm = { title: string; message: string; label: string; danger?: boolean; run: () => Promise<unknown> };

type Props = {
  us: UserStrategy;
  broker: Broker;
  copyTrade: boolean;
  panel: Panel;
  setPanel: (p: Panel) => void;
  onChanged: () => void;
  onRemove: () => void;
};

export function StrategyActions({ us, broker, copyTrade, panel, setPanel, onChanged, onRemove }: Props) {
  const { c } = useTheme();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pausing, setPausing] = useState(false);
  const accountName = brokerLabel(broker);
  const title = copyTrade ? accountName : us.name;
  const sizeLabel = copyTrade ? "Price" : "Multiplier";
  const equity = broker.ddEquity ? Number(broker.ddEquity) : null;

  const ask = (next: Confirm) => {
    setPanel(null);
    setConfirm(next);
    setConfirmOpen(true);
  };

  const setStatus = async (status: boolean) => {
    const { data } = await client.mutate({
      mutation: CHANGE_STRATEGY_STATUS,
      variables: { userStrategyId: us.id, status },
      fetchPolicy: "no-cache",
    });
    if (data?.ChangeStrategyStatus?.Response === "Success") {
      toast.success("Success in Toggle Strategy");
      onChanged();
    } else toast.error("Something went wrong in Toggle Strategy");
  };

  // Pausing stops new entries, so it needs no confirmation (AGENTS.md); it still never fires twice.
  const pause = async () => {
    setPanel(null); // the menu closes on the first tap, so it cannot be tapped twice
    if (pausing) return;
    setPausing(true);
    try {
      await setStatus(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPausing(false);
    }
  };

  const setMultiplier = async (m: number) => {
    const { data } = await client.mutate({
      mutation: SET_USER_STRATEGY_MULTIPLIER,
      variables: { userStrategyId: us.id, multiplier: m },
      fetchPolicy: "no-cache",
    });
    if (data?.SetUserStrategyMultiplier?.Response === "Success") {
      toast.success(`${sizeLabel} Changed Successfully`);
      onChanged();
    } else toast.error(`Something went wrong in changing ${sizeLabel.toLowerCase()}`);
  };

  /** Resolves to the backend's Ok (false when any position's exit request failed). */
  const exit = async (): Promise<boolean> => {
    const { data } = await client.mutate({
      mutation: EXIT_STRATEGY,
      variables: { strategyId: us.id, brokerCredId: broker.id },
      fetchPolicy: "no-cache",
    });
    const { Response, Ok } = data?.ExitStrategy ?? {};
    if (Ok) toast.success(Response);
    else toast.error(Response ?? "Something went wrong");
    onChanged();
    return Boolean(Ok);
  };

  const del = async () => {
    const { data } = await client.mutate({ mutation: DELETE_USER_STRATEGY, variables: { id: us.id }, fetchPolicy: "no-cache" });
    if (data?.DeleteUserStrategy?.Response === "Strategy Deleted Successfully") {
      toast.success("Strategy Deleted Successfully");
      onChanged();
    } else toast.error("Something went wrong in delete strategy");
  };

  const remove = async () => {
    if ((await exitThenDelete(us.isActive, exit, del)) === "exitFailed") toast.error("Strategy not deleted: the exit failed");
  };

  const archive = async () => {
    const { data } = await client.mutate({ mutation: ARCHIVE_STRATEGY, variables: { userStrategyId: us.id }, fetchPolicy: "no-cache" });
    const message = data?.ArchiveStrategy?.Response;
    if (message === "Success") {
      toast.success("Strategy Archived");
      onChanged();
    } else toast.error(message ?? "Something went wrong");
  };

  const items: { icon: IconName; title: string; subtitle?: string; onPress: () => void }[] = [
    us.isActive
      ? { icon: "pause-circle", title: "Pause Strategy", subtitle: "Stops new entries", onPress: pause }
      : {
          icon: "play-circle",
          title: "Resume Strategy",
          subtitle: "Lets it take new trades again",
          onPress: () =>
            ask({ title: "Resume strategy?", message: `${title} will start taking new trades again.`, label: "Resume", run: () => setStatus(true) }),
        },
    ...(copyTrade
      ? [
          { icon: "tag" as const, title: "Price", subtitle: "Fixed lot per signal", onPress: () => setPanel("price") },
          { icon: "shield" as const, title: "Stop Loss & Drawdown", onPress: () => setPanel("risk") },
          {
            icon: "eye-off" as const,
            title: "Remove",
            subtitle: "Hide this row on this phone (nothing is deleted)",
            onPress: () => {
              setPanel(null);
              onRemove();
            },
          },
        ]
      : [
          { icon: "layers" as const, title: "Multiplier", subtitle: `Now ${us.multiplyer}x`, onPress: () => setPanel("multiplier") },
          ...(["backtest", "paper"] as const).map((view) => ({
            icon: (view === "backtest" ? "bar-chart-2" : "file-text") as IconName,
            title: view === "backtest" ? "View backtest data" : "View paper trade data",
            onPress: () => {
              setPanel(null);
              router.push({ pathname: "/strategy-data", params: strategyDataParams(us.id, view, us.name) });
            },
          })),
          {
            icon: "log-out" as const,
            title: "Exit Strategy",
            subtitle: "Close all open positions",
            onPress: () =>
              ask({
                title: "Do you want to Exit?",
                message: "This action cannot be undone. This will exit all the position from the strategy.",
                label: "Exit",
                danger: true,
                run: exit,
              }),
          },
          {
            icon: "trash-2" as const,
            title: "Delete Strategy",
            onPress: () =>
              ask({
                title: "Do you want to Delete?",
                message:
                  "This action cannot be undone. This will exit all the position from the strategy if active and will remove all the previous and this data from database and unsubscribe this strategy.",
                label: "Delete",
                danger: true,
                run: remove,
              }),
          },
          {
            icon: "archive" as const,
            title: "Archive Strategy",
            subtitle: "Stops it and hides it from the dashboard",
            onPress: () =>
              ask({
                title: "Archive strategy?",
                message: `${title} will be stopped and hidden from the dashboard (restore it from Archive). Not possible while a position is open.`,
                label: "Archive",
                run: archive,
              }),
          },
        ]),
  ];

  return (
    <>
      <Sheet visible={panel === "menu"} onClose={() => setPanel(null)} title={title}>
        <View style={{ marginHorizontal: -space.lg }}>
          {items.map((it, i) => (
            <React.Fragment key={it.title}>
              {i > 0 && <Divider style={{ marginLeft: 64 }} />}
              <ListItem icon={it.icon} title={it.title} subtitle={it.subtitle} onPress={it.onPress} chevron={false} />
            </React.Fragment>
          ))}
        </View>
      </Sheet>

      <Sheet visible={panel === "multiplier"} onClose={() => setPanel(null)} title={`Multiplier — ${us.name}`}>
        <T tone="secondary">Position-size multiplier for future entries. Now {us.multiplyer}x.</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {MULTIPLIERS.map((m) => {
            const on = m === Number(us.multiplyer);
            return (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() =>
                  on
                    ? setPanel(null)
                    : ask({ title: `Set multiplier to ${m}x?`, message: `${us.name}: future entries are sized ${m}x (now ${us.multiplyer}x).`, label: `Set ${m}x`, run: () => setMultiplier(m) })
                }
                style={{ width: 56, height: TOUCH, borderRadius: radius.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.bg }}
              >
                <T num style={{ fontWeight: "700", color: on ? c.accent : c.text1 }}>{m}x</T>
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      {copyTrade && (
        <>
          <PriceSheet
            open={panel === "price"}
            onClose={() => setPanel(null)}
            userStrategyId={us.id}
            accountName={accountName}
            currentLot={us.lotSize}
            onSaved={onChanged}
          />
          <RiskSheet
            open={panel === "risk"}
            onClose={() => setPanel(null)}
            userStrategyId={us.id}
            accountName={accountName}
            initial={riskFromRow(us, broker)}
            equity={equity}
            onSaved={onChanged}
          />
        </>
      )}

      <ConfirmSheet
        visible={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.label}
        danger={confirm?.danger}
        onConfirm={() => confirm?.run()}
      />
    </>
  );
}
