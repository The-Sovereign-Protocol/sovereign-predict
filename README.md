# Sovereign Protocol (`sovereignpredict`)

Consumer-first, institutional-grade Solana **Discovery → Execution** terminal built for the Solana Perps & Prediction Markets Hackathon.

## Live Data & Architecture

- **Live Feeds & Enrichments:**
  - `GET /api/pumpfun/live`: DexScreener Solana boosted & active Pump.fun pair snapshot with automatic sandbox fallback.
  - `wss://pumpportal.fun/api/data`: Real-time Pump.fun token launch & graduation WebSocket stream (`PumpPortal WS` toggle).
  - `GET /api/pumpfun/enrich`: RugCheck risk summary + Solana RPC `getTokenLargestAccounts` / `getTokenSupply` + optional Solscan Pro v2 (`SOLSCAN_API_KEY`) holder & creator enrichment.
  - `GET /api/polymarket`: Polymarket Gamma API (`gamma-api.polymarket.com`) active 24h-volume markets with 1-click `Trade Arb` into LMSR binary markets.
  - `POST /api/rpc`: Hardened Solana Mainnet/Devnet JSON-RPC proxy + `POST /api/pm-amm/faucet` Devnet mUSDC faucet proxy.
- **`src/config/terms.ts` & `/glossary`:** Single source of truth for native trading terms (`Harvest`, `Ember Guard`, `Cooldown`, `Afterburn`, `Principal Pull`, `Burnout`, `Shock`, `Shock Test`, `Mindshare Score`, `Organic Co-Buy`, `Cabal Cluster`, `Alpha Confluence`, `Gate`, `Pillar`, `Lag`, `OG Pass`) with interactive hover tooltips.
- **`src/lib/exitEngine.ts` & `src/components/ExitPlanPanel.tsx`:** Collapsible Exit Plan inside `Place Order` (`Safe` / `Balanced` / `Aggressive`), `Harvest` clamped at `100`, `Ember Guard` with `< 3.5 pt` Shock gap warning, `Cooldown` entry lock, `Afterburn` peak trail, `Principal Pull` (`50%` at `2x`), live `Burnout` strip, **Shock Test** (`-3.5 / +3.5 / -7.0`) simulator, and Oracle Keeper trigger loop.
- **`src/lib/smartAlerts.ts` & `src/components/SmartAlertDrawer.tsx`:** Built-in & custom `[metric] [operator] [value] for [duration]` rules, per-alert cooldowns, Web Audio chime, and Telegram push (`POST /api/alerts/notify`).
- **`src/lib/screener/clusterDetector.ts` & `src/components/SmartMoneyPanel.tsx`:** Co-Buy & Cabal Cluster Detector (`0–100` score excluding CEX hot wallets) + Tracked Alpha Wallets + Helius webhook feed (`/api/webhooks/alpha`).
- **`src/components/PmAmmArena.tsx`:** On-chain Solana Devnet `$PREDICT pm-AMM` (`@pm-amm/sdk`) with browser Ephemeral Devnet Burner (`Keypair`), mUSDC faucet, and swap quotes.
- **`src/lib/ogPass.ts` & `/api/og-pass`:** Sovereign OG Pass utility access (unlocked by default so all pro tools work out of the box, with optional on-chain Metaplex Core check).
- **`src/lib/opportunityScanner.ts` & `OpportunityRadar`:** one cross-engine ranking — Attention Alpha (5/5 Gates + organic co-buy), Prediction Arb (spread **net of 2 % fees + slippage**), and pm-AMM LP (`fee yield − expected LVR` → `+EV YIELD` badge). Rescan is live; every card is 1-click loadable.
- **`src/lib/riskCopilot.ts` & `OrderTicketCard`:** pre-trade guardrail (Gate fails, Cabal ≥ 65, 5x liquidation proximity), 1 % / 2 % / 5 % **Safe Size** auto-sizer from the stop distance, "Apply guard" and a max-loss-vs-target **payoff bar** on every ticket.
- **`src/lib/binaryGuard.ts`:** automatic binary take-profit / stop-loss (default +20¢ / −10¢) evaluated on every odds tick, logged to the Oracle Keeper.
- **Mobile UX:** `MobileBottomNav` (Discover / Markets / pm-AMM / Portfolio) + a floating live-PnL ticket pill, and `MobileTradeSheet` (slide-up ticket) so no execution control is ever off-screen. Dense tables become thumb-friendly cards below `md`.
- **`src/lib/pmAmmStore.ts`:** shared pm-AMM ledger + pool snapshot so the arena, ticket, radar and portfolio stay in sync. The main ticket now binds to the pool **selected in the arena**, never blindly `markets[0]`.
- **`PmAmmPaperDesk`:** if the Devnet program is unreachable (locked-down network / RPC blocked), the arena swaps in a fully interactive labelled **paper pool** with the same pm-AMM maths, plus auto Devnet SOL top-up (`ensureDevnetSol`) and a paper fallback for swaps, LP, market creation and claims. No judge dead-ends.

## 60-Second Judge Demo Script

