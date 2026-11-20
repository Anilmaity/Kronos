import React from "react";
import { Tabs } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { useTheme } from "@/lib/theme";

type Icon = React.ComponentProps<typeof Feather>["name"];
const tab = (title: string, icon: Icon) => ({
  title,
  tabBarIcon: ({ color, size }: { color: unknown; size: number }) => (
    <Feather name={icon} size={size - 2} color={color as string} />
  ),
});

export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.text1,
        headerTitleStyle: { fontWeight: "700" },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.text3,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tabs.Screen name="index" options={tab("Home", "home")} />
      <Tabs.Screen name="manager" options={tab("Manager", "sliders")} />
      <Tabs.Screen name="reports" options={tab("Reports", "calendar")} />
      <Tabs.Screen name="chart" options={tab("Chart", "bar-chart-2")} />
      <Tabs.Screen name="more" options={tab("More", "menu")} />
    </Tabs>
  );
}
