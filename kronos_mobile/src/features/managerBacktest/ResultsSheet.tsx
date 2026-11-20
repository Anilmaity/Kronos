// Run results (port of kronos_frontend/app/(main)/manager-backtest/_components/ResultsPanel.tsx and
// EquityChart.tsx) in a bottom sheet. The web's three per-strategy tables (fidelity, money,
// reconciliation) are regrouped as one card per strategy; the cells and formatting are the web's.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Badge, Card, Col, Divider, KV, Row, Sheet, signTone, T, type Tone } from "@/components/ui";
import { ChartView, type ChartSeries } from "@/components/chart/ChartView";
import { radius, space, useTheme } from "@/lib/theme";
import { client } from "@/lib/apollo";
import { errorMessage, toast } from "@/lib/toast";
import { usePolling } from "@/lib/usePolling";
import { MANAGER_BACKTEST_RUN } from "@/graphql/managerBacktest";
import {
  DETAIL_POLL_MS,
  fmt,
  fmtLocal,
  fmtRejected,
  isActiveStatus,
  STATUS_TONE,
  toSeries,
  type ArmSummary,
  type PerStrategyEntry,
  type PointsStats,
  type RunDetail,
  type RunResult,
  type UsdStats,
} from "./helpers";

type Cell = { text: string; tone?: Tone };
const DASH: Cell = { text: "—", tone: "muted" };
const dashes = (n: number): Cell[] => Array.from({ length: n }, () => DASH);

// Points cells: pnl_pts, profit_factor, win_rate (always present on sim/live).
const pointsCells = (s: PointsStats): Cell[] => [
  { text: fmt(s.pnl_pts, 1), tone: signTone(s.pnl_pts) },
  { text: s.profit_factor === null ? "—" : fmt(s.profit_factor) },
  { text: `${fmt(s.win_rate, 1)}%` },
];

// USD cells: pnl_usd, trades, win_rate. Absent when live_risk_usd_inferred is null.
const usdCells = (s: UsdStats | undefined): Cell[] =>
  s === undefined ? dashes(3) : [{ text: `$${fmt(s.pnl_usd)}`, tone: signTone(s.pnl_usd) }, { text: String(s.trades) }, { text: `${fmt(s.win_rate, 1)}%` }];

function MiniTable({ title, head, rows }: { title: string; head: string[]; rows: { label: string; cells: Cell[] }[] }) {
  return (
    <Col gap={4}>
      <Row>
        <T v="overline" tone="muted" style={{ flex: 1 }}>
          {title}
        </T>
        {head.map((h) => (
          <T key={h} v="overline" tone="muted" style={{ width: 68, textAlign: "right" }}>
            {h}
          </T>
        ))}
      </Row>
      {rows.map((r) => (
        <Row key={r.label}>
          <T v="caption" tone="secondary" style={{ flex: 1 }}>
            {r.label}
          </T>
          {r.cells.map((cell, i) => (
            <T key={i} v="caption" tone={cell.tone ?? "primary"} num style={{ width: 68, textAlign: "right", fontWeight: "600" }}>
              {cell.text}
            </T>
          ))}
        </Row>
      ))}
    </Col>
  );
}

function SummaryCard({ arm, s }: { arm: string; s: ArmSummary }) {
  return (
    <Card style={{ flexGrow: 1, flexBasis: 240 }}>
      <T v="overline" tone="muted">
        {arm}
      </T>
      <Row align="baseline" wrap>
        <T v="title" tone={signTone(s.pnl_pts)} num>
          {fmt(s.pnl_pts, 1)} pts
        </T>
        <T tone={signTone(s.pnl_usd)} num>
          (${fmt(s.pnl_usd)})
        </T>
      </Row>
      <Row wrap gap={space.md}>
        <T v="caption" tone="muted" num>
          trades <T v="caption" num style={{ fontWeight: "700" }}>{s.trades}</T>
        </T>
        <T v="caption" tone="muted" num>
          WR <T v="caption" num style={{ fontWeight: "700" }}>{fmt(s.win_rate, 1)}%</T>
        </T>
        <T v="caption" tone="muted" num>
          maxDD <T v="caption" num style={{ fontWeight: "700" }}>{fmt(s.max_dd_pts, 1)}</T>
        </T>
        <T v="caption" tone="muted" num>
          PF <T v="caption" num style={{ fontWeight: "700" }}>{s.profit_factor === null ? "—" : fmt(s.profit_factor)}</T>
        </T>
      </Row>
    </Card>
  );
}

