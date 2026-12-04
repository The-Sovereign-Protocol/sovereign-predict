# Data Provenance & Judge Kill-Test Report

Date: 2026-12-04 (UTC)  
Branch: `arena/c04395ce-sovereign-predict`

## 1. Screen → source map

| Screen / module | Source and implementation (`file:line`) | Verdict | What happens when the source fails |
|---|---|---|---|
| `/` Pump.fun screener | `src/components/TradingTerminal.tsx:271` fetches `src/app/api/pumpfun/live/route.ts:106`; DexScreener boosts at `:59`, live pairs at `:94`, live SOL/USD at `:35`; derived scoring at `src/lib/screener/scoring.ts:96` | **LIVE + DERIVED** | HTTP 502, `tokens: []`, empty table with reason and retry (`TradingTerminal.tsx:495`). No cached/seed rows. |
| `/` Polymarket markets | `src/components/TradingTerminal.tsx:276` fetches `src/app/api/polymarket/route.ts:20`; Gamma request at `:24`; YES/NO parsing at `:56` | **LIVE** | HTTP 502, `markets: []`, empty cards with reason and retry (`:648`). No Sovereign price or fallback spread. |
| `/` $PREDICT on-chain | `PmAmmArena.tsx:260-270` reads Devnet via `PmAmmClient.fetchAllMarkets`; program constants `pmAmmHelpers.ts:12-13`; quotes `pmAmmHelpers.ts:147`; swap submission `PmAmmArena.tsx:548`; market creation `:635` | **LIVE ON DEVNET** | Markets/balances cleared and `—` metrics; error and Sync Chain retry. No sandbox market. |
| `/` Conviction Duels / Groups | Real BetVault/GroupMarket account fetches `PmAmmArena.tsx:456,476`; UI in `pmAmm/PmAmmEdgeSuite.tsx` | **LIVE ON DEVNET** | Empty/error state; no synthetic duelists, pots, or groups. |
| `/` Simulation Mode | Off by default `src/lib/simulation.ts:35-36`; live-quote fill rules `simulationCore.ts:22-65`; local persistence `simulation.ts:92,103`; banner `TradingTerminal.tsx:332`; positions `TradingTerminal.tsx:782` | **SIM (isolated)** | Cannot fill/close without current live quote. Never written to proof/ledger or shared storage. |
| `/proof` Reality Ledger | Devnet markets + slot `src/app/proof/page.tsx:63-77`; no zero snapshot on error (`:77`, `:230-238`); proof route `api/pm-amm/resolve-proof/route.ts:67-148` | **LIVE + EPHEMERAL** | Market metrics stay `—`, explicit RPC error, retry. Recent proofs are in-memory only. |
| `/status` feed health | Server probes `src/app/api/status/route.ts:94-132`; page rendering `src/app/status/page.tsx` | **LIVE** | Each feed independently shows FAIL, latency, error, and last success (`null` if none). RPC credentials reduced to hostname (`status/route.ts:20`). |
| `/glossary` | `src/config/terms.ts` | **LIVE documentation** | Describes only shipped behavior; removed features are absent. |
| `/api/rpc` | Method allowlist `src/app/api/rpc/route.ts:6`, candidate RPCs `:37-42`, live proxy `:115` | **LIVE infrastructure** | Returns JSON-RPC error; never a fabricated slot/account. Invalid methods return 403. |

### Deleted / NO LIVE SOURCE

The following had no honest live source wired and were removed from production code and UI instead of being displayed as simulated numbers:

- Seeded Pump.fun tokens and animated SIM tape (`screener/simulator.ts`, `liveFeed.ts`).
- Hardcoded dev/bundler/top-10 estimates and fixed SOL price.
- Smart-Money clusters, tracked-alpha wallets, and their webhook surface.
- Local LMSR binary markets and order-book depth (`lmsr.ts`, `orderBookDepth.ts`).
- Attention/Mindshare perpetuals and sine-wave oracle (`exitEngine.ts`, perps UI).
- Seeded strategy engine claims and local `$2,500` balance.
- Deterministic sandbox pm-AMM market (`pmAmmDemo.ts`).
- OG Pass default-unlocked entitlements and related APIs.
- Crowdfund/Telegram webhook surface with no current UI.

