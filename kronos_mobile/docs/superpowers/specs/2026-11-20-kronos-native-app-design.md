# Kronos native Android app: design

Date: 2026-11-20 · Status: draft for operator approval · Folder: `kronos_mobile/`

## Intent

The operator wants Kronos on their Android phone as a **real native app**, not the website in a frame.
On the phone they mostly **check P&L, watch open trades, and arm/disarm strategies**. They also want
**everything the web app does** available in the app ("everything"), a UI that looks good and is built for a
phone (they handed the look to the builder: "decide by yourself"), and **auto-login**: the app should never
make them type their password again after the first time.

Today (2026-11-19) the phone runs a Capacitor shell that loads `https://algorobos.com/dashboard`. That
shell is replaced by this app.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | New phone-only "Today" screen in the web app, plus a mobile pass over every web page; the shell keeps loading the site | One codebase, web deploys reach the app instantly; but it's still a web page | Recommended, not chosen |
| B | Mobile pass over the web pages only | Least new UI; the three jobs stay spread over two dense pages | Not chosen |
| **C** | **Separate native app (React Native) calling the GraphQL API directly** | Most native feel; a second codebase, so every future web feature has to be built twice | **Chosen by the operator** |

Scope options inside C: three jobs only, or **everything** (operator chose everything).

## Goals

1. Native Android app, package `com.algorobos.kronos`, name **Kronos**, installed on the operator's phone over USB.
2. **Feature parity with the web app's nav**: every read and every action that the web UI offers on the
   pages listed in *Screen map* exists in the app. Parity means same data and same actions, **not** the same
   layout; each screen is redesigned for a phone.
3. The three phone jobs are first-class: one tap to today's P&L and open trades, one tap to arm/disarm.
4. **Auto-login**: after one successful sign-in, the app signs itself back in whenever the 6-hour JWT expires,
   with no prompt, until the operator signs out or the password stops working.
5. Light and dark themes from the web's tv-tokens, following the phone's system setting (dark is the
   expected default on this phone).

## Non-goals

- iOS build, Play Store listing, over-the-air updates (EAS Update), push notifications, offline mode.
- The public landing page, `/admin` and `/accountprofile` (unlinked fossils in the web app; their admin query 400s).
- In-app handling of e-mailed links (`/verify-account/[token]`, `/reset-password/[token]`): "Forgot password"
  opens the website in the browser.
- **Any change to `kronos_frontend` or `Kronos_Backend`.** The app uses the API as it is today.

## Anti-goals (would make this a failure even if it works)

- The password stored anywhere except Android's encrypted keystore-backed storage, or ever logged.
- A strategy armed **LIVE**, or the master switch changed, by a single accidental tap.
- Automated tests or verification that **change production state** (arm modes, manager config, copy-trade
  settings, deployed strategies, backtest runs) without the operator's explicit per-action OK. The API is
  production and arm changes start/stop live trading containers.
- Showing P&L in the wrong unit or the wrong day (see *Constraints*).
- An action fired twice (double tap on submit, retry after an auth refresh).

## Constraints

- **API**: `https://app.algorobos.com/graphql/`, JWT in header `Authorization: JWT <token>`, 6 h expiry, no
  refresh tokens. Auth failures surface as GraphQL errors whose message *contains*
  `"Signature has expired"` or `"Authentication Failure : You must be signed in"` (possibly repeated, see
  `kronos_frontend/GraphQL/middleware.ts`). Native HTTP has no CORS, so no backend change is needed.
- `Login(email: String!, password: String!) { Response token }` returns `Response` containing `"Success"`
  on success. The web interpolates the password into the query string; **the app must use GraphQL variables**.
  `VerifyToken(token) { success }` checks a stored token.
- **Units and dates** (vault `70 Code Map/Units and Conventions.md`): P&L fields are points × lots unless the
  field is already USD (`pnlUsd`, `todayPnl`, …); `created_at` is stored as naive IST (−5:30); daily P&L is
  attributed by exit time. **Rule: for every number and date the app shows, copy the web's exact formatting
  and conversion code for that field**, so the app always matches the website.
- **Data freshness**: the web polls the dashboard positions every 3 s and copy-trade data every 3–30 s. The app
  polls the same queries at the same rates **only while the screen is focused and the app is in the
  foreground**, and offers pull-to-refresh everywhere.
