// Copied from kronos_frontend/GraphQL/strategyControls.ts (used by app/(main)/archive/_components/main.tsx).
// Fields checked against Kronos_Backend apis/schema: query/archived_strategies.py, types/user_strategy_type.py,
// mutation/user/unarchive_strategy.py.
import { gql } from "@apollo/client";

// Restore an archived strategy back to the dashboard (does not redeploy).
export const UNARCHIVE_STRATEGY = gql`
  mutation UnarchiveStrategy($userStrategyId: String!) {
    UnarchiveStrategy(userStrategyId: $userStrategyId) {
      Response
    }
  }
`;

// List the current user's archived strategies (for the Archive tab).
export const GET_ARCHIVED_STRATEGIES = gql`
  query ArchivedStrategies {
    archivedStrategies {
      id
      name
      brokerName
      multiplyer
      isActive
      createdAt
      totalProfitLoss
      totalPositionCount
      strategy {
        id
        name
      }
    }
  }
`;
