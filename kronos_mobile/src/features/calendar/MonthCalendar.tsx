// One phone-sized month calendar for Reports, Signals and Strategy data: 7 Monday-start columns that fit a
// 360 dp screen, each cell a day number plus a few compact lines (P&L, counts). The screens decide what a
// cell says; this file only lays it out. Week rows come from the web's buildWeeks (UTC date math).
import React, { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { IconButton, Row, T, type Tone } from "@/components/ui";
import { buildWeeks, type DayCell } from "@/features/signals/signalCalendar";
import { font, radius, space, useTheme } from "@/lib/theme";

export type CellLine = { text: string; tone?: Tone };
export type CellData = { lines: CellLine[]; tint?: "up" | "down" | "accent" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const GAP = 2;

export function MonthNav({ label, onPrev, onNext, prevDisabled, nextDisabled }: { label: string; onPrev: () => void; onNext: () => void; prevDisabled?: boolean; nextDisabled?: boolean }) {
  return (
    <Row justify="space-between">
      <IconButton icon="chevron-left" label="Previous month" onPress={onPrev} disabled={prevDisabled} />
      <T v="heading">{label}</T>
      <IconButton icon="chevron-right" label="Next month" onPress={onNext} disabled={nextDisabled} />
    </Row>
  );
}

function Line({ line }: { line: CellLine }) {
  return (
    <T v="caption" tone={line.tone ?? "secondary"} num numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: font.xs - 1, fontWeight: "700" }}>
      {line.text}
    </T>
  );
}

export function MonthCalendar({
  year,
  month,
  cells,
  selectedDay,
  onPressDay,
  weekFooter,
}: {
  year: number;
  month: number;
  /** Keyed "YYYY-MM-DD". Only in-month cells with data render content and are tappable. */
  cells: Record<string, CellData>;
  selectedDay?: string | null;
  onPressDay?: (key: string) => void;
  /** Optional line under each week row (Reports' week total). */
  weekFooter?: (week: DayCell[]) => CellLine | null;
}) {
  const { c } = useTheme();
  const weeks = useMemo(() => buildWeeks(year, month), [year, month]);

  return (
    // Bleeds into the host card's padding so seven columns get ~44 dp each on a 360 dp screen.
    <View style={{ gap: GAP, marginHorizontal: -space.xs }}>
      <View style={{ flexDirection: "row", gap: GAP }}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={{ flex: 1, textAlign: "center", fontSize: font.xs, fontWeight: "600", color: c.text3, paddingVertical: 2 }}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week) => {
        const footer = weekFooter?.(week);
        return (
          <View key={week[0].key} style={{ gap: GAP }}>
            <View style={{ flexDirection: "row", gap: GAP }}>
              {week.map((cell) => {
                const data = cell.inMonth ? cells[cell.key] : undefined;
                const selected = selectedDay === cell.key;
                const pressable = !!data && !!onPressDay;
                const bg = data?.tint === "up" ? c.upSoft : data?.tint === "down" ? c.downSoft : data?.tint === "accent" ? c.accentSoft : c.surface;
                return (
                  <Pressable
                    key={cell.key}
                    disabled={!pressable}
                    onPress={pressable ? () => onPressDay(cell.key) : undefined}
                    accessibilityRole={pressable ? "button" : undefined}
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${cell.key}${data ? `: ${data.lines.map((l) => l.text).join(", ")}` : ""}`}
                    android_ripple={pressable ? { color: c.accentSoft } : undefined}
                    style={{
                      flex: 1,
                      minHeight: 56,
                      padding: 3,
                      gap: 1,
                      borderRadius: radius.sm,
                      backgroundColor: bg,
                      borderWidth: selected ? 2 : 1,
                      borderColor: selected ? c.accent : c.border,
                      opacity: cell.inMonth ? 1 : 0.35,
                      overflow: "hidden",
                    }}
                  >
                    <Text style={{ fontSize: font.xs, color: c.text3 }}>{cell.dayNumber}</Text>
                    {data?.lines.map((l, i) => <Line key={i} line={l} />)}
                  </Pressable>
                );
              })}
            </View>
            {footer ? (
              <Row justify="flex-end" gap={6} style={{ paddingHorizontal: 4 }}>
                <T v="caption" tone="muted" style={{ fontSize: font.xs }}>
                  Week
                </T>
                <T v="caption" tone={footer.tone ?? "muted"} num style={{ fontSize: font.xs, fontWeight: "700" }}>
                  {footer.text}
                </T>
              </Row>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
