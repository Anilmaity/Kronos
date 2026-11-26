import { describe, expect, it } from "vitest";
import { speedToMs, nearestBarIndex, stepForward, atEnd, visibleSlice } from "./replay";

describe("speedToMs", () => {
  it("maps the presets to ms per bar", () => {
    expect(speedToMs(0.5)).toBe(2000);
    expect(speedToMs(1)).toBe(1000);
    expect(speedToMs(2)).toBe(500);
    expect(speedToMs(5)).toBe(200);
  });
});

describe("nearestBarIndex", () => {
  const times = [100, 200, 300, 400];
  it("finds the closest bar to a clicked time", () => {
    expect(nearestBarIndex(times, 180)).toBe(1);
    expect(nearestBarIndex(times, 260)).toBe(2);
    expect(nearestBarIndex(times, 500)).toBe(3);
    expect(nearestBarIndex(times, 0)).toBe(0);
  });
  it("breaks a tie toward the earlier bar", () => {
    expect(nearestBarIndex(times, 150)).toBe(0);
  });
  it("returns -1 with no bars", () => {
    expect(nearestBarIndex([], 100)).toBe(-1);
  });
  it("matches an exact bar time", () => {
    expect(nearestBarIndex(times, 300)).toBe(2);
  });
});

describe("stepForward / atEnd", () => {
  it("advances one bar but never past the last", () => {
    expect(stepForward(0, 4)).toBe(1);
    expect(stepForward(3, 4)).toBe(4);
    expect(stepForward(4, 4)).toBe(4); // clamped
  });
  it("reports when the cursor is at (or past) the newest bar", () => {
    expect(atEnd(3, 4)).toBe(false);
    expect(atEnd(4, 4)).toBe(true);
    expect(atEnd(5, 4)).toBe(true);
  });
});

describe("visibleSlice", () => {
  const candles = [10, 20, 30, 40, 50];
  it("returns the full array when not replaying", () => {
    expect(visibleSlice(candles, false, 2)).toBe(candles);
  });
  it("reveals up to and including the cursor while replaying", () => {
    expect(visibleSlice(candles, true, 0)).toEqual([10]);
    expect(visibleSlice(candles, true, 2)).toEqual([10, 20, 30]);
    expect(visibleSlice(candles, true, 4)).toEqual([10, 20, 30, 40, 50]);
  });
});
