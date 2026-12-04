# Sovereign Protocol (`sovereign-predict`)

Consumer-first Solana **Discovery → Execution** terminal for the Solana Perps & Prediction Markets Hackathon.

## Judge-safe data policy

This build treats fabricated production market data as a hard failure:

- **No seeded tokens, synthetic trades, fake users, fake leaderboards, simulated market prices, or fabricated transaction hashes.**
- **No fallback market numbers.** Failed live requests return empty arrays and an error. The UI renders an empty state, the reason, and a retry action.
- Every market number is labeled **LIVE** or **DERIVED**. Derived values use only current live inputs and expose that fact in the UI/glossary.
- **Simulation Mode (paper trading)** is off by default. When explicitly enabled, market data is still live; only fills and positions are paper. Positions live in browser `localStorage`, are tagged `SIM`, show a persistent **“SIMULATION — trades are not on-chain”** banner, and never enter the Reality Ledger.
- Features without a wired live source were removed rather than mocked: Smart-Money radar, local LMSR binary markets, Attention Perps, OG Pass entitlements, seeded screeners, PumpPortal tape animation, and the sandbox pm-AMM market.

## What is live now

| Surface | Real source | Classification / failure behavior |
|---|---|---|
| Pump.fun screener | `GET /api/pumpfun/live` → DexScreener boosted Solana tokens, pair data, live SOL/USDC pair for SOL/USD | `LIVE`; score, curve progress, and ratios are `DERIVED`. Empty + retry on failure. |
| Polymarket markets | `GET /api/polymarket` → Polymarket Gamma active markets | `LIVE` YES/NO prices, volume, liquidity. Empty + retry on failure. No invented “Sovereign price” or executable-arb claim. |
| On-chain pm-AMM | `@pm-amm/sdk`, Solana Devnet program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` | `LIVE ON DEVNET`: accounts, reserves, swaps, LP, BetVaults, GroupMarkets. RPC failure clears market data and shows an error. |
| Resolution evidence | `POST /api/pm-amm/resolve-proof` → market PDA + confirmed slot, SHA-256 | `LIVE + EPHEMERAL`: recent proofs are in-memory and the digest is not posted on-chain. Observation is user-supplied; the digest does not verify it. |
| Paper trading | Current live screener/Gamma quote | `SIM`, opt-in, local-only positions. Missing live mark disables close. |
| Feed health | `GET /api/status` and `/status` | Real server-side probes with latency, HTTP status, and last successful probe in the warm instance. RPC URLs are reduced to hostnames so API keys are not exposed. |

### Removed because no honest live source was wired

- Smart-Money co-buy/cabal radar and tracked-alpha wallets.
- Local binary LMSR markets and $2,500 paper balance.
- Attention/Mindshare perpetuals and sine-wave oracle.
- OG Pass “unlocked by default” access and related entitlement APIs.
- Crowdfund/Telegram webhook surface (no production UI in this build).
- Any automatic Devnet market creation. Judges need real markets created from real wallets; this sandbox cannot reach Devnet, so it does not pretend to have created them.

## Simulation isolation

`src/lib/simulation.ts` and `src/lib/simulationCore.ts` implement the paper layer:

- Off by default (`enabled: false`).
- Starting paper USDC is user-visible and editable; it is not presented as a real balance.
- A fill requires the currently displayed live quote and sufficient paper cash.
- A close requires a current live mark; missing quotes do not get replaced.
- State is stored only under `sp-simulation-paper-v1` in `localStorage`.
- Positions and PnL rows are tagged `SIM`. No transaction signatures are generated.

Run the pure paper/derived-math tests:

```bash
npm test
```

## Verification performed

See [`DATA_PROVENANCE.md`](./DATA_PROVENANCE.md) and [`DELIVERY_AUDIT.md`](./DELIVERY_AUDIT.md) for the screen-to-source map, grep dispositions, kill-test output, constraints, and remaining risks.

Local checks:

```bash
npx tsc --noEmit
npm test
npm run build
npm run start
```

Routes verified by HTTP: `/`, `/status`, `/proof`, `/glossary`, `/actions.json`, `/api/status`, `/api/pumpfun/live`, `/api/polymarket`, `/api/rpc`. `/ledger` redirects to `/proof`.

## Environment variables

Copy `.env.example` where applicable and set on Vercel:

- `SOLANA_DEVNET_RPC_URL` — Helius Devnet recommended for reliable pm-AMM reads/transactions.
- `SOLANA_RPC_URL` or `NEXT_PUBLIC_SOLANA_RPC_URL` — optional Mainnet proxy.
- `NEXT_PUBLIC_SITE_URL` — canonical deployment URL for metadata.

No API key is required for DexScreener or Gamma public endpoints. Public RPC endpoints are best-effort and rate-limited; `/status` reports failures honestly.

## Deployment status

The standalone GitHub repository is `The-Sovereign-Protocol/sovereign-predict`. A Vercel project named `s-p` exists and has a READY production deployment of base commit `2289219c3681d9dfa11a37b7bc6493f3428d11a7` at `https://s-p-rho.vercel.app`.

**This branch's judge-safe changes are not claimed to be on that production deployment until a new deployment is explicitly created and verified.** `vercel.json` disables automatic Git deployments, so pushing alone does not update Vercel.

Blinks and webhooks require a public deployment; localhost cannot reliably unfurl Blinks or receive external callbacks.

## Operational constraints

- The Arena sandbox cannot establish TLS to DexScreener, Gamma, or Solana RPC (direct `curl` fails with `SSL_ERROR_SYSCALL`; Next server fetches return `fetch failed`). Therefore live market values and real Devnet transactions cannot be verified from this sandbox.
- Vercel or another network-enabled environment is required for final live-feed and Devnet transaction verification.
- Browser automation is unavailable in this sandbox. HTTP/SSR checks and pure TypeScript tests are used here instead; no browser click-through or real transaction is claimed.
- In-memory status history and recent-proof lists reset on cold serverless starts. Durable history needs a database/KV, which is intentionally not faked.