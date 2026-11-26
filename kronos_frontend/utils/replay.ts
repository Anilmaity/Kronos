// Pure logic for the /chart bar-replay cursor. No lightweight-charts, no React — just the
// index arithmetic and slicing the component needs, so it can be unit-tested on its own.

export const SPEEDS = [0.5, 1, 2, 5] as const;
export type Speed = (typeof SPEEDS)[number];

// ms per revealed bar at each speed (0.5x = slow, 5x = fast)
const SPEED_MS: Record<Speed, number> = { 0.5: 2000, 1: 1000, 2: 500, 5: 200 };

export function speedToMs(speed: Speed): number {
  return SPEED_MS[speed];
}

/** Index of the loaded bar nearest the clicked time (bars ascending by `time`).
 *  Returns -1 when there are no bars; a tie goes to the earlier bar. */
export function nearestBarIndex(times: number[], clicked: number): number {
  if (times.length === 0) return -1;
  let best = 0;
  let bestDist = Math.abs(times[0] - clicked);
  for (let i = 1; i < times.length; i++) {
    const d = Math.abs(times[i] - clicked);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/** Next cursor index, clamped so it never passes the last loaded bar. */
export function stepForward(index: number, lastIndex: number): number {
  return Math.min(index + 1, lastIndex);
}

/** True once the cursor sits on the newest loaded bar — playback stops and stepping is a no-op. */
export function atEnd(index: number, lastIndex: number): boolean {
  return index >= lastIndex;
}

/** Bars revealed so far: candles up to and including the cursor while replaying, else all. */
export function visibleSlice<T>(candles: T[], replayActive: boolean, index: number): T[] {
  if (!replayActive) return candles;
  return candles.slice(0, index + 1);
}
