// The web chart's data flow (kronos_frontend/app/(main)/chart/_components/main.tsx fetchData + loadOlder):
// latest CANDLE_LIMIT bars polled every 10 s and merged (mergeLatest), older pages prepended on scroll-back
// (prependOlder) until the history runs out or MAX_BARS is reached. State is keyed by interval, so a
// switch shows an empty chart at once and a late answer for the previous interval is dropped.
import { useCallback, useEffect, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { CANDLES_QUERY } from "@/graphql/chart";
import { mergeLatest, prependOlder, type Candle } from "./candles";
import { CANDLE_LIMIT, MAX_BARS, pickStored, POLL_MS, SYMBOL, type Interval } from "./model";

type Keyed<T> = { tf: Interval; value: T };

// Only the OHLC fields go to the chart (drops Apollo's __typename, halving the bridge payload).
const ohlc = (rows: Candle[] | null | undefined): Candle[] =>
  (rows ?? []).map(({ time, open, high, low, close }) => ({ time, open, high, low, close }));
const EMPTY: Candle[] = [];
const forTf = (k: Keyed<Candle[]> | null, tf: Interval): Candle[] => (k?.tf === tf ? k.value : EMPTY);

export function useCandles(interval: Interval | null) {
  const [bars, setBars] = useState<Keyed<Candle[]> | null>(null);
  const [failure, setFailure] = useState<Keyed<string> | null>(null);
  const barsRef = useRef<Keyed<Candle[]> | null>(null);
  const intervalRef = useRef<Interval | null>(null);
  const loadingOlderRef = useRef(false);
  const historyDoneRef = useRef<Interval | null>(null);

  const commit = useCallback((tf: Interval, value: Candle[]) => {
    barsRef.current = { tf, value };
    setBars(barsRef.current);
  }, []);

  const fetchLatest = useCallback(async () => {
    const tf = intervalRef.current;
    if (!tf) return;
    try {
      const res = await client.query({
        query: CANDLES_QUERY,
        variables: { symbol: SYMBOL, interval: tf, limit: CANDLE_LIMIT },
        fetchPolicy: "no-cache",
      });
      if (tf !== intervalRef.current) return; // stale response from a previous interval
      // merge, don't replace: keeps candles already loaded by scrolling back
      commit(tf, mergeLatest(forTf(barsRef.current, tf), ohlc(res.data?.candles)));
      setFailure(null);
    } catch (e) {
      if (tf !== intervalRef.current) return;
      // The web toasts every failed poll; with nothing on screen yet, show a retryable error instead.
      if (forTf(barsRef.current, tf).length) toast.error(errorMessage(e));
      else setFailure({ tf, value: errorMessage(e) });
    }
  }, [commit]);

  // Scroll-back: fetch the page before the oldest loaded candle and prepend it. ChartView's range="auto"
  // shifts the visible logical range by the number of bars added, exactly as the web does.
  const loadOlder = useCallback(async () => {
    const tf = intervalRef.current;
    if (!tf) return;
    const loaded = forTf(barsRef.current, tf);
    if (loadingOlderRef.current || historyDoneRef.current === tf || !loaded.length) return;
    if (loaded.length >= MAX_BARS) {
      historyDoneRef.current = tf;
      return;
    }
    loadingOlderRef.current = true;
    try {
      const res = await client.query({
        query: CANDLES_QUERY,
        variables: { symbol: SYMBOL, interval: tf, limit: CANDLE_LIMIT, before: loaded[0].time },
        fetchPolicy: "no-cache",
      });
      if (tf !== intervalRef.current) return;
      const { candles, added } = prependOlder(forTf(barsRef.current, tf), ohlc(res.data?.candles));
      if (added === 0) {
        historyDoneRef.current = tf; // start of the available history
        return;
      }
      commit(tf, candles);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      loadingOlderRef.current = false;
    }
  }, [commit]);

  // Load on mount and on every interval switch (the web's interval effect). fetchLatest sets state only
  // after the network round trip, never synchronously, so this is no cascading render.
  useEffect(() => {
    intervalRef.current = interval;
    historyDoneRef.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (interval) fetchLatest();
  }, [interval, fetchLatest]);

  usePolling(fetchLatest, POLL_MS);

  const candles = interval ? forTf(bars, interval) : EMPTY;
  const error = interval && failure?.tf === interval ? failure.value : null;
  const loaded = !!interval && bars?.tf === interval;
  return { candles, loaded, error, refresh: fetchLatest, loadOlder };
}

/** The web's localStorage-backed toolbar choice, kept in SecureStore. `ready` once the stored value is read. */
export function useStoredOption<T extends string>(pref: { key: string; options: readonly T[]; fallback: T }) {
  const { key, options, fallback } = pref;
  const [value, setValue] = useState<T>(fallback);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    SecureStore.getItemAsync(key)
      .then((v) => setValue(pickStored(v, options, fallback)))
      .catch(() => {})
      .finally(() => setReady(true));
  }, [key, options, fallback]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      SecureStore.setItemAsync(key, v).catch(() => {});
    },
    [key],
  );
  return [value, set, ready] as const;
}