// The web EquityChart's CHART_THEME: muted axis text and its own grid colours per theme.
const EQUITY_GRID = { dark: "#262B38", light: "#E7E8EE" } as const;

function EquityChart({ gated, ungated }: { gated: [string, number][]; ungated?: [string, number][] }) {
  const { c, scheme } = useTheme();
  const chartOptions = useMemo(() => {
    const grid = { color: EQUITY_GRID[scheme] };
    return { layout: { textColor: c.text3 }, grid: { vertLines: grid, horzLines: grid } };
  }, [c, scheme]);
  // Same series as the web's EquityChart: gated in up-green 2px, ungated in text-soft 1px, 0.1 pt precision.
  const series = useMemo<ChartSeries[]>(() => {
    const priceFormat = { type: "price", precision: 1, minMove: 0.1 };
    const out: ChartSeries[] = [{ id: "gated", type: "Line", data: toSeries(gated), options: { color: c.up, lineWidth: 2, title: "gated", priceFormat } }];
    if (ungated && ungated.length > 0) {
      out.push({ id: "ungated", type: "Line", data: toSeries(ungated), options: { color: c.text3, lineWidth: 1, title: "ungated", priceFormat } });
    }
    return out;
  }, [gated, ungated, c]);
  return <ChartView series={series} height={260} chartOptions={chartOptions} />;
}

function StrategyBlock({ name, e, showMoney }: { name: string; e: PerStrategyEntry; showMoney: boolean }) {
  const r = e.reconciliation;
  return (
    <Card style={{ gap: space.md }}>
      <T v="heading">{name}</T>
      <MiniTable
        title="Points"
        head={["pts", "PF", "WR"]}
        rows={[
          { label: "Sim", cells: pointsCells(e.sim.points) },
          { label: "Live", cells: e.live === null ? dashes(3) : pointsCells(e.live.points) },
          {
            label: "Δ",
            cells: e.delta
              ? [{ text: fmt(e.delta.points.pnl_pts, 1), tone: signTone(e.delta.points.pnl_pts) }, { text: "" }, { text: `${fmt(e.delta.points.win_rate, 1)}%` }]
              : [DASH, { text: "" }, DASH],
          },
        ]}
      />
      {showMoney && (
        <MiniTable
          title="Money"
          head={["$", "n", "WR"]}
          rows={[
            { label: "Sim", cells: usdCells(e.sim.usd) },
            { label: "Live", cells: e.live === null ? dashes(3) : usdCells(e.live.usd) },
            { label: "Δ", cells: [e.delta?.usd ? { text: `$${fmt(e.delta.usd.pnl_usd)}`, tone: signTone(e.delta.usd.pnl_usd) } : DASH, { text: "" }, { text: "" }] },
          ]}
        />
      )}
      <Divider />
      <T v="overline" tone="muted">
        Reconciliation
      </T>
      {r === "unavailable" ? (
        <T v="caption" tone="muted">
          reconciliation unavailable
        </T>
      ) : (
        <>
          <KV label="Live generated → placed" value={`${r.live_generated} → ${r.live_placed}`} />
          <KV label="Rejected" value={fmtRejected(r.rejected ?? {})} tone="muted" />
          <KV label="Sim trades" value={String(r.sim_trades)} />
        </>
      )}
    </Card>
  );
}

function Chip({ text, tone = "muted" }: { text: string; tone?: Tone }) {
  const { c } = useTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 4 }}>
      <T v="caption" tone={tone} num>
        {text}
      </T>
    </View>
  );
}

