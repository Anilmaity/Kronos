jest.mock("react-native-webview", () => ({ WebView: () => null }));

// eslint-disable-next-line import/first
import { mergeOptions } from "../ChartView";

test("deep-merges nested option objects and keeps sibling defaults", () => {
  const base = { layout: { background: { type: "solid", color: "#111" }, textColor: "#aaa" }, grid: { vertLines: { color: "#1" }, horzLines: { color: "#2" } } };
  const out = mergeOptions(base, { layout: { textColor: "#bbb" }, grid: { vertLines: { color: "#9" } } });
  expect(out).toEqual({ layout: { background: { type: "solid", color: "#111" }, textColor: "#bbb" }, grid: { vertLines: { color: "#9" }, horzLines: { color: "#2" } } });
  expect(base.layout.textColor).toBe("#aaa");
});

test("arrays and scalars replace; undefined override returns the base", () => {
  expect(mergeOptions({ a: [1, 2], b: 1 }, { a: [3], b: { x: 1 } })).toEqual({ a: [3], b: { x: 1 } });
  const base = { a: 1 };
  expect(mergeOptions(base, undefined)).toBe(base);
});