## 2. Source tests from the Arena sandbox

Direct network test:

```text
curl https://api.dexscreener.com/token-boosts/latest/v1  -> SSL_ERROR_SYSCALL, HTTP 000
curl https://api.dexscreener.com/latest/dex/search?...   -> SSL_ERROR_SYSCALL, HTTP 000
curl https://gamma-api.polymarket.com/markets?...        -> SSL_ERROR_SYSCALL, HTTP 000
curl https://api.devnet.solana.com                       -> SSL_ERROR_SYSCALL, HTTP 000
```

Application-level kill test against `next start` (same blocked network):

| Probe | Result | Latency | Verdict / interpretation |
|---|---|---:|---|
| `/api/pumpfun/live` | HTTP 502, `tokens: []`, `error: "fetch failed"` | 16 ms server-reported | No numbers rendered. DexScreener is the intended LIVE source; unreachable in this sandbox. |
| `/api/polymarket` | HTTP 502, `markets: []`, `error: "fetch failed"` | 35 ms server-reported | No numbers rendered. Gamma is the intended LIVE source; unreachable in this sandbox. |
| `/api/status` → DexScreener | FAIL, `lastSuccessAt: null` | 19 ms | Honest fail; no fake healthy state. |
| `/api/status` → Gamma | FAIL, `lastSuccessAt: null` | 23 ms | Honest fail. |
| `/api/status` → Devnet RPC | FAIL, `lastSuccessAt: null` | 18 ms | Honest fail. |
| `/api/status` → Mainnet RPC | FAIL, `lastSuccessAt: null` | 19 ms | Honest fail. |
| `/api/rpc` `getSlot` | JSON-RPC error `-32000`, no slot | ~5 ms local response | No fabricated slot. |
| `/api/rpc` `requestAirdrop` | HTTP 403 `RPC method not permitted` | ~5 ms local response | Method allowlist works. |
| `/proof` SSR with blocked RPC | Market metrics and slot render `—`, not `0 / 0 · $0.00` | HTTP 200 | No false zero market state. |

Rate limits: public DexScreener/Gamma/RPC endpoints are best-effort and can throttle. This app polls DexScreener every 20s, Gamma every 30s, status every 30s, and Devnet markets no more than every 12s. Production should set Helius/private RPC env vars. Exact provider quotas are not invented here.

## 3. Required grep audit

Command:

```bash
grep -RInE "mock|Mock|MOCK|seed|Seed|SIM|simulat|fallback|demo|Math\.random|fixture|faker" src
```

Production hits and dispositions:

| Hit | Disposition |
|---|---|
| `api/actions/bet-vault/route.ts:51` “fallback to active vaults” | Control flow only: a requested invalid vault falls through to real on-chain active vaults. No synthetic vault values. |
| `api/actions/bet-vault/route.ts:128` “Graceful fallback” | Blink schema error response with disabled action and RPC error text; no market numbers. |
| `api/pumpfun/live/route.ts:92` “never a fabricated fallback” | Secondary query is still DexScreener live search. If both live calls fail, route returns 502/empty. |
| `app/layout.tsx:22` “No fallback prices” | Metadata statement. |
| `app/proof/page.tsx:134` “synthetic” | Error text explaining none are substituted. |
| `app/proof/page.tsx:336,340` `fallback` variable | Column header is “Failure behavior / boundary”; no fallback dataset. |
| `components/PmAmmArena.tsx:509` “No synthetic market” | RPC error text. |
| `components/TradingTerminal.tsx:192` “No fallback values” | Empty-state explanation. |
| `components/TradingTerminal.tsx:761` “not a synthetic market” | On-chain source disclosure. |
| `components/TradingTerminal.tsx` `SIM`, `TradingTerminal.tsx:332` banner, `simulation.ts` hits | Intended isolated paper mode. Off by default, local-only, live-quote-only, tagged SIM. |
| `config/terms.ts:126` “demo reserve” | States L_eff is never computed from one; no demo data. |
| `api/rpc/route.ts:23` `simulateTransaction` | Standard Solana JSON-RPC method allowlist entry; not simulated market data. |
| `PmAmmArena.tsx:19,397` `simulateLpDeposit` | Deterministic LP math preview from selected live on-chain reserves; no transaction sent. |
| `Math.random`, `mock`, `fixture`, `faker`, `seed`, `demo` data | **No production hits.** |

