import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

/**
 * Calls `fn` every `intervalMs` while the screen is focused AND the app is in the foreground — never in
 * the background. Also calls it once when the screen regains focus or the app returns to the foreground
 * (not on the very first focus: the screen's own initial load covers that). Pass null to disable.
 * Use the web's interval for the same data (e.g. dashboard positions 15 s, manager 30 s).
 */
export function usePolling(fn: () => unknown, intervalMs: number | null) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const firstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (!intervalMs) return;
      let timer: ReturnType<typeof setInterval> | undefined;
      const tick = () => {
        Promise.resolve()
          .then(() => fnRef.current())
          .catch(() => {});
      };
      const start = () => {
        stop();
        timer = setInterval(tick, intervalMs);
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = undefined;
      };
      if (firstFocus.current) firstFocus.current = false;
      else tick();
      if (AppState.currentState === "active") start();
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active") {
          tick();
          start();
        } else stop();
      });
      return () => {
        stop();
        sub.remove();
      };
    }, [intervalMs]),
  );
}
