// Copied from the inline QUERY in kronos_frontend/app/(main)/signals/_components/main.tsx.
// Fields checked against Kronos_Backend/apis/schema/query/all_strategy_signal.py + types/strategy_signal_type.py.
import { gql } from "@apollo/client";

export const ALL_STRATEGY_SIGNAL = gql`
  query AllStrategySignal($since: DateTime, $until: DateTime, $limit: Int) {
    allStrategySignal(since: $since, until: $until, limit: $limit) {
      id
      symbol
      side
      entryPrice
      stopLoss
      takeProfit
      reason
      status
      rejectionReason
      signalAt
      strategyName
      strategyId
      positionId
    }
  }
`;
