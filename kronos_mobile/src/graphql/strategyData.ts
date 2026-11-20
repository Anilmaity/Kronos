// Copied from kronos_frontend/GraphQL/strategyDataControls.ts and the inline CANDLES query in
// kronos_frontend/app/(main)/strategy-data/_components/DayChart.tsx. Fields checked against
// Kronos_Backend/apis/schema/query/strategy_trades.py, mutation/user/run_strategy_backtest.py, query/get_candles.py.
import { gql } from "@apollo/client";

// Backtest | Paper | Live | Lab trade list for one deployed strategy (/strategy-data).
export const STRATEGY_TRADES = gql`
  query StrategyTrades($userStrategyId: UUID!, $kind: String!, $year: Int!, $month: Int!) {
    strategyTrades(userStrategyId: $userStrategyId, kind: $kind, year: $year, month: $month) {
      kind
      status
      progressPct
      error
      periodStart
      periodEnd
      baseLot
      trades {
        entryTime
        exitTime
        side
        entryPrice
        exitPrice
        stopLoss
        takeProfit
        pnlUsd
        outcome
        note
      }
    }
  }
`;

// Registered under the CamelCase class name (auto-discovery convention).
export const RUN_STRATEGY_BACKTEST = gql`
  mutation RunStrategyBacktest($userStrategyId: UUID!) {
    runStrategyBacktest: RunStrategyBacktest(userStrategyId: $userStrategyId) {
      ok
      runId
      error
    }
  }
`;

// 1-minute XAU_USD candles ending before `before` (unix seconds): one UTC day for the day chart.
export const DAY_CANDLES = gql`
  query DayCandles($before: Int) {
    candles(symbol: "XAU_USD", interval: "1m", limit: 1440, before: $before) {
      time
      open
      high
      low
      close
    }
  }
`;
