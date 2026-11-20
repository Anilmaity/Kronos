// Latest regime + the 24 h vol-regime strip (the web's regime panel in
// kronos_frontend/app/(main)/manager/_components/main.tsx). The web's per-bar hover title becomes a tap.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Badge, Card, Row, Stat, T } from "@/components/ui";
import { space, useTheme, type Palette } from "@/lib/theme";
import {
  biasTone,
  bucketHistory,
  fmtDateTime,
  fmtNumber,
  regimeDetailEntries,
  volBarHeight,
  volTone,
  type RegimeHistoryPoint,
  type RegimeSnapshot,
} from "./helpers";

const BAR = 4;
const GAP = 2;

const volColor = (c: Palette, vol: string) => {
  const t = volTone(vol);
  return t === "up" ? c.up : t === "warn" ? c.warn : t === "down" ? c.down : c.text3;
};

const describe = (h: RegimeHistoryPoint) => `${fmtDateTime(h.createdAt)} · ${h.volRegime} · ${h.trendRegime} · ${h.session}`;

function HistoryStrip({ history }: { history: RegimeHistoryPoint[] }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<RegimeHistoryPoint | null>(null);
  const bars = bucketHistory(history, Math.floor((width + GAP) / (BAR + GAP)));
  const shown = picked ?? history[history.length - 1];
  return (
    <View style={{ gap: 6 }}>
      <T v="overline" tone="muted">
        Last 24h · vol regime
      </T>
      {/* One 44 dp touch target for the whole strip; the bar under the finger is picked from locationX
          (the bars ignore touches so locationX is relative to the strip). */}
      <Pressable
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          const i = Math.min(bars.length - 1, Math.max(0, Math.floor(e.nativeEvent.locationX / (BAR + GAP))));
          if (bars[i]) setPicked(bars[i]);
        }}
        hitSlop={{ top: 10, bottom: 10 }}
        accessibilityLabel="Last 24 hours of volatility regime; tap a bar for its time"
      >
        <View pointerEvents="none" style={{ height: 24, flexDirection: "row", alignItems: "flex-end", gap: GAP, overflow: "hidden" }}>
          {bars.map((h) => (
            <View
              key={h.id}
              style={{
                width: BAR,
                height: volBarHeight(h.volRegime),
                backgroundColor: volColor(c, h.volRegime),
                opacity: picked?.id === h.id ? 1 : h.marketClosed ? 0.25 : 0.9,
              }}
            />
          ))}
        </View>
      </Pressable>
      {shown ? (
        <T v="caption" tone="muted" num>
          {picked ? "" : "Latest: "}
          {describe(shown)}
        </T>
      ) : null}
    </View>
  );
}

export function RegimeCard({ regime, history }: { regime: RegimeSnapshot | null; history: RegimeHistoryPoint[] }) {
  const details = regimeDetailEntries(regime?.details);
  return (
    <Card style={{ gap: space.md }}>
      <Row justify="space-between" wrap>
        <T v="overline" tone="muted">
          Regime — XAU_USD
        </T>
        {regime ? (
          <T v="caption" tone="muted">
            as of {fmtDateTime(regime.createdAt)} · {regime.symbol}
          </T>
        ) : null}
      </Row>
      {!regime ? (
        <T v="caption" tone="muted">
          No regime snapshots yet — the manager service has not reported.
        </T>
      ) : (
        <>
          <Row wrap gap={6}>
            <Badge label={`D1 · ${regime.d1Bias}`} tone={biasTone(regime.d1Bias)} />
            <Badge label={`H4 · ${regime.h4Bias}`} tone={biasTone(regime.h4Bias)} />
            <Badge label={`Vol · ${regime.volRegime}`} tone={volTone(regime.volRegime)} />
            <Badge label={regime.trendRegime} tone="secondary" />
            <Badge label={`Session · ${regime.session}`} tone="secondary" />
            {regime.marketClosed && <Badge label="Market closed" tone="down" />}
          </Row>
          {details.length > 0 && (
            <Row wrap gap={space.md} align="flex-start">
              {details.map(([key, value]) => (
                <Stat key={key} label={key.replace(/_/g, " ")} value={fmtNumber(value)} tone="secondary" style={{ minWidth: 120 }} />
              ))}
            </Row>
          )}
          {history.length > 0 && <HistoryStrip history={history} />}
        </>
      )}
    </Card>
  );
}
