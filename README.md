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

## Standalone Repo & Vercel Deployment Guide

1. **Install & Build Locally:**
   ```bash
   npm install --legacy-peer-deps   # .npmrc already sets legacy-peer-deps=true
   npm run build
   npm run start
   ```
2. **Environment Variables (`.env.example`):**
   - Set `SOLANA_RPC_URL`, `SOLANA_DEVNET_RPC_URL` (Helius recommended), `SOLSCAN_API_KEY` (optional Solscan Pro v2 token holder & alpha wallet enrichment), and optionally `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `HELIUS_WEBHOOK_SECRET`, `NEXT_PUBLIC_SITE_URL` in Vercel.
3. **Important `vercel.json` Note:**
   - Currently `vercel.json` sets `"git": { "deploymentEnabled": false }` to prevent unintended auto-deploys from the parent monorepo. When you push this folder into its **own standalone GitHub repo**, remove `vercel.json` (or set `"deploymentEnabled": true`) if you want Vercel to auto-deploy on every `git push`.
4. **Lint Note:**
   - Type-checking is verified via `npx tsc --noEmit`. ESLint (`next lint`) is not pre-configured with an `.eslintrc.json` file; `npm run build` compiles and validates TypeScript cleanly.