- **Phone**: Xiaomi/POCO `22111317PI`, Android 14 (SDK 34), arm64. USB debugging and "Install via USB" are on;
  every `adb install` shows a prompt on the phone that cancels itself after ~10 s, so someone must tap Install.
- **Toolchain on the Mac**: Node 22, Android SDK (`~/Library/Android/sdk`, platforms 34–37), JDK 21 at
  `/opt/homebrew/opt/openjdk@21` (JDK 27 is too new for current Gradle), Maestro (`~/.maestro/bin`).

## Decisions

Operator's: approach C, scope "everything", look delegated to the builder, auto-login, Android phone.
Everything below marked *(builder's call)* was decided by Claude and can be revisited.

### Stack *(builder's call)*
- **Expo SDK 58 (React Native 0.88), TypeScript strict, expo-router** (file-based routes that mirror the
  web's). Built locally with `npx expo prebuild` + Gradle; the generated `android/` is not committed.
- **Apollo Client 3** (the web's client), `fetchPolicy: "no-cache"` where the web uses it.
- **GraphQL operations are copied** from `kronos_frontend` (`GraphQL/*Controls.ts` and the inline `gql` in
  page components) into `kronos_mobile/src/graphql/`, each file headed with the web source path it came
  from. Not shared via Metro across folders: a second copy of `graphql`/Apollo resolving from the web's
  `node_modules` is a known source of subtle breakage. Drift is the accepted cost of approach C.
- `expo-secure-store` for credentials and token; `react-native-webview` for charts; nothing else heavy.

### Auto-login *(builder's call)*
- After a successful sign-in, store `{email, password}` and the token in SecureStore (Android Keystore AES).
- **App start**: no stored credentials → login screen. Stored token → `VerifyToken`; if it fails, silently
  `Login` with the stored credentials; on success go straight to Home.
- **During use**: a GraphQL auth failure triggers **one** silent re-login, shared by all requests in flight
  (single-flight, so N parallel requests cause one `Login`), then the failed **query** is retried once.
  A failed **mutation** is *not* auto-retried, because the backend may already have applied it. The user
  sees "Session refreshed, tap again".
- If silent login is rejected (password changed) → wipe stored credentials, show login with a message.
- **Sign out** (Settings) wipes credentials and token. Network errors never wipe credentials.

### Navigation and screen map *(builder's call)*
Bottom tab bar with five tabs; everything else under **More**. The three phone jobs are the first two tabs.

| Tab / entry | Web source | Native screen (data + actions = web parity) |
|---|---|---|
| **Home** | `/dashboard` | Day P&L header (total, realized, open, per account, drawdown status). Accounts → strategies → open positions as cards (symbol, side, qty, entry, LTP, P&L, SL/TP triggers, orders on expand). Date picker. Every action on the web's strategy row: activate/deactivate, multiplier/lot, exit, archive, delete (confirm), open Strategy data. |
| **Manager** | `/manager` | Master switch (confirm), per-strategy cards with arm OFF/PAPER/LIVE (confirm on LIVE), today P&L, open count, desired state, last reason. Kill-switch and config editing, regime panel, regime history, manager action log. |
| **Reports** | `/reports` | P&L month calendar: month P&L, trades, win/loss days, account filter, tap a day for its detail. |
| **Chart** | `/chart` | XAUUSD candles with the web's overlays, timeframes and scroll-back history (`candles(before:)`). |
| **More** | — | List of the remaining sections + Settings. |
| More → Neymar, Neymar VIP | `/neymar-copy`, `/neymar-vip` | Home filtered to the copy source, Accounts/History tabs, Add Data, copy-trade lot/risk/equity dialogs. |
| More → Accounts | `/accounts`, `/accounts/[id]` | Broker accounts list + add/edit/archive, account analytics screen. |
| More → Marketplace | `/marketplace` | Deploy a strategy to an account. |
| More → Backtests | `/backtests` | Backtest report list and detail. |
| More → Signals | `/signals` | Signal month calendar + day drill-down. |
| More → Archive | `/archive` | Archived strategies, unarchive. |
| More → Manager Backtest | `/manager-backtest` | New run form, runs list, results + equity chart. |
| More → Settings | `/settings` | Everything on the web settings page (change password, …), theme, sign out, app version, "Open website". |
| (pushed) Strategy data | `/strategy-data?us=&view=` | Backtest / Paper / Live / Lab tabs, lot chips, month calendar, day chart, trade table. |
| Auth | `/login`, `/forget-password` | Native sign-in; "Forgot password" opens the website. |

### Look *(builder's call)*
- Colours, radii and type scale from the web's **tv-tokens** (`kronos_frontend/app/globals.css`,
  `lib/tvStyles.ts`), light and dark: e.g. dark `bg #12151F`, `surface #1A1E29`, accent `#2962FF`,
  up `#089981`, down `#F23645`. Same product, phone-native layout.
- Phone patterns: cards instead of wide tables (a horizontally scrollable table only where the data is
  genuinely tabular, e.g. trade lists), bottom sheets for forms and dialogs, sticky headers, 44 dp minimum
  touch targets, safe-area insets, skeleton loading, empty and error states with retry, tabular numerals for
  prices and P&L.
- App icon and splash: the K-candles logo on `#1E222D` (already generated for the shell; reuse the source PNG).

### Charts *(builder's call)*
One `ChartView` component: **TradingView lightweight-charts in a WebView**, with the library script bundled in
the app (no CDN at runtime), fed data from React Native. Used for the candle chart, day charts and equity
curves. Same library and styling as the web, so charts look identical. Calendars are native views, not charts.

### Safety on money-moving actions *(builder's call)*
Confirmation sheet for: arm → LIVE, master switch, kill-switch/config changes, exit, delete, deploy,
copy-trade risk/lot changes. Submit buttons disable while a mutation is in flight.

## Verification

- **Unit tests** (jest-expo): session logic (start-up paths, single-flight re-login, query retried / mutation
  not retried, wipe rules) and every copied formatter/converter, checked against the web function on the
  same inputs.
- **Typecheck + lint** clean.
- **On the phone**, read-only against production: the operator signs in once by hand (Claude has no
  credentials); then every screen is opened via Maestro flows or `adb`, and a screenshot is compared with the
  website's numbers for the same moment (Home P&L and positions, Manager arm states, Reports month total).
- Kill and restart the app → it opens signed in. Auto-login after expiry is proven in unit tests with a
  mocked API; on the device, by deleting the stored token and confirming the app signs in silently.
- **Mutations are never exercised against production in automated runs.** They're covered by tests with a
  mocked Apollo link. Any live check of an action needs the operator's OK for that specific action.

## Build and install

- Release APK, signed with a keystore created on the Mac **outside the repo** (passwords outside git), built
  with JDK 21, installed with `adb install` (operator taps Install on the phone).
- The Capacitor shell has the same package id but a different signing key, so it's uninstalled first.
- A short `kronos_mobile/README.md` with build/install steps, and a vault note update
  (`10 Architecture/Kronos Mobile App.md`, Timeline row), per the standing vault rule.

## Decisions after the builder check (2026-11-20, operator: "decide everything yourself")

1. **Swap timing**: the Capacitor shell stays on the phone until the native app has full parity. Then the shell
   is uninstalled and the native app installed in one go. No interim `.dev` package id.
2. **Money-moving actions**: verified with mocked tests only, plus **one supervised live check** with the
   operator present before handover: arm an OFF strategy → PAPER → back to OFF. Nothing else is exercised
   against production.
3. **Polling**: the web's *real* intervals, read from code: dashboard `GetUserData` 15 s, copy-trade equity 3 s,
   copy-trade history 30 s, manager 30 s, chart 10 s. (The "3 s" in Constraints above was wrong.)
4. **No fingerprint/screen-lock gate** (not requested). The confirmation sheets are the only guard.
5. **Signing**: release APK signed with the app's own key (`~/.android/kronos-release.keystore`, passwords in
   `~/.gradle/gradle.properties`, both outside the repo), applied by `plugins/withReleaseSigning.js`. The Expo
   template's debug key is public, and an update signed with it could read the saved password.
6. **Delivery**: screens built by a parallel multi-agent workflow (one builder + one adversarial reviewer per
   area) against `AGENTS.md`, then device verification.

## Left to the builder

- The exact inventory of fields and actions per web page (read the page code; parity is the rule).
- Component structure, state handling, the copy of each formatter, folder layout inside `src/`.
- Polling helper, chart bridge protocol, Maestro flow layout, skeleton/empty-state design.
- Order in which screens are built (suggested: auth/session → Home → Manager → Reports → Chart → the rest).
