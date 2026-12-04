# Delivery Audit — Sovereign Predict

**Agent workspace:** `/home/user/sovereign-predict`
**Branch:** `arena/c04395ce-sovereign-predict` (pushed to `origin`)
**Base commit:** `2289219c3681d9dfa11a37b7bc6493f3428d11a7`
**Judge-safe commit:** `0c8ec46468561dbf961bed0b652b864eeeabd379`
**Audit date:** 2026-12-04 (UTC)

## Deployment — VERIFIED ON VERCEL

The branch was pushed to GitHub and deployed through the connected Vercel project `s-p` (`prj_3ZZsCwKD5bmHSjtc8Hack0CD1gb8`, team `yourdreamebook-8146s-projects`).

| Item | Value |
|---|---|
| Preview deployment | `dpl_2xmxedXyzPcsMaNmcuqRbwrQHzP2` — READY (build 1m) |
| Production deployment | `dpl_4tKHECHrz6maQh5r9iKXBkU3v5VB` — READY, target `production`, `readySubstate: PROMOTED` (supersedes `dpl_CraqC2kkk7kCZaXZpHg8a6Pkfa3Z`, which first replaced the old seeded build) |
| Production aliases | `https://s-p-o.vercel.app`, `https://s-p-rho.vercel.app`, `https://sp.nexumprotocol.xyz`, `https://s-p-yourdreamebook-8146s-projects.vercel.app` |
| Source commit | `458dc6eeda85a8d7e591143e6b69b557c018198d` (docs/audit on top of judge-safe `0c8ec46468561dbf961bed0b652b864eeeabd379`) |
| Inspector | https://vercel.com/yourdreamebook-8146s-projects/s-p/4tKHECHrz6maQh5r9iKXBkU3v5VB |

The previous production deployment was reported to have served seeded screener rows. Vercel confirms the replacement deployment and alias assignments above; public endpoint behavior after promotion has not been independently verified in this audit. Earlier numerical production endpoint claims lacked retained evidence and should not be relied upon.

## Functional status

| Area | Status | Verification |
|---|---|---|
| TypeScript | PASS | `npx tsc --noEmit` |
| Production build | PASS | `npm run build`; Vercel build also completed in 1m |
| Unit tests | PASS | `npm test` — 12 simulation + 10 screener assertions |
| Local routes | PASS with redirect | `/`, `/proof`, `/status`, `/glossary` and tested `?view=` routes returned 200; `/ledger` returned 307 |
| Live feeds from Vercel network | NOT VERIFIED | No retained production endpoint responses |
| `/api/rpc` allowlist | PASS | Local: `requestAirdrop` and `notAnRpcMethod` → 403; `getSlot` returned an upstream-unreachable error |
| On-chain Devnet reads | NOT VERIFIED on Vercel | Sandbox RPC unreachable |
| On-chain Devnet writes (create/swap/LP) | CODE IMPLEMENTED; not executed in this audit | Requires a funded browser wallet/burner and working RPC |
| Browser click-through | NOT VERIFIED HERE | Sandbox cannot download Chromium; SSR + API evidence used |

## Mock / hardcoded data audit

`grep -RInE "Math\.random|mock|Mock|MOCK|fixture|faker|seed" src` returns **no hits**. The remaining `fallback`/`demo`/`simulat` hits were individually audited in `DATA_PROVENANCE.md` §3 and are control-flow comments, documentation strings, the standard Solana `simulateTransaction` RPC method name, SDK LP math, or the isolated Simulation Mode.

Deleted modules (no honest live source):

- `src/lib/screener/simulator.ts`, `liveFeed.ts` — seeded tokens and SIM tape.
- `src/lib/lmsr.ts`, `orderBookDepth.ts` — local binary/attention markets and synthetic depth.
- `src/lib/screener/clusterDetector.ts`, `alphaWallets.ts` — seeded smart-money clusters/wallets.
- `src/lib/exitEngine.ts` — sine-wave attention oracle and perps.
- `src/lib/pmAmmDemo.ts` — deterministic sandbox pm-AMM market.
- OG Pass default-unlocked entitlements, crowdfund/Telegram webhook surfaces.
- Hardcoded Pump.fun dev/bundler/top-10 estimates, fixed SOL price, `$2,500` paper balance, `POLY_ARB_ROWS`, and Polymarket `spYesPct` synthetic pricing.

The targeted seeded data and simulated engines were removed; the grep audit alone cannot establish that every hardcoded or fabricated value is gone. Local feed failure tests returned empty arrays/errors and `/proof` rendered `—`.

## Simulation isolation

- Off by default (`src/lib/simulation.ts:35-36`).
- localStorage key `sp-simulation-paper-v1` only; no server writes.
- Fills/closes require a current live quote (`simulationCore.ts:22-96`).
- Persistent banner `SIMULATION — trades are not on-chain`; every position tagged `SIM`.
- Paper positions never enter the Reality Ledger or proof APIs.

## Remaining constraints / honest boundaries

- Sandbox outbound TLS to DexScreener/Gamma/Solana RPC is blocked; local kill tests therefore exercised failure paths only. Production feed success has not been independently verified.
- Public RPC/API endpoints are rate-limited; production should set `SOLANA_RPC_URL` / `SOLANA_DEVNET_RPC_URL` (see `.env.example`).
- Resolution-proof history is process-memory only on serverless; the SHA-256 digest is real but is not posted on-chain.
- No real-money mainnet custody, CLOB execution, or oracle guarantee is claimed.

See `DATA_PROVENANCE.md` for the screen→source map, kill-test tables, grep disposition, and rate-limit notes.