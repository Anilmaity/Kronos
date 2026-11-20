// Copied from kronos_frontend/app/(main)/chart/_components/main.tsx (CANDLES_QUERY).
// Backend: Kronos_Backend/apis/schema/query/get_candles.py (GetCandles.candles, OANDA REST mid prices).
import { gql } from "@apollo/client";

export const CANDLES_QUERY = gql`
  query Candles($symbol: String!, $interval: String!, $limit: Int, $before: Int) {
    candles(symbol: $symbol, interval: $interval, limit: $limit, before: $before) {
      time
      open
      high
      low
      close
    }
  }
`;
