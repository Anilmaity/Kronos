# Chart Bar-Replay — Design

**Date:** 2026-11-26 · **Area:** `kronos_frontend` Chart tab
(`app/(main)/chart/_components/main.tsx`) · **Size:** small/medium change to one
component + small pure helper + tests · **Build:** via an UltraCode workflow after approval.

## Intent / why
Study historical XAUUSD price action bar-by-bar in the Chart tab, like TradingView's
bar replay: pick a historical start, then step/play candles forward, with the structure
overlays (zigzag / HH-LL trend / swing markers) **building as the bars reveal** — the
useful part for reviewing how a setup formed. For the operator's own strategy work.

## Goals
- A **Replay** button in the chart toolbar. Pressing it **arms** replay: the next click on
  a chart bar sets the start (TradingView-style). Toolbar shows a hint ("click a bar to
  start"); Esc or pressing Replay again cancels arming.
- A **red vertical line** marks the replay cursor (the current bar), visible in both themes.
- Playback control row (shown only while replaying): **Exit**, **Play/Pause**, **Step
  forward** (one bar), **Speed** presets **0.5× / 1× / 2× / 5×** (1× default).
- While replaying: the candle series shows only bars **up to the cursor**; Play advances
  the cursor on a timer at the chosen speed; **overlays and the crosshair legend compute
  over the revealed bars only**.
- **Live polling is paused** during replay. **Exit** restores the full series, resumes
  polling, removes the red line, returns to the latest bar.
- Reaching the newest loaded bar **stops playback** (sits at the live edge; Exit from there).

## Non-goals / anti-goals
- No new/extra data fetching for replay — reuse already-loaded candles; to start earlier,
  scroll back first (existing `candles(before:)` mechanism loads older bars). Clicking the
  newest bar is a no-op (nothing to replay) with a short toast.
- No sub-bar/tick animation — reveal whole bars (TradingView's default bar replay).
- No drawing tools, no replay-position persistence across reloads, **no backend change**
  (the `candles` query already serves history).
- **Must not regress** existing behaviour: live polling, scroll-back, interval switch,
  theme recolour, fullscreen, overlays, crosshair legend.

## Constraints
- `lightweight-charts@5.0.6` (series `setData`, `subscribeClick`, `timeScale`,
  series primitives). Keep the operator's candle style (green up / black(→grey on dark)
  down, borders/wicks) and the `--tv-*` theme palette already in the component.
- Candles live in `candlesRef.current` (ascending). Backend cap 5000/request; client holds
  up to `MAX_BARS` 20000.
- Typecheck + lint stay clean; add unit tests for the pure replay logic.

## Approaches
1. **Cursor over loaded bars (chosen).** Replay is an index (`replayIndexRef`) into the
   existing `candlesRef`. Replaying ⇒ candle series and `drawStructure` use
   `candles.slice(0, replayIndex + 1)`. Play/Step move the index; Exit drops to live. No
   new data path; overlays rebuild for free because `drawStructure` already reads the
   candle array. Smallest diff, best fidelity.
2. **Separate replay dataset.** Fetch a fixed window at the start point and animate it
   independently of the live array. More code, duplicates the data path, no benefit since
   the bars are already loaded. **Rejected.**
3. **Backend replay endpoint.** Unnecessary — history is already served. **Rejected.**

## The decided how
- **Arming & start:** toolbar **Replay** button → arm state. `chart.subscribeClick`
  (lightweight-charts) gives the clicked `time`; map to the nearest bar index in
  `candlesRef`; that becomes `replayIndex`, replay begins **paused** at that bar.
- **State:** follow the component's ref-heavy pattern — `replayActiveRef`,
  `replayIndexRef`, `playingRef`, `speedRef`, plus React state mirrors for rendering the
  control row. Pause the existing poll loop while `replayActiveRef` is true (guard in the
  interval callback and/or clear it on enter, restart on exit).
- **Revealing:** a single place computes the visible slice
  (`replayActive ? candles.slice(0, i+1) : candles`); the candle `setData`, `drawStructure`,
  and the fit-on-enter all use it. Existing scroll-back/polling writes keep updating the
  full `candlesRef`; they just don't re-reveal while replaying.
- **Playback timer:** speed → ms/bar (0.5×=2000, 1×=1000, 2×=500, 5×=200). A timer advances
  `replayIndex` by one each tick while playing; stops at the last loaded bar.
- **Exit conditions:** Exit button; interval or symbol change; both tear down replay and
  restore live + polling.
- **Pure helpers** in a new `utils/replay.ts` (unit-tested): nearest-bar-index for a clicked
  time, speed→ms map, next-index/step with end clamp, visible-slice selector.

## Left to the builder
- **Red vertical line** at the cursor: pick the cleanest `lightweight-charts@5` mechanism
  (a custom series/pane primitive drawing a vertical line at the cursor time is preferred;
  acceptable fallback is a distinct bar marker + dimming of would-be-future bars). Must be
  clearly visible on both the light `#FAFAFC` and dark `#12151F` canvases.
- Exact control-row layout/styling, reusing the existing `ToolbarGroup`/button styles and
  `--tv-*` tokens; the row appears only while replaying.
- Whether arm-mode also shows a movable guide line before the click (nice-to-have).
- Keeping the crosshair legend correct when hovering revealed bars during replay.
