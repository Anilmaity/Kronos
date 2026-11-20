// One strategy row of the web dashboard (StrategyTableRow.tsx + StrategyBox.tsx + PositionRows.tsx) as a
// phone card: name, status and P&L on top, open positions always visible, details / closed positions /
// orders / triggers behind a tap, every row action in the ⋯ sheet.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Badge, Button, Card, Col, Divider, Feather, IconButton, KV, Pnl, Row, T } from "@/components/ui";
import { radius, space, useTheme } from "@/lib/theme";
import { ddStatusLabel, formatLot, formatUsd } from "@/features/copytrade/risk";
import { dateFormatter, formatCapital, formatCapitalWithoutSymbol, formatTime12h, rowPnl } from "./format";
import {
  brokerLabel,
  closedOpen,
  isOpen,
  orderAmount,
  pendingExits,
  positionEntry,
  positionSide,
  requiredCapital,
  triggerValue,
  type Broker,
  type Position,
  type UserStrategy,
} from "./model";
import { StrategyActions, type Panel } from "./StrategyActions";

function Mini({ label, value }: { label: string; value: string }) {
  return (
    // 4 × 56 dp + gaps fits one line inside a position card at 360 dp.
    <View style={{ flexGrow: 1, minWidth: 56, gap: 1 }}>
      <T v="overline" tone="muted">
        {label}
      </T>
      <T v="caption" num style={{ fontWeight: "600" }}>
        {value}
      </T>
    </View>
  );
}

function PositionCard({ pos }: { pos: Position }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const side = positionSide(pos);
  const live = isOpen(pos);
  const exits = live ? pendingExits(pos) : [];
  return (
    <Pressable
      onPress={() => setOpen((o) => !o)}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, padding: space.md, gap: space.sm, opacity: live ? 1 : 0.85 }}
    >
      <Row justify="space-between">
        <Row gap={6} style={{ flexShrink: 1 }}>
          <T style={{ fontWeight: "700" }}>{pos.symbol}</T>
          {side ? <Badge label={side} tone={side === "BUY" ? "up" : "down"} /> : null}
          {!live ? <Badge label="Closed" /> : null}
        </Row>
        <Row gap={6}>
          <Pnl value={pos.profitLoss} v="heading">
            {Number(pos.profitLoss).toFixed(2)}
          </Pnl>
          <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color={c.text3} />
        </Row>
      </Row>
      <Row wrap gap={space.md} align="flex-start">
        <Mini label="Qty" value={String(pos.quantity)} />
        <Mini label="Entry $" value={String(positionEntry(pos))} />
        <Mini label="LTP $" value={String(pos.ltp)} />
        <Mini label="Val $" value={formatCapitalWithoutSymbol(pos.totalValue)} />
      </Row>
      {exits.length > 0 && (
        <Row wrap gap={6}>
          {exits.map((e, i) => (
            <Badge key={i} label={`${e.label} ${e.value}`} tone={e.kind === "tp" ? "up" : e.kind === "sl" ? "down" : "warn"} />
          ))}
        </Row>
      )}
      {open && (
        <Col gap={space.sm}>
          <Divider />
          <T v="overline" tone="muted">
            Orders · {pos.symbol}
          </T>
          {pos.Orders.length === 0 ? (
            <T v="caption" tone="muted">
              No orders
            </T>
          ) : (
            pos.Orders.map((o) => (
              <View key={o.id} style={{ gap: 2 }}>
                <Row justify="space-between">
                  <T v="caption" style={{ fontWeight: "700" }}>
                    {o.condition}
                  </T>
                  <T v="caption" num>
                    ${formatCapitalWithoutSymbol(orderAmount(o))}
                  </T>
                </Row>
                <T v="caption" tone="secondary" num>
                  {dateFormatter(o.createdAt)} {formatTime12h(o.createdAt)} · {o.symbol} · {String(o.quantity)} @ ${String(o.price)}
                </T>
                {o.reason ? (
                  <T v="caption" tone="muted">
                    {o.reason}
                  </T>
                ) : null}
              </View>
            ))
          )}
          <Divider />
          <T v="overline" tone="muted">
            Triggers · {pos.symbol}
          </T>
          {pos.triggers.length === 0 ? (
            <T v="caption" tone="muted">
              No triggers
            </T>
          ) : (
            pos.triggers.map((t) => (
              <Row key={t.id} justify="space-between" align="flex-start">
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="caption" style={{ fontWeight: "700" }}>
                    {t.triggerType}
                    {t.orderType === "TIME_EXIT" ? " · TIME_EXIT" : ""}
                  </T>
                  <T v="caption" tone="muted" num>
                    {dateFormatter(t.createdAt)} {formatTime12h(t.modifiedAt)} · qty {String(t.quantity)}
                  </T>
                </View>
                <View style={{ alignItems: "flex-end", gap: 2 }}>
                  <T v="caption" num style={{ fontWeight: "600" }}>
                    {triggerValue(t)}
                  </T>
                  <Badge label={t.status} tone={t.status === "PENDING" ? "accent" : t.status === "TRIGGERED" ? "warn" : "muted"} />
                </View>
              </Row>
            ))
          )}
        </Col>
      )}
    </Pressable>
  );
}

