// Telegram copy-trade tabs (Neymar / Neymar VIP).
// Sources: kronos_frontend/GraphQL/strategyControls.ts and the inline GET_HISTORY in
// kronos_frontend/app/(main)/dashboard/_components/CopyTradeHistory.tsx.
// Fields checked against Kronos_Backend/apis/schema/mutation/user/{add_copy_trade_account,
// set_copy_trade_lot,update_copy_trade_risk}.py and query/copy_trade_history.py.
import { gql } from "@apollo/client";

// Add a broker account to a copy-trade tab at a fixed total lot per signal.
export const ADD_COPY_TRADE_ACCOUNT = gql`
  mutation AddCopyTradeAccount(
    $source: String!
    $userBrokerId: String!
    $lotSize: Float!
    $tradeSlUsd: Float
    $maxSlPerTradeUsd: Float
    $dailyDdFloor: Float
    $maxDdFloor: Float
    $dailyDdOffset: Float
    $maxDdOffset: Float
  ) {
    AddCopyTradeAccount(
      source: $source
      userBrokerId: $userBrokerId
      lotSize: $lotSize
      tradeSlUsd: $tradeSlUsd
      maxSlPerTradeUsd: $maxSlPerTradeUsd
      dailyDdFloor: $dailyDdFloor
      maxDdFloor: $maxDdFloor
      dailyDdOffset: $dailyDdOffset
      maxDdOffset: $maxDdOffset
    ) {
      Ok
      Response
    }
  }
`;

// Change a copy-trade account's fixed total lot ("Price").
export const SET_COPY_TRADE_LOT = gql`
  mutation SetCopyTradeLot($userStrategyId: String!, $lotSize: Float!) {
    SetCopyTradeLot(userStrategyId: $userStrategyId, lotSize: $lotSize) {
      Ok
      Response
    }
  }
`;

// Accounts for the "Add Data" picker, with what each is already deployed to.
export const GET_COPY_TRADE_ACCOUNT_OPTIONS = gql`
  query GetCopyTradeAccountOptions {
    getuserdata {
      userbrokers {
        id
        label
        name
        accountHolderName
        metaAccountId
        hasToken
        isActive
        ddEquity
        userstrategys {
          id
          strategy {
            id
          }
        }
      }
    }
  }
`;

// Trade SL + the account's Daily / Max drawdown. Every field is sent; null clears it.
export const UPDATE_COPY_TRADE_RISK = gql`
  mutation UpdateCopyTradeRisk(
    $userStrategyId: String!
    $tradeSlUsd: Float
    $maxSlPerTradeUsd: Float
    $dailyDdFloor: Float
    $maxDdFloor: Float
    $dailyDdOffset: Float
    $maxDdOffset: Float
  ) {
    UpdateCopyTradeRisk(
      userStrategyId: $userStrategyId
      tradeSlUsd: $tradeSlUsd
      maxSlPerTradeUsd: $maxSlPerTradeUsd
      dailyDdFloor: $dailyDdFloor
      maxDdFloor: $maxDdFloor
      dailyDdOffset: $dailyDdOffset
      maxDdOffset: $maxDdOffset
    ) {
      Ok
      Response
    }
  }
`;

// Live equity + drawdown state per account (polled every 3 s on the Neymar tabs).
export const GET_COPY_TRADE_EQUITY = gql`
  query GetCopyTradeEquity {
    getuserdata {
      userbrokers {
        id
        ddEquity
        ddEquityAt
        ddStatus
        ddBlockedDay
        dailyDdFloor
        maxDdFloor
      }
    }
  }
`;

// Every signal the channel posted, with the orders each account placed.
export const COPY_TRADE_HISTORY = gql`
  query CopyTradeHistory($source: String!, $days: Int) {
    copyTradeHistory(source: $source, days: $days) {
      msgId
      postedAt
      side
      entryLow
      entryHigh
      sl
      tps
      totalVolume
      status
      closeReason
      realizedPnl
      closedAt
      raw
      traded
      rejectionReason
      orders {
        account
        tpIndex
        kind
        volume
        entry
        fillPrice
        sl
        tp
        brokerState
        realizedPnl
        createdAt
        closedAt
        ticketId
      }
    }
  }
`;
