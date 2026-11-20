// Backtest report card (the web table row, condensed) and the detail sheet with every column of the web
// table plus the fields the web query fetches but does not render (avg win/loss, source CSV).
import React from "react";
import { Card, Col, Divider, KV, Row, Sheet, Stat, T } from "@/components/ui";
import { space } from "@/lib/theme";
import { fmtNum, fmtPeriod, fmtSigned, pnlTone, type BacktestReport } from "./format";

export function ReportCard({ r, onPress }: { r: BacktestReport; onPress: () => void }) {
  return (
    <Card onPress={onPress}>
      <Row justify="space-between" align="flex-start" gap={space.md}>
        <Col gap={2} style={{ flex: 1 }}>
          <T v="heading" numberOfLines={1}>
            {r.strategyName}
          </T>
          <T v="caption" tone="muted" numberOfLines={1}>
            {r.runLabel}
          </T>
        </Col>
        <Col gap={0} style={{ alignItems: "flex-end" }}>
          <T v="title" tone={pnlTone(r.pnlPts)} num>
            {fmtSigned(r.pnlPts, 2)}
          </T>
          <T v="overline" tone="muted">
            PnL pts
          </T>
        </Col>
      </Row>
      <T v="caption" tone="muted" num>
        {fmtPeriod(r)}
      </T>
      <Row wrap gap={space.md}>
        <Stat label="Trades" value={String(r.trades)} style={{ minWidth: 72 }} />
        <Stat label="Win %" value={fmtNum(r.winRatePct, 1)} style={{ minWidth: 72 }} />
        <Stat label="PF" value={fmtNum(r.profitFactor, 2)} style={{ minWidth: 72 }} />
      </Row>
    </Card>
  );
}

export function ReportSheet({ r, visible, onClose }: { r: BacktestReport | null; visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible && !!r} onClose={onClose} title={r?.strategyName ?? ""}>
      {r ? (
        <>
          <Col gap={0}>
            <T v="display" tone={pnlTone(r.pnlPts)} num>
              {fmtSigned(r.pnlPts, 2)}
            </T>
            <T v="caption" tone="muted">
              PnL in points, not USD
            </T>
          </Col>
          <Col gap={space.xs}>
            <KV label="Run" value={r.runLabel} />
            <KV label="Period" value={fmtPeriod(r)} />
            <Divider />
            <KV label="Trades" value={String(r.trades)} />
            <KV label="W / L" value={`${r.wins}/${r.losses}`} />
            <KV label="Win %" value={fmtNum(r.winRatePct, 1)} />
            <KV label="Max DD (pts)" value={fmtNum(r.maxDdPts, 2)} />
            <KV label="Profit factor" value={fmtNum(r.profitFactor, 2)} />
            <KV label="E[R] pts" value={fmtNum(r.expectancyPts, 4)} />
            <KV label="Avg win (pts)" value={fmtNum(r.avgWinPts, 2)} />
            <KV label="Avg loss (pts)" value={fmtNum(r.avgLossPts, 2)} />
          </Col>
          <Col gap={space.xs}>
            <T v="overline" tone="muted">
              Notes
            </T>
            <T tone="secondary" selectable>
              {r.notes || "—"}
            </T>
          </Col>
          <Col gap={space.xs}>
            <T v="overline" tone="muted">
              Source CSV
            </T>
            <T v="caption" tone="secondary" selectable>
              {r.sourceCsv || "—"}
            </T>
          </Col>
        </>
      ) : null}
    </Sheet>
  );
}
