import React from "react";
import { router, type Href } from "expo-router";
import { Card, Divider, ListItem, Screen, SectionHeader, type IconName } from "@/components/ui";

// The web sidebar's sections that are not bottom tabs (kronos_frontend/app/(main)/_components/constants.ts).
const SECTIONS: { title: string; subtitle: string; icon: IconName; href: Href }[] = [
  { title: "Neymar", subtitle: "Telegram copy-trade accounts and history", icon: "send", href: "/neymar-copy" },
  { title: "Neymar VIP", subtitle: "VIP copy-trade accounts and history", icon: "star", href: "/neymar-vip" },
  { title: "Accounts", subtitle: "Broker accounts and analytics", icon: "briefcase", href: "/accounts" },
  { title: "Marketplace", subtitle: "Deploy a strategy to an account", icon: "shopping-bag", href: "/marketplace" },
  { title: "Backtests", subtitle: "Backtest reports", icon: "activity", href: "/backtests" },
  { title: "Signals", subtitle: "Signal calendar", icon: "radio", href: "/signals" },
  { title: "Archive", subtitle: "Archived strategies", icon: "archive", href: "/archive" },
  { title: "Manager Backtest", subtitle: "Simulate the strategy manager", icon: "cpu", href: "/manager-backtest" },
];

export default function More() {
  return (
    <Screen>
      <Card padded={false}>
        {SECTIONS.map((s, i) => (
          <React.Fragment key={s.title}>
            {i > 0 && <Divider style={{ marginLeft: 64 }} />}
            <ListItem icon={s.icon} title={s.title} subtitle={s.subtitle} onPress={() => router.push(s.href)} />
          </React.Fragment>
        ))}
      </Card>
      <SectionHeader title="App" />
      <Card padded={false}>
        <ListItem icon="settings" title="Settings" subtitle="Password, theme, sign out" onPress={() => router.push("/settings")} />
      </Card>
    </Screen>
  );
}