Test files contain test inputs only; they are not imported by production code.

## 4. Simulation isolation checks

- `enabled: false` is the initial/default state (`src/lib/simulation.ts:35-36`).
- Local storage key is only `sp-simulation-paper-v1`; no server route writes paper positions.
- Paper fill requires `enabled`, positive quantity, positive **live** price, and sufficient paper cash (`simulationCore.ts:22-65`).
- Paper close requires a positive live mark; missing quotes return `null` and the UI disables close (`simulationCore.ts:68-96`, `TradingTerminal.tsx:850`).
- Persistent banner text is exactly `SIMULATION — trades are not on-chain` (`simulation.ts:7`, `TradingTerminal.tsx:332`).
- Every position has `simulated: true` and renders a `SIM` tag (`simulationCore.ts:48`, `TradingTerminal.tsx:838`).
- Unit tests: 12 simulation assertions and 10 screener derivation assertions pass with `npm test`.

## 5. Vercel verification

Existing Vercel project `s-p` (`prj_3ZZsCwKD5bmHSjtc8Hack0CD1gb8`) previously served base commit `2289219c3681d9dfa11a37b7bc6493f3428d11a7` at `https://s-p-rho.vercel.app`. A direct fetch before promotion confirmed it still rendered seeded screener rows (`$FUNNY`, `$NAUGHTY`, simulated mindshare tape), so it was not judge-safe.

The branch was pushed to `origin/arena/c04395ce-sovereign-predict`. Verified deployments from commit `0c8ec46468561dbf961bed0b652b864eeeabd379`:

- Preview `dpl_2xmxedXyzPcsMaNmcuqRbwrQHzP2` — READY.
- Production `dpl_CraqC2kkk7kCZaXZpHg8a6Pkfa3Z` — READY, `target: production`, `readySubstate: PROMOTED`, aliases `s-p-o.vercel.app`, `s-p-rho.vercel.app`, `sp.nexumprotocol.xyz`.

Production endpoint results (fetched 2026-12-04):

| Endpoint | Result |
|---|---|
| `/` | HTTP 200, 14 live token rows, `LIVE · DEXSCREENER_LIVE`, DERIVED score/curve labels, Simulation off by default |
| `/api/status` | `ok: true`; DexScreener 200/110ms, Gamma 200/94ms, Devnet RPC 200/103ms, Mainnet RPC 200/96ms |
| `/api/pumpfun/live` | `ok: true`, `DEXSCREENER_LIVE`, per-row `source: LIVE` with real mint/pair addresses |
| `/api/polymarket` | `ok: true`, `GAMMA_LIVE`, 12 real active markets, `updatedAt` present |
| `/status` | Four feeds OK with latency, HTTP status, and last-success timestamps |
| `/proof` | `1005 / 6625 · $64821.67` live Devnet markets/TVL, slot `529,452,288`, real L_eff board, `0 recent` proofs |

This proves the sandbox TLS block is environmental: the same code reaches DexScreener, Gamma, and Solana RPC successfully from Vercel's network. No fallback data was needed or used.