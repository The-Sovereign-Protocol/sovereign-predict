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
| Production deployment | `dpl_CraqC2kkk7kCZaXZpHg8a6Pkfa3Z` — READY, target `production`, `readySubstate: PROMOTED` |
| Production aliases | `https://s-p-o.vercel.app`, `https://s-p-rho.vercel.app`, `https://sp.nexumprotocol.xyz`, `https://s-p-yourdreamebook-8146s-projects.vercel.app` |
| Source commit | `0c8ec46468561dbf961bed0b652b864eeeabd379` (`fix: remove fabricated market data and isolate paper trading`) |
| Inspector | https://vercel.com/yourdreamebook-8146s-projects/s-p/CraqC2kkk7kCZaXZpHg8a6Pkfa3Z |

The previous production deployment served the old seeded screener (verified by fetching `https://s-p-rho.vercel.app/` before promotion: `$FUNNY`, `$NAUGHTY`, simulated mindshare tape). It has been replaced by this branch. After promotion, `https://s-p-o.vercel.app/` serves live DexScreener rows with `LIVE`/`DERIVED` labels and the honest-empty-state copy.

### Production endpoint evidence (fetched 2026-12-04)

| URL | Observed result |
|---|---|
| `https://s-p-o.vercel.app/` | HTTP 200; 14 live token rows; header `LIVE · DEXSCREENER_LIVE`; score/curve labeled DERIVED; Simulation Mode off by default |
| `https://s-p-o.vercel.app/api/status` | `ok: true`; DexScreener 200/110ms, Gamma 200/94ms, Devnet RPC 200/103ms, Mainnet RPC 200/96ms; `lastSuccessAt` populated |
| `https://s-p-o.vercel.app/api/pumpfun/live` | `ok: true`, `source: DEXSCREENER_LIVE`, 14 tokens with mint/pair addresses, `source: LIVE` per row |
| `https://s-p-o.vercel.app/api/polymarket` | `ok: true`, `source: GAMMA_LIVE`, 12 active markets with real YES/NO, volume, liquidity, `updatedAt` |
| `https://s-p-o.vercel.app/status` | All four feeds render OK with real latency/HTTP/last-success |
| `https://s-p-o.vercel.app/proof` | `1005 / 6625 · $64821.67` live Devnet markets/TVL, slot `529,452,288`, real L_eff expiry board, `0 recent` proofs (honest empty) |

## Functional status

| Area | Status | Verification |
|---|---|---|
| TypeScript | PASS | `npx tsc --noEmit` |
| Production build | PASS | `npm run build`; Vercel build also completed in 1m |
| Unit tests | PASS | `npm test` — 12 simulation + 10 screener assertions |
| `/`, `/proof`, `/status`, `/glossary`, `/ledger`, `?view=` routes | PASS (HTTP 200) | Local preview + Vercel production |
| Live feeds from Vercel network | PASS | DexScreener, Gamma, Devnet/Mainnet RPC all 200 via `/api/status` |
| `/api/rpc` allowlist | PASS | `requestAirdrop` → 403; unknown method → 403; `getSlot` proxies live |
| On-chain Devnet reads | PASS on Vercel | `/proof` shows 1005 markets and slot from program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| On-chain Devnet writes (create/swap/LP) | CODE IMPLEMENTED; not executed in this audit | Requires a funded browser wallet/burner; RPC is reachable from Vercel |
| Browser click-through | NOT VERIFIED HERE | Sandbox cannot download Chromium; SSR + API evidence used |

## Mock / hardcoded data — REMOVED FROM PRODUCTION

`grep -RInE "Math\.random|mock|Mock|MOCK|fixture|faker|seed" src` returns **no hits**. The remaining `fallback`/`demo`/`simulat` hits were individually audited in `DATA_PROVENANCE.md` §3 and are control-flow comments, documentation strings, the standard Solana `simulateTransaction` RPC method name, SDK LP math, or the isolated Simulation Mode.

Deleted modules (no honest live source):

- `src/lib/screener/simulator.ts`, `liveFeed.ts` — seeded tokens and SIM tape.
- `src/lib/lmsr.ts`, `orderBookDepth.ts` — local binary/attention markets and synthetic depth.
- `src/lib/screener/clusterDetector.ts`, `alphaWallets.ts` — seeded smart-money clusters/wallets.
- `src/lib/exitEngine.ts` — sine-wave attention oracle and perps.
- `src/lib/pmAmmDemo.ts` — deterministic sandbox pm-AMM market.
- OG Pass default-unlocked entitlements, crowdfund/Telegram webhook surfaces.
- Hardcoded Pump.fun dev/bundler/top-10 estimates, fixed SOL price, `$2,500` paper balance, `POLY_ARB_ROWS`, and Polymarket `spYesPct` synthetic pricing.

Every production number is now LIVE, DERIVED from live fields, or an explicitly tagged `SIM` paper value. Failed sources return empty arrays/errors and the UI renders `—`/empty states instead of fabricated values.

## Simulation isolation

- Off by default (`src/lib/simulation.ts:35-36`).
- localStorage key `sp-simulation-paper-v1` only; no server writes.
- Fills/closes require a current live quote (`simulationCore.ts:22-96`).
- Persistent banner `SIMULATION — trades are not on-chain`; every position tagged `SIM`.
- Paper positions never enter the Reality Ledger or proof APIs.

## Remaining constraints / honest boundaries

- Sandbox outbound TLS to DexScreener/Gamma/Solana RPC is blocked; local kill tests therefore exercised failure paths only. Live success was verified from Vercel's network instead.
- Public RPC/API endpoints are rate-limited; production should set `NEXT_PUBLIC_HELIUS_RPC_MAINNET` / `NEXT_PUBLIC_HELIUS_RPC_DEVNET` (see `.env.example`).
- Resolution-proof history is process-memory only on serverless; the SHA-256 digest is real but is not posted on-chain.
- No real-money mainnet custody, CLOB execution, or oracle guarantee is claimed.

See `DATA_PROVENANCE.md` for the screen→source map, kill-test tables, grep disposition, and rate-limit notes.