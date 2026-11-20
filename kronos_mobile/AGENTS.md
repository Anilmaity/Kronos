# Kronos mobile: rules for anyone building screens

Native Android app (Expo SDK 58, React Native 0.88, TypeScript strict, expo-router) that ports the Kronos
web dashboard (`../kronos_frontend`, Next.js) to a phone. Design: `docs/superpowers/specs/2026-11-20-kronos-native-app-design.md`.

## Expo has changed: do not trust your training data
Expo ships breaking changes every SDK release. Before using an Expo/RN API you are unsure of, fetch the SDK 58
docs (`https://docs.expo.dev/versions/v58.0.0/...`, append `.md`) or `https://docs.expo.dev/llms.txt`.
SDK 56+: never import `@react-navigation/*`; use `expo-router`, `expo-router/react-navigation`, `expo-router/js-tabs`.

## Commands
```bash
npx tsc --noEmit          # typecheck (must be clean for your files)
npx expo lint             # lint (no errors)
npx jest <path>           # tests
```
**Do not add or upgrade dependencies** (no `npm install`, no `npx expo install`). Everything needed is installed:
expo-router, @apollo/client 3, graphql, expo-secure-store, react-native-webview, @expo/vector-icons (Feather),
@react-native-community/datetimepicker, react-native-safe-area-context, jest-expo, @testing-library/react-native.
If you truly need another package, stop and report it instead.

## Parity is the rule
Each native screen must offer **every read and every action** the matching web page offers (same data, same
mutations, same validation and guards), redesigned for a phone. Read the web page's components end to end before
building. Exceptions are only those listed in the design doc (no landing page, `/admin`, `/accountprofile`,
e-mailed-link pages).

- **Copy the web's formatting and conversion code exactly** for every number and date (P&L units, rounding, sign,
  timezone handling, `localDateKey`, IST offsets). Trust the web code over assumptions; see the vault note
  `/Users/anil/Projects/KronosVault/70 Code Map/Units and Conventions.md`.
- **Copy GraphQL operations** from the web (`../kronos_frontend/GraphQL/*Controls.ts` and inline `gql` in page
  components) into `src/graphql/<area>.ts`, with a comment naming the web source file. Use GraphQL **variables**,
  never string interpolation, even where the web interpolates.
- **Polling**: use `usePolling(fn, ms)` from `@/lib/usePolling` with the web's real interval for that data (read
  the web's `setInterval`/`pollInterval`). It pauses when the screen is unfocused or the app is backgrounded.
  Every screen also gets pull-to-refresh (`Screen onRefresh`).

## Safety (production API, live trading)
- The API is **production**. Never call it yourself (no curl, no scripts, no running the app against it).
  Work from the web and backend source (`../Kronos_Backend/apis/schema/**` for exact field names/types).
- Money-moving or destructive actions **must** go through `ConfirmSheet`: arm → LIVE, master switch, kill-switch
  or manager config changes, exit/close, delete, archive, deploy, copy-trade lot/risk changes, anything the web
  confirms. Switching a strategy to OFF or PAPER needs no confirmation.
- Never fire a mutation twice: disable the trigger while in flight (`Button loading`, `ConfirmSheet` does it).
- A mutation may reject with "Session refreshed, tap again" (`SESSION_REFRESHED` in `@/lib/apollo`): it was NOT
  applied. Show the message (`toast.error(errorMessage(e))`); do not retry automatically.

## Building blocks (use these; do not edit them)
- `@/components/ui`: `Screen`, `Card`, `T` (text variants + tones), `Pnl`, `Row`, `Col`, `Stat`, `KV`,
  `SectionHeader`, `Divider`, `Button`, `IconButton`, `Chip`, `Segmented`, `Badge`, `Field`, `SwitchRow`,
  `ListItem`, `DateField`, `Skeleton`, `LoadingCards`, `ErrorState`, `EmptyState`, `Sheet`, `ConfirmSheet`,
  `Feather`, `signTone()`.
- `@/components/chart/ChartView`: lightweight-charts v5 in a WebView. Build `series` exactly as the web builds
  them (`type: "Candlestick" | "Line" | ...`, `data`, `options`, `markers`, `priceLines`), `range="keep"` +
  `onReachLeftEdge` for scroll-back history.
- `@/lib/theme` (`useTheme().c` palette, `space`, `radius`, `font`, `TOUCH`), `@/lib/apollo` (`client`),
  `@/lib/toast` (`toast`, `errorMessage`), `@/lib/usePolling`, `@/lib/session` (`signOut`), `@/lib/config` (`WEB_URL`).
- Apollo hooks (`useQuery`, `useMutation`, `useLazyQuery`) or `client.query/mutate`, as you prefer. The client's
  default fetchPolicy is network-only; errors reject (Apollo's default errorPolicy), like the web.

If you need a shared building block that doesn't exist, make it inside your own feature folder.
`src/components/**`, `src/lib/**`, `src/app/_layout.tsx` and `src/app/(tabs)/_layout.tsx` belong to the app
owner: don't change them. Set a screen's header title or buttons with `<Stack.Screen options={...} />` inside
your screen file.

## Look
Phone-native, not a shrunken desktop: cards instead of wide tables (a horizontally scrolling table only for
genuinely tabular lists), bottom sheets for forms, the most important number first and large, secondary
details behind a tap. Colours only from the theme (both light and dark must work); P&L green `c.up` / red
`c.down` via `Pnl` or `signTone`. Tabular numerals (`T num`) for prices and money. 44 dp touch targets.
Every screen has loading (skeleton), empty and error (with retry) states.

## Routes (contract between screens)
| Route | Params | Owner area |
|---|---|---|
| `/` (tab Home) | — | home |
| `/neymar-copy`, `/neymar-vip` | — | home |
| `/manager` (tab), `/manager-backtest` | — | manager |
| `/reports` (tab), `/signals`, `/strategy-data` | strategy-data: `us` = UserStrategy id, `view` = `backtest`\|`paper`\|`live`\|`lab` (as the web's query string) | calendars |
| `/chart` (tab), `/accounts`, `/accounts/[id]` | `[id]` = UserBroker id (as the web) | chart+accounts |
| `/marketplace`, `/backtests`, `/archive`, `/settings` | — | misc |

Navigate with `router.push({ pathname: "/strategy-data", params: { us, view } })` etc.

## Tests
Put tests next to your code in `__tests__/`. At minimum: every ported formatter/converter (expected outputs
derived from the web code) and any non-trivial state logic. UI snapshot tests are not wanted.
