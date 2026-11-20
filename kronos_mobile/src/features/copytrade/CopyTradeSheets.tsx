// Phone versions of kronos_frontend/app/(main)/dashboard/_components/CopyTradeDialogs.tsx:
//   AddCopyTradeSheet — "Add Data": put another broker account on the tab
//   PriceSheet        — change an account's fixed lot ("Price")
//   RiskSheet         — Trade SL + the account's Daily / Max drawdown
// Each form ends in a ConfirmSheet (copy-trade lot/risk changes move money). A rejected save
// (Ok: false) shows the backend's message and returns to the form with the input kept.
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Col, ConfirmSheet, ErrorState, Feather, Field, KV, Sheet, Skeleton, T } from "@/components/ui";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { radius, space, TOUCH, useTheme } from "@/lib/theme";
import {
  ADD_COPY_TRADE_ACCOUNT,
  GET_COPY_TRADE_ACCOUNT_OPTIONS,
  GET_COPY_TRADE_EQUITY,
  SET_COPY_TRADE_LOT,
  UPDATE_COPY_TRADE_RISK,
} from "@/graphql/copyTrade";
import {
  LOT_HELP,
  availableBrokers,
  brokerName,
  brokerOptionNote,
  emptyRisk,
  equityLine,
  lotError,
  lotPrefill,
  riskError,
  riskVariables,
  usableBroker,
  type BrokerOption,
  type RiskForm,
} from "./risk";
import { SOURCE_STRATEGY_IDS, SOURCE_TITLE, type StrategySource } from "./sources";

type Step = "form" | "confirm";

/** Polls an account's equity every 3 s while `active` (the copy-trader refreshes it every 3 s). */
export function useLiveEquity(userBrokerId: string | undefined, active: boolean) {
  const [state, setState] = useState<{ id?: string; equity: number | null }>({ equity: null });

  const load = useCallback(() => {
    if (!userBrokerId) return;
    return client.query({ query: GET_COPY_TRADE_EQUITY, fetchPolicy: "no-cache" }).then(({ data }) => {
      const b = (data?.getuserdata?.userbrokers ?? []).find((x: { id: string }) => x.id === userBrokerId);
      setState({ id: userBrokerId, equity: b?.ddEquity ? Number(b.ddEquity) : null });
    });
  }, [userBrokerId]);

  useEffect(() => {
    if (active) load()?.catch(() => {});
  }, [active, load]);
  usePolling(load, active && userBrokerId ? 3000 : null);
  // Only the selected account's reading counts (a reply for a previous pick is ignored).
  return active && state.id === userBrokerId ? state.equity : null;
}

const decimal = { keyboardType: "decimal-pad" as const, inputMode: "decimal" as const };

function RiskFields({ form, setForm, equity = null }: { form: RiskForm; setForm: (f: RiskForm) => void; equity?: number | null }) {
  const set = (key: keyof RiskForm) => (v: string) => setForm({ ...form, [key]: v });
  const line = (amount: string) => {
    const s = equityLine(equity, amount);
    return s ? (
      <T v="caption" tone="up" num>
        {s}
      </T>
    ) : null;
  };
  return (
    <Col gap={space.md}>
      <Field label="Trade SL (USD)" placeholder="Channel SL" value={form.tradeSl} onChangeText={set("tradeSl")} {...decimal}
        hint="Total loss allowed for one signal, split across its legs. Empty = channel's SL." />
      <Field label="Max SL per trade (USD)" placeholder="90" value={form.maxSl} onChangeText={set("maxSl")} {...decimal}
        hint="No single trade risks more (also caps the channel's SL). A stopped trade re-enters until its share is used." />
      <Col gap={4}>
        <Field label="Daily drawdown (USD)" placeholder="Optional, e.g. 230" value={form.dailyAmount} onChangeText={set("dailyAmount")} {...decimal}
          hint="Most the account may lose today. Equity at (today's equity − this) closes every trade; resets each broker day." />
        {line(form.dailyAmount)}
      </Col>
      <Col gap={4}>
        <Field label="Max drawdown (USD)" placeholder="Optional, e.g. 480" value={form.maxAmount} onChangeText={set("maxAmount")} {...decimal}
          hint="Equity at (equity − this) closes every trade; the floor is reset from equity each broker day." />
        {line(form.maxAmount)}
      </Col>
    </Col>
  );
}

const usd = (v: number | null) => (v === null ? null : `$${v}`);

/** What the confirmation lists for a stop-loss / drawdown save. */
function RiskSummary({ form }: { form: RiskForm }) {
  const v = riskVariables(form);
  return (
    <Col gap={2}>
      <KV label="Trade SL" value={usd(v.tradeSlUsd) ?? "Channel SL"} />
      <KV label="Max SL per trade" value={usd(v.maxSlPerTradeUsd) ?? "—"} />
      <KV label="Daily drawdown" value={usd(v.dailyDdOffset) ?? "Off"} />
      <KV label="Max drawdown" value={usd(v.maxDdOffset) ?? "Off"} />
    </Col>
  );
}

