// The chart's data flow against a mocked Apollo client (never the production API). Expected behaviour
// follows fetchData / loadOlder in kronos_frontend/app/(main)/chart/_components/main.tsx.
import { act, renderHook, waitFor } from "@testing-library/react-native";
// jest.mock calls below are hoisted above these imports by babel-jest.
import { client } from "@/lib/apollo";
import { toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { useCandles } from "../useCandles";
import type { Interval } from "../model";

jest.mock("@/lib/apollo", () => ({ client: { query: jest.fn() } }));
jest.mock("@/lib/toast", () => ({ toast: { error: jest.fn() }, errorMessage: (e: any) => e?.message ?? "err" }));
jest.mock("@/lib/usePolling", () => ({ usePolling: jest.fn() }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}) }));

const query = client.query as jest.Mock;
const bar = (time: number, close = 100) => ({ __typename: "CandleType", time, open: close, high: close + 1, low: close - 1, close });
const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => bar(from + i * 300));
const answer = (rows: unknown[]) => ({ data: { candles: rows } });
const poll = () => (usePolling as jest.Mock).mock.calls.at(-1)[0] as () => Promise<void>;
const times = (rows: { time: number }[]) => rows.map((r) => r.time);

beforeEach(() => {
  jest.clearAllMocks();
});

test("loads the latest 500 bars, polls every 10 s, sends only OHLC to the chart", async () => {
  query.mockResolvedValueOnce(answer(page(1000, 3)));
  const { result } = await renderHook(() => useCandles("5m"));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(query.mock.calls[0][0].variables).toEqual({ symbol: "XAU_USD", interval: "5m", limit: 500 });
  expect(result.current.candles[0]).toEqual({ time: 1000, open: 100, high: 101, low: 99, close: 100 });
  expect(usePolling).toHaveBeenCalledWith(expect.any(Function), 10_000);
});

test("scroll-back asks for the bars before the oldest one; a poll keeps that history", async () => {
  query.mockResolvedValueOnce(answer(page(1000, 3))); // 1000, 1300, 1600
  const { result } = await renderHook(() => useCandles("5m"));
  await waitFor(() => expect(result.current.loaded).toBe(true));

  query.mockResolvedValueOnce(answer(page(100, 3))); // 100, 400, 700
  await act(() => result.current.loadOlder());
  expect(query.mock.calls[1][0].variables).toEqual({ symbol: "XAU_USD", interval: "5m", limit: 500, before: 1000 });
  expect(times(result.current.candles)).toEqual([100, 400, 700, 1000, 1300, 1600]);

  query.mockResolvedValueOnce(answer([bar(1600, 105), bar(1900)]));
  await act(() => poll()());
  expect(times(result.current.candles)).toEqual([100, 400, 700, 1000, 1300, 1600, 1900]);
  expect(result.current.candles.find((c) => c.time === 1600)?.close).toBe(105); // forming bar replaced
});

test("stops asking for older bars once the history runs out", async () => {
  query.mockResolvedValueOnce(answer(page(1000, 3)));
  const { result } = await renderHook(() => useCandles("1h"));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  query.mockResolvedValueOnce(answer([]));
  await act(() => result.current.loadOlder());
  await act(() => result.current.loadOlder());
  expect(query).toHaveBeenCalledTimes(2);
});

test("an interval switch clears the chart at once and drops the late answer for the old interval", async () => {
  let resolveOld: (v: unknown) => void = () => {};
  query.mockReturnValueOnce(new Promise((r) => (resolveOld = r)));
  const { result, rerender } = await renderHook((tf: Interval) => useCandles(tf), { initialProps: "5m" as Interval });

  query.mockResolvedValueOnce(answer(page(5000, 2)));
  await rerender("1h");
  await waitFor(() => expect(result.current.loaded).toBe(true));
  await act(async () => resolveOld(answer(page(1000, 3))));
  expect(times(result.current.candles)).toEqual([5000, 5300]);
  expect(query.mock.calls[1][0].variables.interval).toBe("1h");
});

test("a failed first load is a retryable error; a failed poll with bars on screen toasts", async () => {
  query.mockRejectedValueOnce(new Error("boom"));
  const { result } = await renderHook(() => useCandles("5m"));
  await waitFor(() => expect(result.current.error).toBe("boom"));
  expect(toast.error).not.toHaveBeenCalled();

  query.mockResolvedValueOnce(answer(page(1000, 2)));
  await act(() => result.current.refresh());
  expect(result.current.error).toBeNull();

  query.mockRejectedValueOnce(new Error("down"));
  await act(() => poll()());
  expect(toast.error).toHaveBeenCalledWith("down");
  expect(result.current.candles).toHaveLength(2);
});
