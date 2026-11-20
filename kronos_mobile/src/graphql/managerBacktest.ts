// Copied from kronos_frontend/GraphQL/managerBacktestControls.ts (Manager Backtest tab).
// Fields checked against Kronos_Backend/apis/schema/query/manager_backtest_run{,s}.py and
// mutation/user/{run,cancel}_manager_backtest.py.
import { gql } from "@apollo/client";

export const MANAGER_BACKTEST_RUNS = gql`
  query ManagerBacktestRuns {
    managerBacktestRuns {
      id
      label
      status
      progressPct
      phase
      periodStart
      periodEnd
      createdAt
    }
  }
`;

export const MANAGER_BACKTEST_RUN = gql`
  query ManagerBacktestRun($runId: UUID!) {
    managerBacktestRun(runId: $runId) {
      id
      label
      status
      progressPct
      phase
      periodStart
      periodEnd
      createdAt
      params
      result
      error
      startedAt
      finishedAt
    }
  }
`;

// The mutation fields are registered under the CamelCase class name; aliased back to camelCase
// exactly as the web does, so response.data.runManagerBacktest reads the same.
export const RUN_MANAGER_BACKTEST = gql`
  mutation RunManagerBacktest(
    $periodStart: Date!
    $periodEnd: Date!
    $label: String
    $spreadPts: Float
    $slippagePts: Float
    $lots: Float
    $killSwitchUsd: Float
    $maxConcurrent: Int
    $regimeCadenceMin: Int
    $includeUngated: Boolean
  ) {
    runManagerBacktest: RunManagerBacktest(
      periodStart: $periodStart
      periodEnd: $periodEnd
      label: $label
      spreadPts: $spreadPts
      slippagePts: $slippagePts
      lots: $lots
      killSwitchUsd: $killSwitchUsd
      maxConcurrent: $maxConcurrent
      regimeCadenceMin: $regimeCadenceMin
      includeUngated: $includeUngated
    ) {
      ok
      runId
      error
    }
  }
`;

export const CANCEL_MANAGER_BACKTEST = gql`
  mutation CancelManagerBacktest($runId: UUID!) {
    cancelManagerBacktest: CancelManagerBacktest(runId: $runId) {
      ok
      error
    }
  }
`;
