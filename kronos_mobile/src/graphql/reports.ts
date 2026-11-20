// Copied from kronos_frontend/GraphQL/reportsControls.ts (Reports tab: per-account realized PnL calendar).
// Fields checked against Kronos_Backend/apis/schema/query/pnl_calendar.py.
import { gql } from "@apollo/client";

export const PNL_CALENDAR = gql`
  query PnlCalendar($year: Int!, $month: Int!, $userBrokerId: UUID) {
    pnlCalendar(year: $year, month: $month, userBrokerId: $userBrokerId) {
      days {
        date
        pnlUsd
        trades
      }
      monthPnlUsd
      monthTrades
      winDays
      lossDays
      accounts {
        id
        label
        isActive
      }
    }
  }
`;
