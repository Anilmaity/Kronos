import { useCallback, useEffect, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { client } from "@/lib/apollo";
import { errorMessage } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { GET_USER_DATA } from "@/graphql/dashboard";
import { GET_COPY_TRADE_EQUITY } from "@/graphql/copyTrade";
import type { StrategySource } from "@/features/copytrade/sources";
import { filterBySource, mergeEquity, type Broker } from "./model";
import { localDateKey } from "./format";

// Web intervals (StrategyTable.tsx): GetUserData every 15 s; copy-trade equity every 3 s.
const DATA_MS = 15000;
const EQUITY_MS = 3000;

export function useDashboard(source: StrategySource | undefined, date: Date) {
  const dateKey = localDateKey(date);
  const key = `${dateKey}|${source ?? ""}`;
  // Tagged with the date/source it belongs to, so a new date shows the skeleton, not the old day.
  const [state, setState] = useState<{ key: string; brokers: Broker[] | null; error: string | null }>({ key, brokers: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(() => {
    const my = ++seq.current; // a newer request (e.g. another date) owns the screen
    // userstrategyIds [] = every strategy's positions (the web's state before any row is expanded).
    return client
      .query({ query: GET_USER_DATA, variables: { userstrategyIds: [], date: dateKey }, fetchPolicy: "no-cache" })
      .then(
        ({ data }) => {
          if (my === seq.current) setState({ key, brokers: filterBySource(data?.getuserdata?.userbrokers ?? [], source), error: null });
        },
        (e) => {
          const error = errorMessage(e);
          if (my === seq.current) setState((s) => ({ key, brokers: s.key === key ? s.brokers : null, error }));
        },
      );
  }, [key, dateKey, source]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, DATA_MS);

  const pollEquity = useCallback(
    () =>
      client.query({ query: GET_COPY_TRADE_EQUITY, fetchPolicy: "no-cache" }).then(({ data }) => {
        const live = data?.getuserdata?.userbrokers ?? [];
        setState((s) => (s.brokers ? { ...s, brokers: mergeEquity(s.brokers, live) } : s));
      }),
    [],
  );
  usePolling(pollEquity, source ? EQUITY_MS : null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const mine = state.key === key;
  return { brokers: mine ? state.brokers : null, error: mine ? state.error : null, refreshing, refresh, reload: load };
}

/** Copy-trade "Remove": hides a row on this device only (the web keeps it in localStorage). */
export function useRemovedRows(source: StrategySource | undefined) {
  const key = source ? `kronos_removed_rows_${source}` : null;
  const [removed, setRemoved] = useState<string[]>([]);

  useEffect(() => {
    if (!key) return;
    SecureStore.getItemAsync(key)
      .then((v) => {
        const ids = v ? JSON.parse(v) : [];
        setRemoved(Array.isArray(ids) ? ids : []);
      })
      .catch(() => setRemoved([]));
  }, [key]);

  const save = useCallback(
    (ids: string[]) => {
      setRemoved(ids);
      // Storage unavailable: removal lasts for this session only, as on the web.
      if (key) SecureStore.setItemAsync(key, JSON.stringify(ids)).catch(() => {});
    },
    [key],
  );

  return { removed, save };
}
