import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";

// The web's tv-tokens (kronos_frontend/app/globals.css :root / .dark), as React Native colours.
const light = {
  bg: "#FAFAFC",
  surface: "#FFFFFF",
  surface2: "#F2F3F7",
  border: "rgba(18, 21, 31, 0.09)",
  borderStrong: "rgba(18, 21, 31, 0.16)",
  text1: "#16181D",
  text2: "#4B4F58",
  text3: "#85888F",
  accent: "#2962FF",
  accentPressed: "#1E53E5",
  accentSoft: "rgba(41, 98, 255, 0.09)",
  up: "#089981",
  down: "#F23645",
  warn: "#FF9800",
  upSoft: "rgba(8, 153, 129, 0.10)",
  downSoft: "rgba(242, 54, 69, 0.10)",
  warnSoft: "rgba(255, 152, 0, 0.12)",
  onAccent: "#FFFFFF",
  backdrop: "rgba(0, 0, 0, 0.45)",
};

export type Palette = typeof light;

const dark: Palette = {
  ...light,
  bg: "#12151F",
  surface: "#1A1E29",
  surface2: "#262B38",
  border: "rgba(255, 255, 255, 0.07)",
  borderStrong: "rgba(255, 255, 255, 0.14)",
  text1: "#E3E6ED",
  text2: "#B4B8C2",
  text3: "#7C8090",
  accentSoft: "rgba(41, 98, 255, 0.14)",
  upSoft: "rgba(8, 153, 129, 0.14)",
  downSoft: "rgba(242, 54, 69, 0.14)",
  warnSoft: "rgba(255, 152, 0, 0.16)",
  backdrop: "rgba(0, 0, 0, 0.6)",
};

export const palettes = { light, dark };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 8, lg: 12, pill: 999 } as const;
export const font = { xs: 11, sm: 12, md: 14, lg: 16, xl: 20, xxl: 28 } as const;
/** Minimum touch target (dp). */
export const TOUCH = 44;

export type ThemeMode = "system" | "light" | "dark";
type ThemeValue = { c: Palette; scheme: "light" | "dark"; mode: ThemeMode; setMode: (m: ThemeMode) => void };

const MODE_KEY = "kronos_theme";
const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");

  useEffect(() => {
    SecureStore.getItemAsync(MODE_KEY)
      .then((m) => {
        if (m === "light" || m === "dark" || m === "system") setModeState(m);
      })
      .catch(() => {});
  }, []);

  const value = useMemo<ThemeValue>(() => {
    const scheme = mode === "system" ? (system === "light" ? "light" : "dark") : mode;
    return {
      c: palettes[scheme],
      scheme,
      mode,
      setMode: (m) => {
        setModeState(m);
        SecureStore.setItemAsync(MODE_KEY, m).catch(() => {});
      },
    };
  }, [mode, system]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error("useTheme outside ThemeProvider");
  return v;
}