type Props = {
  us: UserStrategy;
  broker: Broker;
  index: number;
  copyTrade: boolean;
  onChanged: () => void;
  onRemove: () => void;
};

export function StrategyCard({ us, broker, index, copyTrade, onChanged, onRemove }: Props) {
  const { c } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const account = brokerLabel(broker);
  const dd = ddStatusLabel(broker.ddStatus);
  const split = copyTrade ? closedOpen(us) : null;
  const total = Number(us.totalProfitLoss ?? 0);
  const positions = us.positions ?? [];
  const openPositions = positions.filter(isOpen);
  const closedPositions = positions.filter((p) => !isOpen(p));
  const status = <Badge label={us.isActive ? "Running" : "Paused"} tone={us.isActive ? "up" : "muted"} />;

  return (
    <Card style={{ gap: space.md }}>
      <Row justify="space-between" align="flex-start">
        <Pressable onPress={() => setExpanded((e) => !e)} accessibilityRole="button" accessibilityState={{ expanded }} style={{ flex: 1, gap: 4, minHeight: 44 }}>
          <Row gap={6}>
            <T v="caption" tone="muted" num>
              #{index + 1}
            </T>
            <T v="heading" style={{ flexShrink: 1 }} numberOfLines={2}>
              {copyTrade ? account : us.name}
            </T>
            <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={c.text3} />
          </Row>
          <Row wrap gap={6}>
            {status}
            {copyTrade ? <Badge label={formatLot(us.lotSize)} tone="accent" /> : <Badge label={`${us.multiplyer}x`} tone="accent" />}
            {!copyTrade ? (
              <T v="caption" tone="muted" numberOfLines={1}>
                {account}
              </T>
            ) : null}
            {dd ? <Badge label={dd.text} tone={dd.tone} /> : null}
          </Row>
        </Pressable>
        <Pnl value={total} v="title">
          {rowPnl(total)}
        </Pnl>
        <IconButton icon="more-vertical" label={`Actions for ${copyTrade ? account : us.name}`} onPress={() => setPanel("menu")} />
      </Row>
      {/* Own line, so the name keeps its width at 360 dp (the split alone is ~200 dp wide). */}
      <Row justify="space-between" wrap gap={space.sm}>
        <T v="caption" tone="muted" num>
          Open · Total {us.activePositionsCount} | {us.totalPositionCount}
        </T>
        {split ? (
          <T v="caption" tone="muted" num>
            Closed {rowPnl(split.closed)} · Open {rowPnl(split.open)}
          </T>
        ) : null}
      </Row>

      {copyTrade && (
        <View style={{ gap: 2 }}>
          <KV
            label="Trade SL"
            value={`${us.tradeSlUsd ? `$${formatUsd(us.tradeSlUsd)}` : "Channel SL"} · max $${us.maxSlPerTradeUsd ? formatUsd(us.maxSlPerTradeUsd) : "90"}/trade`}
          />
          <KV
            label="Daily DD"
            value={[broker.dailyDdOffset ? `$${formatUsd(broker.dailyDdOffset)}` : "—", broker.dailyDdFloor ? `floor ${formatUsd(broker.dailyDdFloor)}` : null].filter(Boolean).join(" · ")}
          />
          <KV
            label="Max DD"
            value={[broker.maxDdOffset ? `$${formatUsd(broker.maxDdOffset)}` : "—", broker.maxDdFloor ? `floor ${formatUsd(broker.maxDdFloor)}` : null].filter(Boolean).join(" · ")}
          />
          {broker.ddEquity ? <KV label="Equity" value={formatUsd(broker.ddEquity)} /> : null}
        </View>
      )}

      {openPositions.map((p) => (
        <PositionCard key={p.id} pos={p} />
      ))}

      {expanded && (
        <Col gap={space.md}>
          <Divider />
          <View style={{ gap: 2 }}>
            <KV label="Deployed On" value={dateFormatter(us.createdAt)} />
            <KV label="Required Capital" value={formatCapital(requiredCapital(us))} />
            <KV label="Broker" value={account} />
            <KV label="Account Holder Name" value={broker.accountHolderName ?? ""} />
            <KV label="Available Capital" value={formatCapital(parseFloat(broker.marginAvailable ?? ""))} />
            <KV label={copyTrade ? "Price" : "Multiplier"} value={copyTrade ? formatLot(us.lotSize) : `${us.multiplyer}x`} />
            {copyTrade && (
              <>
                <KV
                  label="Trade SL"
                  value={us.tradeSlUsd ? `$${formatUsd(us.tradeSlUsd)} per signal · max $${formatUsd(us.maxSlPerTradeUsd)} per stop` : "Channel SL"}
                />
                <KV label="Daily drawdown" value={broker.dailyDdOffset ? `$${formatUsd(broker.dailyDdOffset)} · floor ${formatUsd(broker.dailyDdFloor)}` : "—"} />
                <KV label="Max drawdown" value={broker.maxDdOffset ? `$${formatUsd(broker.maxDdOffset)} · floor ${formatUsd(broker.maxDdFloor)}` : "—"} />
              </>
            )}
          </View>
          <Row wrap gap={space.sm}>
            {copyTrade ? (
              <>
                <Button small variant="secondary" icon="tag" title="Edit price" onPress={() => setPanel("price")} />
                <Button small variant="secondary" icon="shield" title="Edit SL & drawdown" onPress={() => setPanel("risk")} />
              </>
            ) : (
              <Button small variant="secondary" icon="layers" title="Change multiplier" onPress={() => setPanel("multiplier")} />
            )}
          </Row>
          {closedPositions.length > 0 && (
            <>
              <T v="overline" tone="muted">
                Closed positions
              </T>
              {closedPositions.map((p) => (
                <PositionCard key={p.id} pos={p} />
              ))}
            </>
          )}
          {positions.length === 0 ? (
            <T tone="muted" style={{ textAlign: "center" }}>
              No Positions Available
            </T>
          ) : (
            <Row justify="flex-end" gap={space.sm}>
              <T v="label" tone="muted">
                Total P&L:
              </T>
              <Pnl value={total}>{total.toFixed(2)}</Pnl>
            </Row>
          )}
        </Col>
      )}

      <StrategyActions us={us} broker={broker} copyTrade={copyTrade} panel={panel} setPanel={setPanel} onChanged={onChanged} onRemove={onRemove} />
    </Card>
  );
}