function FormFooter({ title, disabled, onNext, onCancel }: { title: string; disabled: boolean; onNext: () => void; onCancel: () => void }) {
  return (
    <>
      <Button title={title} disabled={disabled} onPress={onNext} />
      <Button title="Cancel" variant="ghost" onPress={onCancel} />
    </>
  );
}

type AddProps = { open: boolean; onClose: () => void; source: StrategySource; nextNumber: number; onAdded: () => void };

// The forms mount while open, so every opening starts from a fresh form (the web resets on open).
export const AddCopyTradeSheet = (p: AddProps) => (p.open ? <AddForm {...p} /> : null);
export const PriceSheet = (p: PriceProps) => (p.open ? <PriceForm {...p} /> : null);
export const RiskSheet = (p: RiskProps) => (p.open ? <RiskFormSheet {...p} /> : null);

function AddForm({ open, onClose, source, nextNumber, onAdded }: AddProps) {
  const { c } = useTheme();
  const [step, setStep] = useState<Step>("form");
  const [brokers, setBrokers] = useState<BrokerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [brokerId, setBrokerId] = useState("");
  const [lot, setLot] = useState("0.1");
  const [risk, setRisk] = useState<RiskForm>(emptyRisk);

  const fetchBrokers = useCallback(
    () =>
      client
        .query({ query: GET_COPY_TRADE_ACCOUNT_OPTIONS, fetchPolicy: "no-cache" })
        .then(({ data }) => setBrokers(data?.getuserdata?.userbrokers ?? []))
        .catch((e) => setLoadError(errorMessage(e)))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    fetchBrokers();
  }, [fetchBrokers]);
  const retryBrokers = () => {
    setLoading(true);
    setLoadError(null);
    fetchBrokers();
  };

  // Hide accounts already on this tab.
  const available = availableBrokers(brokers, SOURCE_STRATEGY_IDS[source]);
  const selected = brokers.find((b) => b.id === brokerId);
  const liveEquity = useLiveEquity(brokerId || undefined, open);
  const equity = liveEquity ?? (selected?.ddEquity ? Number(selected.ddEquity) : null);
  const err = lotError(lot);
  const rErr = riskError(risk, equity);
  const canSave = Boolean(brokerId) && !err && !rErr;

  const save = async () => {
    const { data } = await client.mutate({
      mutation: ADD_COPY_TRADE_ACCOUNT,
      variables: { source, userBrokerId: brokerId, lotSize: Number(lot), ...riskVariables(risk) },
      fetchPolicy: "no-cache",
    });
    const res = data?.AddCopyTradeAccount;
    if (res?.Ok) {
      toast.success("Account added — it trades from the next signal");
      onClose();
      onAdded();
    } else {
      toast.error(res?.Response ?? "Something went wrong");
      setStep("form");
    }
  };

  return (
    <>
      <Sheet
        visible={open && step === "form"}
        onClose={onClose}
        title="Add Data"
        footer={<FormFooter title="Add" disabled={!canSave} onNext={() => setStep("confirm")} onCancel={onClose} />}
      >
        <T tone="secondary">Add an account to this tab. Every new signal is copied to it as XAUUSD at the Price (lot) you set.</T>
        <KV label="No." value={String(nextNumber)} />
        <Col gap={6}>
          <T v="label" tone="secondary">
            Account
          </T>
          {loading ? (
            <Skeleton height={TOUCH} />
          ) : loadError ? (
            <ErrorState message={loadError} onRetry={retryBrokers} />
          ) : available.length === 0 ? (
            <T tone="muted">No accounts left to add</T>
          ) : (
            available.map((b) => {
              const on = b.id === brokerId;
              const ok = usableBroker(b);
              const note = brokerOptionNote(b);
              return (
                <Pressable
                  key={b.id}
                  disabled={!ok}
                  onPress={() => setBrokerId(b.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on, disabled: !ok }}
                  style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.bg, opacity: ok ? 1 : 0.5 }}
                >
                  <Feather name={on ? "check-circle" : "circle"} size={18} color={on ? c.accent : c.text3} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: "600" }}>
                      {brokerName(b)}
                      {b.metaAccountId ? ` · ${b.metaAccountId}` : ""}
                    </T>
                    {note ? <T v="caption" tone="muted">{note}</T> : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </Col>
        <Field label="Price (lot)" value={lot} onChangeText={setLot} {...decimal} error={err ?? undefined} hint={LOT_HELP} />
        <RiskFields form={risk} setForm={setRisk} equity={equity} />
        {brokerId && equity === null ? (
          <T v="caption" tone="muted">
            Equity appears here once the copy-trader has read this account (new accounts: after they are added).
          </T>
        ) : null}
        {rErr ? <T v="caption" tone="down">{rErr}</T> : null}
      </Sheet>
      <ConfirmSheet
        visible={open && step === "confirm"}
        onClose={() => setStep("form")}
        title={`Add to ${SOURCE_TITLE[source]}?`}
        confirmLabel="Add account"
        onConfirm={save}
        message={
          <Col gap={space.sm}>
            <T tone="secondary">
              {selected ? brokerName(selected) : ""} starts copying every new {SOURCE_TITLE[source]} signal at {Number(lot)} lot per signal.
            </T>
            <RiskSummary form={risk} />
          </Col>
        }
      />
    </>
  );
}

type PriceProps = { open: boolean; onClose: () => void; userStrategyId: string; accountName: string; currentLot: string | null | undefined; onSaved: () => void };

function PriceForm({ open, onClose, userStrategyId, accountName, currentLot, onSaved }: PriceProps) {
  const [step, setStep] = useState<Step>("form");
  // Prefilled once per opening, so a background refresh never overwrites what the user is typing.
  const [lot, setLot] = useState(() => lotPrefill(currentLot));

  const err = lotError(lot);

  const save = async () => {
    const { data } = await client.mutate({
      mutation: SET_COPY_TRADE_LOT,
      variables: { userStrategyId, lotSize: Number(lot) },
      fetchPolicy: "no-cache",
    });
    const res = data?.SetCopyTradeLot;
    if (res?.Ok) {
      toast.success("Price updated — applies from the next signal");
      onClose();
      onSaved();
    } else {
      toast.error(res?.Response ?? "Something went wrong");
      setStep("form");
    }
  };

  return (
    <>
      <Sheet
        visible={open && step === "form"}
        onClose={onClose}
        title={`Price — ${accountName}`}
        footer={<FormFooter title="Save" disabled={Boolean(err)} onNext={() => setStep("confirm")} onCancel={onClose} />}
      >
        <T tone="secondary">
          {currentLot ? `Current: ${Number(currentLot)} lot per signal.` : "Currently Auto (risk-based lot). Set a Price to use a fixed lot instead."}
        </T>
        <Field label="Price (lot)" value={lot} onChangeText={setLot} autoFocus {...decimal} error={err ?? undefined} hint={LOT_HELP} />
      </Sheet>
      <ConfirmSheet
        visible={open && step === "confirm"}
        onClose={() => setStep("form")}
        title="Change price?"
        confirmLabel="Save price"
        onConfirm={save}
        message={`${accountName} will trade ${Number(lot)} lot per signal (was ${currentLot ? `${Number(currentLot)} lot` : "Auto"}), from the next signal.`}
      />
    </>
  );
}

type RiskProps = { open: boolean; onClose: () => void; userStrategyId: string; accountName: string; initial: RiskForm; equity: number | null; onSaved: () => void };

function RiskFormSheet({ open, onClose, userStrategyId, accountName, initial, equity, onSaved }: RiskProps) {
  const [step, setStep] = useState<Step>("form");
  const [risk, setRisk] = useState<RiskForm>(initial);

  const err = riskError(risk, equity);

  const save = async () => {
    const { data } = await client.mutate({
      mutation: UPDATE_COPY_TRADE_RISK,
      variables: { userStrategyId, ...riskVariables(risk) },
      fetchPolicy: "no-cache",
    });
    const res = data?.UpdateCopyTradeRisk;
    if (res?.Ok) {
      toast.success("Stop loss & drawdown saved");
      onClose();
      onSaved();
    } else {
      toast.error(res?.Response ?? "Something went wrong");
      setStep("form");
    }
  };

  return (
    <>
      <Sheet
        visible={open && step === "form"}
        onClose={onClose}
        title={`Stop Loss & Drawdown — ${accountName}`}
        footer={<FormFooter title="Save" disabled={Boolean(err)} onNext={() => setStep("confirm")} onCancel={onClose} />}
      >
        <T tone="secondary">
          Trade SL applies from the next signal. Drawdown floors are per MT5 account (shared by both Neymar tabs) and are checked every 2 seconds.
        </T>
        <RiskFields form={risk} setForm={setRisk} equity={equity} />
        {err ? <T v="caption" tone="down">{err}</T> : null}
      </Sheet>
      <ConfirmSheet
        visible={open && step === "confirm"}
        onClose={() => setStep("form")}
        title="Save stop loss & drawdown?"
        confirmLabel="Save"
        onConfirm={save}
        message={
          <Col gap={space.sm}>
            <T tone="secondary">{accountName}: empty fields clear that setting.</T>
            <RiskSummary form={risk} />
          </Col>
        }
      />
    </>
  );
}
