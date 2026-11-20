// Copied from the inline gql in kronos_frontend/app/(main)/backtests/_components/main.tsx.
// Fields checked against Kronos_Backend apis/schema/query/all_backtest_report.py + types/backtest_report_type.py.
import { gql } from "@apollo/client";

export const ALL_BACKTEST_REPORT = gql`
  query AllBacktestReport {
    allBacktestReport {
      id
      strategyId
      strategyName
      runLabel
      periodStart
      periodEnd
      trades
      wins
      losses
      winRatePct
      pnlPts
      maxDdPts
      avgWinPts
      avgLossPts
      profitFactor
      expectancyPts
      sourceCsv
      notes
    }
  }
`;
