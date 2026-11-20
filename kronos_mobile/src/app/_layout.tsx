import React, { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { ApolloProvider } from "@apollo/client";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { client } from "@/lib/apollo";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { SessionProvider, useSession } from "@/lib/sessionContext";

SplashScreen.preventAutoHideAsync().catch(() => {});

function Nav() {
  const { status } = useSession();
  const { c, scheme } = useTheme();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  useEffect(() => {
    if (status !== "loading") SplashScreen.hideAsync().catch(() => {});
  }, [status]);

  if (status === "loading") return null;
  const signedIn = status === "signedIn";

  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.surface },
          headerTintColor: c.text1,
          headerTitleStyle: { fontWeight: "700" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
          animation: "slide_from_right",
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="neymar-copy" options={{ title: "Neymar" }} />
          <Stack.Screen name="neymar-vip" options={{ title: "Neymar VIP" }} />
          <Stack.Screen name="accounts/index" options={{ title: "Accounts" }} />
          <Stack.Screen name="accounts/[id]" options={{ title: "Account" }} />
          <Stack.Screen name="marketplace" options={{ title: "Marketplace" }} />
          <Stack.Screen name="backtests" options={{ title: "Backtests" }} />
          <Stack.Screen name="signals" options={{ title: "Signals" }} />
          <Stack.Screen name="archive" options={{ title: "Archive" }} />
          <Stack.Screen name="manager-backtest" options={{ title: "Manager Backtest" }} />
          <Stack.Screen name="strategy-data" options={{ title: "Strategy data" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SessionProvider>
          <ApolloProvider client={client}>
            <Nav />
          </ApolloProvider>
        </SessionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