function Results({ res }: { res: RunResult }) {
  const perStrategy = Object.entries(res.per_strategy ?? {});
  const notes = res.notes ?? [];
  const killTrips = res.kill_trips ?? [];
  const s5 = res.s5_resolution;
  return (
    <>
      <Row wrap gap={space.md} align="stretch">
        {res.summary?.gated && <SummaryCard arm="gated" s={res.summary.gated} />}
        {res.summary?.ungated && <SummaryCard arm="ungated" s={res.summary.ungated} />}
      </Row>

      <EquityChart gated={res.equity_curve?.gated ?? []} ungated={res.equity_curve?.ungated} />

      <Row wrap gap={space.sm}>
        {s5 && (
          <Chip
            text={`S5: ${s5.n_ambiguous} ambiguous, ${s5.n_flipped} flipped, ${s5.n_unresolved} unresolved, ${fmt(s5.pnl_delta_pts, 1)} pts`}
          />
        )}
        {killTrips.length > 0 && <Chip text={`kill-switch: ${killTrips.join(", ")}`} tone="down" />}
      </Row>

      {perStrategy.length > 0 && (
        <>
          <T v="overline" tone="muted">
            Fidelity (points — sizing-invariant)
          </T>
          {res.live_risk_usd_inferred !== null ? (
            <T v="caption" tone="muted">
              Money matched to inferred live risk ${fmt(res.live_risk_usd_inferred)}
            </T>
          ) : (
            <Chip
              text={`Money view unavailable — ${notes.find((n) => /risk/i.test(n)) ?? "live risk in USD could not be inferred (too few live losing trades)."}`}
            />
          )}
          {perStrategy.map(([name, e]) => (
            <StrategyBlock key={name} name={name} e={e} showMoney={res.live_risk_usd_inferred !== null} />
          ))}
        </>
      )}

      {notes.length > 0 && (
        <Col gap={4}>
          {notes.map((n) => (
            <T key={n} v="caption" tone="muted">
              • {n}
            </T>
          ))}
        </Col>
      )}
    </>
  );
}

/** Fetches one run; mount with key={runId} so switching runs starts clean (the web resets on runId). */
function RunView({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [notFound, setNotFound] = useState(false);

  // A promise chain, not async/await: every setState sits in a callback (react-hooks/set-state-in-effect).
  const fetchDetail = useCallback(
    () =>
      client
        .query<{ managerBacktestRun: RunDetail | null }>({ query: MANAGER_BACKTEST_RUN, variables: { runId }, fetchPolicy: "no-cache" })
        .then(
          ({ data }) => {
            setRun(data.managerBacktestRun ?? null);
            setNotFound(!data.managerBacktestRun);
          },
          (e) => toast.error(errorMessage(e)),
        ),
    [runId],
  );

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const active = run !== null && isActiveStatus(run.status);
  usePolling(fetchDetail, active ? DETAIL_POLL_MS : null);

  if (run === null) {
    return <T tone="muted">{notFound ? "Run not found (it may have been deleted)." : "Loading run..."}</T>;
  }

  const res = run.result;
  return (
    <>
      <Row justify="space-between" align="flex-start">
        <T v="caption" tone="secondary" num style={{ flex: 1 }}>
          {run.periodStart} → {run.periodEnd}
          {run.finishedAt ? ` · finished ${fmtLocal(run.finishedAt)}` : ""}
        </T>
        <Badge label={run.status} tone={STATUS_TONE[run.status]} />
      </Row>

      {active && (
        <T tone="muted" num>
          {run.phase || "queued"}... {run.progressPct.toFixed(0)}%
        </T>
      )}

      {run.status === "FAILED" && (
        <Card>
          <T v="caption" tone="down" style={{ fontFamily: "monospace" }}>
            {run.error || "Run failed without an error message."}
          </T>
        </Card>
      )}

      {run.status === "CANCELLED" && <T tone="muted">Run was cancelled.</T>}

      {run.status === "DONE" && res && <Results res={res} />}
    </>
  );
}

export function ResultsSheet({ runId, label, visible, onClose }: { runId: string | null; label: string; visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={label || "Run"}>
      {runId ? <RunView key={runId} runId={runId} /> : null}
    </Sheet>
  );
}
