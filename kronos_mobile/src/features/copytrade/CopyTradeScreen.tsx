// /neymar-copy and /neymar-vip: the dashboard filtered to one copy-trade source, with the web's
// Accounts (live rows, Add Data, Price, Stop Loss & Drawdown) and History tabs.
import React, { useState } from "react";
import { Segmented } from "@/components/ui";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { CopyTradeHistory } from "./CopyTradeHistory";
import type { StrategySource } from "./sources";

type View = "accounts" | "history";
const TABS: { label: string; value: View }[] = [
  { label: "Accounts", value: "accounts" },
  { label: "History", value: "history" },
];

export function CopyTradeScreen({ source }: { source: StrategySource }) {
  const [view, setView] = useState<View>("accounts");
  const [date, setDate] = useState(() => new Date());
  const tabs = <Segmented options={TABS} value={view} onChange={setView} />;
  return view === "accounts" ? (
    <DashboardView source={source} date={date} onDate={setDate} header={tabs} />
  ) : (
    <CopyTradeHistory source={source} header={tabs} />
  );
}