1. **Land** on the terminal. The *Best Setups Right Now* radar is the first card: three ranked setups (Attention Alpha, Prediction Arb, +EV pm-AMM liquidity) with Conviction / Safety scores.
2. Tap the **Judge Demo** bar's **step 1** (or any radar card) — the best Gate-passing signal loads into the ticket. On a phone the ticket slides up; on desktop it is the sticky right rail.
3. Tap **1 % risk** under *Safe size*. Amount, max loss and the red/green **payoff bar** update from the stop distance.
4. Open **Exit Plan → Shock Test** to see −3.5 / +3.5 / −7.0 outcomes before committing.
5. Hit **Long mindshare · guard armed**. The Oracle Keeper starts watching; the pill/Portfolio shows live PnL.
6. Switch to **Portfolio**: all three engines (Mindshare perps, LMSR binaries with auto take-profit/stop-loss, pm-AMM Devnet receipts) on one full-width dashboard, plus the keeper log.
7. Open **pm-AMM**: full-width arena. If your network can reach Devnet you get live pools, gas auto top-up and Blink preview; if not, the labelled **Paper pool** runs the same flow instantly.
8. Try **Smart-Money Radar → Hedge $TOKEN** on a Cabal cluster: it arms a **SHORT at 2x with a Safe exit plan**, instead of nudging you long.

> All balances are Devnet/paper. No real funds are ever moved.

## Plain-English Onboarding

Native fire terms now carry a plain-English translation everywhere
(`Harvest · Take Profit`, `Ember Guard · Stop Loss`, `Burnout · Liquidation`, …)
via `src/config/terms.ts → plain` and the tap-friendly `TermBadge`. The old
hover-only tooltips are now tap-to-open with viewport-safe placement on phones.

## Standalone Repo & Vercel Deployment Guide

1. **Install & Build Locally:**
   ```bash
   npm install   # .npmrc sets legacy-peer-deps=true for you
   npm run build
   npm run start
   ```
2. **Environment Variables (`.env.example`):**
   - Set `SOLANA_RPC_URL`, `SOLANA_DEVNET_RPC_URL` (Helius recommended), `SOLSCAN_API_KEY` (optional Solscan Pro v2 token holder & alpha wallet enrichment), and optionally `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `HELIUS_WEBHOOK_SECRET`, `NEXT_PUBLIC_SITE_URL` in Vercel.
   - `NEXT_PUBLIC_SITE_URL` is baked into Blink action URLs, the OG image and receipt links. Production uses `https://sovereign-predict-iota.vercel.app`; if you attach a custom domain, change this var and redeploy.
3. **`vercel.json` — manual deploys only:**
   - `"git": { "deploymentEnabled": false }` — this repo **never** auto-builds on push, on purpose. A day of small fixes cannot burn the Hobby plan's daily build quota.
   - Ship with `vercel --prod` (or the Vercel dashboard **Deploy** button). Never re-enable `deploymentEnabled` without a reason.
   - Live production: **https://sovereign-predict-iota.vercel.app**
   - Set `SOLANA_DEVNET_RPC_URL` (Helius recommended) so the pm-AMM arena and Blink actions resolve pools reliably in production.
4. **Judge wallet (optional, recommended for demos):**
   - `DEMO_WALLET_SECRET_KEY` (Vercel type: **Sensitive**) = base58 secret key of a **Devnet-only** funded wallet; `DEMO_WALLET_PUBLIC_KEY` = its address.
   - The connect sheet then offers one-tap **Hackathon Wallet** — no extension, no install. `/api/demo/wallet` serves the key to the browser so it can sign locally, so never put mainnet funds there.
   - Without the variable the app still works: it generates a local burner and the arena faucet tops it up.
   - Mobile wallet deep links are built in (Phantom, Solflare, Trust universal links; TokenPocket via injected provider).
5. **Wallet providers:** **WalletConnect via Reown AppKit** (`src/lib/reownAppKit.ts` + `src/lib/reownWalletAdapter.ts`), Phantom, Solflare, Trust, TokenPocket + the built-in Hackathon Wallet (`src/lib/hackathonWalletAdapter.ts`).
   WalletConnect is the phone path that works from plain iOS Safari: the modal lists 600+ wallets and deep-links into whichever one is installed, then signs back through `signTransaction` / `signMessage`, so the rest of the app keeps using `useWallet()` unchanged. It is loaded lazily (first tap only) to keep it out of the first-load bundle.
   Requires `NEXT_PUBLIC_REOWN_PROJECT_ID` (Vercel → Settings → Environment Variables, all environments), from dashboard.reown.com. Without it the row is hidden and nothing else changes.
   `NEXT_PUBLIC_SITE_URL` must match the domain the app is served from (`https://tsp-sp.vercel.app`) — it feeds the Reown metadata, the OG image and the Blink action URLs.
6. **Lint Note:**
   - Type-checking is verified via `npx tsc --noEmit`. ESLint (`next lint`) is not pre-configured with an `.eslintrc.json` file; `npm run build` compiles and validates TypeScript cleanly.
