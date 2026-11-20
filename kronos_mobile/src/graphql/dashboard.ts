// Dashboard (Home) operations.
// Sources: kronos_frontend/app/(main)/dashboard/_components/StrategyTable.tsx (inline GetUserData)
// and kronos_frontend/GraphQL/strategyControls.ts (row actions).
// Fields checked against Kronos_Backend/apis/schema/types/{user,user_broker,user_strategy,position}_type.py.
import { gql } from "@apollo/client";

// Same selection as the web, plus two fields the phone needs to show a position's side and a
// TIME_EXIT trigger: Position.avgSellPrice (a short has avgBuyPrice 0) and Trigger.orderType.
export const GET_USER_DATA = gql`
  query GetUserData($userstrategyIds: [UUID!]!, $date: Date!) {
    getuserdata {
      userbrokers {
        id
        isActive
        name
        label
        accountHolderName
        marginAvailable
        dailyDdFloor
        maxDdFloor
        dailyDdOffset
        maxDdOffset
        ddStatus
        ddEquity
        ddEquityAt
        ddBlockedDay
        userstrategys {
          id
          name
          isActive
          multiplyer
          lotSize
          tradeSlUsd
          maxSlPerTradeUsd
          createdAt
          activePositionsCount(date: $date)
          totalPositionCount(date: $date)
          totalProfitLoss(date: $date)
          realizedProfitLoss(date: $date)
          strategy {
            id
            isActive
            capitalRequired
          }
          positions(userstrategyIds: $userstrategyIds, date: $date) {
            id
            symbol
            quantity
            profitLoss
            avgBuyPrice
            avgSellPrice
            totalValue
            ltp
            triggers {
              id
              createdAt
              modifiedAt
              triggerType
              triggerPrice
              orderType
              side
              status
              quantity
            }
            Orders {
              id
              createdAt
              symbol
              price
              condition
              quantity
              orderType
              status
              reason
            }
          }
        }
      }
    }
  }
`;

// Pause / resume a user strategy. Sets UserStrategy.is_active.
export const CHANGE_STRATEGY_STATUS = gql`
  mutation ChangeStrategyStatus($userStrategyId: String!, $status: Boolean!) {
    ChangeStrategyStatus(userStrategyId: $userStrategyId, status: $status) {
      Response
    }
  }
`;

// Position-size multiplier for future entries. Sets UserStrategy.multiplyer.
export const SET_USER_STRATEGY_MULTIPLIER = gql`
  mutation SetUserStrategyMultiplier($userStrategyId: String!, $multiplier: Int!) {
    SetUserStrategyMultiplier(userStrategyId: $userStrategyId, multiplier: $multiplier) {
      Response
    }
  }
`;

// Stop / flatten: close all open positions for the strategy.
export const EXIT_STRATEGY = gql`
  mutation ExitStrategy($strategyId: String!, $brokerCredId: String!) {
    ExitStrategy(strategyId: $strategyId, brokerCredId: $brokerCredId) {
      Response
      Ok
    }
  }
`;

// Delete a user strategy.
export const DELETE_USER_STRATEGY = gql`
  mutation DeleteUserStrategy($id: String!) {
    DeleteUserStrategy(id: $id) {
      Response
    }
  }
`;

// Archive a user strategy: auto-stops it and hides it from the dashboard.
// Blocked by the backend when an open position exists.
export const ARCHIVE_STRATEGY = gql`
  mutation ArchiveStrategy($userStrategyId: String!) {
    ArchiveStrategy(userStrategyId: $userStrategyId) {
      Response
    }
  }
`;
