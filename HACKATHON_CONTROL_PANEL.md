# 🏁 SOVEREIGN PREDICT — HACKATHON CONTROL PANEL

> Living status board. Updated after every work block so we always know
> **what is done, what is in flight, what broke, and what to do next.**
>
> Branch: `arena/7a34e4bc-sovereign-predict` · Base: `2289219` · Last update: 2026-12-04

---

## 0. Scoreboard

| Metric | Value |
| --- | --- |
| Overall progress | **~90 %** (Steps 1–4 built, Step 5 mostly done) |
| Current phase | Phase 5 — polish / device QA |
| Build gate | `npm run build` = **PASS** · `npx tsc --noEmit` = **PASS** |
| Bundle | First Load JS `355 kB` (`/` route `148 kB`, +18 kB for the wallet adapters) |
| Smoke tests | `/` 200 · `/glossary` 200 · `/api/actions/pm-amm` 200 (graceful) · `/api/rpc` 200 JSON |
| **Live deploy** | **https://sovereign-predict-iota.vercel.app** — production `READY`, public (no auth wall) |
| Deploy mode | **Manual only** (`vercel.json` → `git.deploymentEnabled: false`, project `createDeployments: disabled`) — pushes never spend a build |
| Blockers | None blocking submission · real Devnet signing can only be verified on a networked host |
| Next action | Redeploy with round-2 fixes, add `DEMO_WALLET_SECRET_KEY`, re-test on iPhone (swipe-back, nav, wallet) |

**Legend:** ✅ done · 🟨 in progress · ⬜ todo · ⚠️ risk · ❌ failed/blocked · 🧪 needs device check

---

## 1. Phase 0 — Audit & Baseline ✅

| # | Task | Status | Evidence |
| --- | --- | --- | --- |
| 0.1 | Deps installed (`npm install`, `.npmrc` now sets legacy-peer-deps) | ✅ | 443 packages, exit 0 |
| 0.2 | Baseline TypeScript clean | ✅ | `npx tsc --noEmit` → 0 |
| 0.3 | Map all 3 engines + layout collisions | ✅ | `TradingTerminal` 2.5k L, `PmAmmArena` 1k L |
| 0.4 | Confirm the 5 critical defects | ✅ | see §3 Defect Register |

---

## 2. Execution plan — final status

### STEP 1 — Layout & navigation

| # | Task | Status | Evidence |
| --- | --- | --- | --- |
| 1.1 | Mobile slide-up **Trade Sheet** | ✅ | `MobileTradeSheet.tsx` (scroll lock, Esc, drag handle, safe-area) |
| 1.2 | **Bottom nav** + floating live-PnL pill | ✅ | `MobileBottomNav.tsx` (Discover/Markets/pm-AMM/Portfolio, badge count) |
| 1.3 | **Double ticket** on pm-AMM killed | ✅ | arena is full-width (`lg:col-span-12`), outer aside hidden; ticket first on phones |
| 1.4 | **Portfolio** full-width, 3 engines | ✅ | `PortfolioDashboard.tsx`: equity/exposure/unrealized/realized + perps + binary + pm-AMM ledger + keeper + record |
| 1.5 | **Inspect/Hedge** → real protective hedge | ✅ | `onHedgeSymbol` → SHORT · 2x · Safe exit plan · sheet opens |
| 1.6 | Mobile **card views** for dense tables | ✅ | screener cards + alpha-wallet cards (< md), pro tables ≥ md |
| 1.7 | Tap-friendly **TermBadge** | ✅ | tap/Enter opens, outside-tap/Esc closes, left/right viewport-safe alignment |
| 1.8 | Mobile background jank + safe areas | ✅ | `globals.css`: `background-attachment: scroll` < 1024 px, `env(safe-area-inset-*)` |

### STEP 2 — Frictionless onboarding & zero dead-ends

| # | Task | Status | Evidence |
| --- | --- | --- | --- |
| 2.1 | Plain-English labels | ✅ | `plain` on all 16 terms + "In plain English" in tooltip + legend in Exit Plan |
| 2.2 | 3-step **Judge Demo** bar (real actions) | ✅ | `QuickStartGuide.tsx` + `handleQuickStartStep` (signal → risk preview → safe-size trade), progress persisted |
| 2.3 | Auto Devnet SOL airdrop | ✅ | `pmAmmBurner.ensureDevnetSol` via `/api/rpc` `requestAirdrop` (devnet-only guard) |
| 2.4 | **Paper fallback** (never dead-end) | ✅ | `PmAmmPaperDesk.tsx` + `paperMode` on swaps / LP / create / claim |
| 2.5 | Auto-fallback to LMSR from main ticket | ✅ | catches gas/RPC failure → executes the same order on LMSR Instant |
| 2.6 | Ticket binds **selected arena pool** | ✅ | `pmAmmStore` publishes PDA; `resolvePmAmmPool()` replaces `markets[0]` |

### STEP 3 — Unified Opportunity Scanner

| # | Task | Status | Evidence |
| --- | --- | --- | --- |
| 3.1 | **Best Setups Right Now** radar | ✅ | `opportunityScanner.ts` + `OpportunityRadar.tsx`, ranked conviction × safety |
| 3.2 | Arb **net EV** after fees + slippage | ✅ | `netArbEvPer100()` (2 % entry + 2 % exit + 50 bps) |
| 3.3 | pm-AMM **Yield vs LVR** `+EV LP` | ✅ | `estimatePoolEconomics()` in radar **and** arena ticket |
| 3.4 | Cross-market link in ticket | ✅ | `findLinkedBinary()` → perp ticket shows binary odds + Polymarket spread |
| 3.5 | 1-click load into ticket | ✅ | `handleRadarSelect` (token / arb / LP → arena with pool preselected) |

### STEP 4 — Sovereign Risk Copilot

| # | Task | Status | Evidence |
| --- | --- | --- | --- |
| 4.1 | **Safe Size** 1 %/2 %/5 % | ✅ | `riskCopilot.computeSafePerpSize` (stop-distance sizing, bankroll cap) |
| 4.2 | Gate-fail / Cabal ≥ 65 warning + "Apply guard" | ✅ | `assessPreTradeRisk` banner in ticket, one-click guard + safe size |
| 4.3 | Real 1-click hedge | ✅ | see 1.5 |
| 4.4 | **Payoff bar** on every ticket | ✅ | `PayoffBar.tsx` (max loss vs target, R:R verdict) |
| 4.5 | Binary **auto TP / SL** | ✅ | `binaryGuard.ts` + effect in terminal; logs to keeper; odds now drift so it can fire |
| 4.6 | pm-AMM **time-decay** meter | ✅ | L_eff ∝ √(T−t) meter + <6 h amber warning in arena ticket |

### STEP 5 — Polish & deployment

| # | Task | Status | Evidence / note |
| --- | --- | --- | --- |
| 5.1 | In-app **Blink preview** + shareable receipts | ✅ | arena modal + copy share text; portfolio "PnL card"; Blink API degrades to 200 |
| 5.2 | README judge script | ✅ | 60-second demo + plain-English notes |
| 5.3 | `vercel.json` deploy policy | ✅ | **manual only**: `deploymentEnabled: false` (+ Vercel project `createDeployments: disabled`); never burns a build on a push |
| 5.6 | First production deploy | ✅ | `dpl_2bhThXX…` → `READY` in 117 s; alias `sovereign-predict-iota.vercel.app`; public SSR verified |
| 5.7 | `NEXT_PUBLIC_SITE_URL` wired | ✅ | env var set to the public domain, rebuild -> Blink/OG/receipt URLs point at the live host |
| 5.4 | Build / typecheck clean | ✅ | see scoreboard |
| 5.5 | 375 px & 1440 px visual QA | 🧪 | **no headless browser in sandbox** — responsive code reviewed, SSR smoke-tested; needs your eyes on the **live Vercel URL** |

---

## 3. Defect register

| ID | Defect | Severity | Status |
| --- | --- | --- | --- |
| D1 | Double order ticket / wrong pool on pm-AMM | 🔴 | ✅ fixed |
| D2 | Portfolio stacking above screener | 🔴 | ✅ fixed |
| D3 | Inspect/Hedge defaults to LONG | 🔴 | ✅ fixed (SHORT + 2x + Safe plan) |
| D4 | No safe sizing / gate-fail warning | 🟠 | ✅ fixed |
| D5 | Mobile ticket off-screen, no feedback | 🔴 | ✅ fixed (sheet + pill + nav) |
| D6 | Hover-only glossary tooltips | 🟠 | ✅ fixed (tap + keyboard) |
| D7 | iOS scroll jank (`background-attachment: fixed`) | 🟡 | ✅ fixed |
| D8 | Raw spread shown as EV | 🟠 | ✅ fixed (net EV) |
| D9 | Devnet SOL dead-end | 🟠 | ✅ fixed (airdrop + paper) |
| D10 | pm-AMM ticket cramped by second ticket | 🟠 | ✅ fixed |
| D11 | TermBadge inside `<label>` toggled the checkbox | 🔴 | ✅ fixed (`preventDefault`) |
| D12 | Blink action returned raw 500 when RPC down | 🟡 | ✅ fixed (valid disabled card, 200) |

---

## 4. Failure / risk log (honest)

| # | Event | Resolution / status |
| --- | --- | --- |
| F1 | Sandbox cannot reach Solana Devnet (`/api/rpc` → `-32000 unreachable`) | **Mitigated.** Auto-airdrop path added; arena detects empty pool list and swaps in the labelled paper desk; main ticket falls back to LMSR. Real signing must be verified on Vercel/Helius. |
| F2 | No Chromium/Firefox in the sandbox → cannot screenshot 375/1440 | **Open.** Verified instead: SSR HTML smoke tests, layout classes, typecheck + production build. Please eyeball the live preview on a phone before recording. |
| F3 | Transient tsc errors from stale `.next/types` while dev server was regenerating | **Resolved.** Re-ran `tsc`; clean. Production build clean. |
| F4 | Pre-existing webpack warnings (`ox`/`viem` dynamic require, bigint bindings) | **Accepted.** Non-blocking, from wallet-adapter deps, present before this work. |
| F5 | Binary LMSR odds were static, so auto TP/SL could never fire | **Resolved.** Added mean-reverting 3.5 s drift so marks (and guards) move during a demo. |

---

## 5. What to do next (your queue, in order)

1. **Open https://sovereign-predict-iota.vercel.app on your phone** (375 px) and on desktop (1440 px). Check: hero → radar → cards → sheet, no horizontal scroll.
2. **Tap the 3-step demo bar**, then *Portfolio*, then *pm-AMM* — confirm the flow feels one-handed.
3. Optional but recommended: add a Helius key as `SOLANA_DEVNET_RPC_URL` in Vercel → Settings → Environment Variables, then redeploy. The public Devnet RPC already works (live pool + 200 Blink verified), Helius just removes rate limits.
4. Record the **60-second demo**: radar → safe size → shock test → execute → portfolio → pm-AMM/Blink.
5. If anything looks off, log it here as F6 and ping me with the screenshot.

### Judge demo path (what we built)

1. **Land** → Best Setups radar, 3 ranked setups with Conviction + Safety.
2. **Tap #1 / step 1** → signal pre-loaded, sheet slides up on mobile.
3. **1 % risk** → amount + max loss + payoff bar update from the stop.
4. **Shock Test** → −3.5 / +3.5 / −7.0 outcomes before committing.
5. **Execute** → shielded trade, guard armed, live PnL in the pill.
6. **Portfolio** → all 3 engines + keeper + trade record + shareable PnL card.
7. **pm-AMM** → full-width arena, selected pool bound to the ticket, yield vs LVR, Blink preview, paper fallback.

---

## 6. Live deployment record ✅

| Item | Value |
| --- | --- |
| **Public URL** | **https://sovereign-predict-iota.vercel.app** (phone + desktop, no login) |
| Project | `sovereign-predict` · `prj_XllPr2kzR72edqfV8CUFhNmiR1pR` · team `fariztigers-projects` |
| Git link | `fariztiger/sovereign-predict`, production branch `main`, **`createDeployments: disabled`** |
| Deployed revision | branch `arena/7a34e4bc-sovereign-predict` @ `95de1f9` (production target) |
| Builds | `dpl_2bhThXX…` 117 s → READY · rebuild with env `dpl_2vYN87…` 69 s → READY |
| Env vars | `NEXT_PUBLIC_SITE_URL=https://sovereign-predict-iota.vercel.app` (production/preview/dev) |
| Protection | no login wall observed — anonymous GET of `/`, `/glossary`, `/api/actions/pm-amm` all succeed |

**Verified from outside the sandbox (real network):**

| Check | Result |
| --- | --- |
| `GET /` | 200 — radar renders 3 ranked setups (arb #1 net +$106.93, arb #2 +$50.75, +EV LP $0.37), 12 screener tokens |
| `GET /glossary` | 200 — full plain-English term list, anchors resolve |
| `GET /api/actions/pm-amm` | 200 — **live Devnet market**: "Gold > $3,650 on Dec 14" 48.2 % YES, pool TVL ≈ $1,560.57 mUSDC, 4 transaction actions |
| `GET /api/actions/pm-amm?nocache=1` | icon + links resolve to the production domain |
| Devnet RPC from Vercel | **works** (the sandbox-hosted copy could not reach Devnet — that limitation is gone) |

**Round 2 deployed:** `dpl_BbRhXkJUXygk8xh4CfHCv7v8Ay6U` @ `02dd35d` → READY in 53 s, alias promoted to
`sovereign-predict-iota.vercel.app`, verified live (`/` 200 with radar + screener, `/api/demo/wallet` 200).

> **Deploy discipline:** pushes never trigger a build (`vercel.json` + project setting). Ship with `vercel --prod`.
> Because production was bootstrapped from the feature branch, merging the branch PR into `main` keeps the dashboard's
> "Deploy from main" behaviour honest. Auto-deploy stays off either way.


---

## 6b. Round 2 — live-device feedback (in progress)

Reported after testing **https://sovereign-predict-iota.vercel.app** on iOS Safari + desktop Chrome.

| # | Symptom (your words) | Root cause found in code | Status |
| --- | --- | --- | --- |
| **D13** | Desktop Chrome **cannot scroll down** | `MobileTradeSheet` sets `document.body.style.overflow='hidden'` even when the sheet is CSS-hidden on desktop (`lg:hidden`). Any "Bet"/"Trade" tap on desktop opened it invisibly and froze the page until reload. | ✅ fixed |
| **D14** | Phone: top nav row is **redundant** — same 5 destinations as the bottom bar | `HeaderBar` renders a second full tab row on phones (`order-3 w-full`) on top of `MobileBottomNav` | ✅ fixed |
| **D15** | Phone: left/right space **unbalanced**, nav looks **overlapped on the right** | the floating "Trade ticket / PnL" pill is pinned `right-3` directly above the 4-tab bar and collides with the Portfolio tab; header controls + wallet button crowd the same row | ✅ fixed |
| **D16** | Phone: panels feel **far apart**, detail text **tiny** | `text-[9px]`–`text-[11px]` micro-labels everywhere + `p-4/5` card padding on a 375 px screen | ✅ fixed |
| **D17** | Wallet button opens **phantom.app website** instead of the installed app | wallet-adapter modal has no mobile universal link; only `PhantomWalletAdapter.url` (the marketing site) is used | ✅ fixed |
| **D18** | Want **more wallet providers** + a **prefilled devnet "Hackathon Wallet"** for judges | only Phantom + Solflare adapters wired; `pmAmmBurner.ts` already has a browser keypair engine we can promote to a real adapter | ✅ built |
| **D19** | iOS: accidental **swipe-back** while pinch-zooming / panning | horizontal rails (`sp-rail`, ticker) end flush to the viewport edge and propagate overscroll to Safari's history gesture | ✅ fixed |

**Fixes landed (round 2)**

| # | Fix |
| --- | --- |
| D13 | `MobileTradeSheet` now measures `(min-width:1024px)` and returns `null` there — the body-scroll lock can never fire on desktop. Desktop "Bet/Trade" taps smooth-scroll to the sticky ticket instead (`#sp-ticket-rail`). |
| D14 | Header tab row is `hidden lg:flex`; phones/tablets use the bottom bar only. A footer glossary pill replaces the removed mobile nav link. |
| D15 | Floating PnL/ticket pill is centred (`left-1/2 -translate-x-1/2`), so it no longer collides with the Portfolio tab; main gets `pb-32` clearance. |
| D16 | Phone-only type bump (9/10/11 px → 10.5/11.5/12.5 px), tighter `gap-4`/`space-y-3` rhythm, `-webkit-text-size-adjust`. |
| D17 | New `WalletChooser` with true universal links: Phantom `phantom.app/ul/browse/…`, Solflare `solflare.com/ul/v1/browse/…`, Trust `link.trustwallet.com/open_url?coin_id=501`. Installed wallets connect in-page; unknown ones show install. |
| D18 | Adapters added: Trust, TokenPocket + a real **`HackathonWalletAdapter`** (full sign/signMessage/sendTransaction) backed by a persisted Devnet keypair, prefilled from `DEMO_WALLET_SECRET_KEY` when present. |
| D19 | `overscroll-behavior-y:none` on html/body, `overscroll-behavior-x:contain` on every rail, `touch-action:manipulation` on controls — horizontal swipe no longer leaks into Safari history. |

**Verified:** `npx tsc --noEmit` clean · `npm run build` clean (`/` 148 kB, first load **355 kB**, +18 kB from the new adapters) · `next start` smoke: `/` 200, `/glossary` 200, `/api/demo/wallet` 200 (`{"enabled":false,...}` until the key is set), `/api/actions/pm-amm` 200.

**To switch the prefilled wallet on (2 minutes, you):**
1. Vercel → project `sovereign-predict` → Settings → Environment Variables →
   `DEMO_WALLET_SECRET_KEY` = base58 secret key of your funded Devnet wallet, type **Sensitive**, all environments.
2. Optional `DEMO_WALLET_PUBLIC_KEY` = its address (shown in the UI before connecting).
3. Redeploy once. The chooser's **Hackathon Wallet** row then loads that exact key — and because it shares storage with `pmAmmBurner`, the pm-AMM arena spends from the same funded wallet.
4. Never fund it with mainnet SOL: `/api/demo/wallet` is public by design so the browser can sign.


### Round 3 — iPhone screenshot triage

| # | What the screenshot proves | Action |
| --- | --- | --- |
| **D20** | Radar renders **2 columns + one orphan card**; screener renders the **dense desktop table**; sub-tabs wrap into 2 rows. All three are `sm:`/`md:` rules firing — i.e. the phone is laying out at **768–1023 px** (Safari desktop-site mode or zoomed out), not 390. | Every dense rule moved behind `lg:` (1024). Below that: 1-column radar, card list instead of the table, single swipe row for the tabs. Phones now get the light layout at any width < 1024. |
| **D21** | Tab row order + long labels | `$PREDICT pm-AMM` moved **last** (it is the only tab that swaps to full width). Labels shortened and given glyphs: 🔥 Pump.fun · 📡 Smart Money · 🎯 Binary · 🔀 Poly Arb · 📈 Perps · 💠 pm-AMM |
| **D22** | Floating "Trade ticket" pill sits on top of table rows | Pill only renders when there are open positions (i.e. when it is showing PnL); otherwise the Bet buttons and bottom bar cover that job. |
| **D23** | Phantom "opened the website" | **Docs confirmed:** Phantom moved universal links to `phantom.com` (`phantom.app/ul/...` now lands on marketing). Link rebuilt as `https://phantom.com/ul/browse/<url>?ref=<url>`. |
| **D24** | "All wallets not able to connect" | Chooser no longer closes blindly: it shows Connecting…, a **9 s timeout error** with the reason, and an explicit `Open in <Wallet> app →` link (docs: browse deeplinks must be a real user click). Added the official **Solana Mobile Wallet Adapter** row (`@solana-mobile/wallet-adapter-mobile` is already installed) — the documented way for a phone browser to hand off to Phantom/Solflare. Plus a manual `connect()` fallback if auto-connect does not fire. |


### Round 4 — device retest

| # | Reported | Root cause | Fix |
| --- | --- | --- | --- |
| **D25** | Connect modal will not close when tapping elsewhere | `WalletChooser` was mounted **inside** `<header class="sticky … backdrop-blur-xl">`. `backdrop-filter` makes an ancestor the containing block for `position: fixed`, so the overlay was measured against the 60 px header and the backdrop never covered the page. | Rendered through `createPortal(…, document.body)` + `Escape` to close. Click-outside now works. |
| **D26** | Sub-tab pills look centred on every tab but sit left on Pump.fun | `.sp-rail` had `scroll-snap-type: x proximity` with `scroll-snap-align: start`, so the row stayed snapped mid-scroll; plus `-mx-3 px-3` shifted it 12 px left of every other element. | Snapping removed, gutters normalised, `justify-content: flex-start`. Row now aligns with the content column on every tab. |
| **D27** | TokenPocket opens its website; Trust says "deeplink failed" | We shipped `installUrl`/deeplink for wallets with no reliable universal-link spec (Trust returns an error, TokenPocket has no public browse deeplink). | Both are now shown **only when the app injects its provider** (i.e. inside their in-app browser). No dead rows. Phantom (`phantom.com/ul/browse`, documented) and Solflare stay, plus the Solana Mobile Wallet Adapter row. |


### Round 5 — screenshot audit

| # | Evidence | Cause | Fix |
| --- | --- | --- | --- |
| **D28** | "modal pops for a few seconds then closes, every time" when switching away from the Hackathon Wallet | The sheet auto-closes on `connected`, and you were **already** connected — so every open dismissed itself after 250 ms | Auto-close now only fires when the user actually tapped a wallet in that sheet (`attemptedRef`). Switching/disconnecting keeps the sheet open, with the spinner and error intact. |
| **D29** | Radar still 2-up with the #2 card clipped on the right | That branch renders as a **horizontal rail** showing ~2 cards at once, not a grid | Rail replaced with `grid-cols-1` on phones → one full-width card per row, `lg:grid-cols-3` on desktop. |
| **D30** | Blink test dead-ends at `503 DEPLOYMENT_PAUSED` | **Not our deployment** — that page is served by `dial.to` (Dialect's tester), whose own Vercel deployment is paused. Our action endpoint returns 200 with a live pool | Blink modal no longer depends on dial.to: it renders a **QR of the `solana-action:` URL** (scan with Phantom), a copy button, and a "view raw action JSON" link. |


### Round 6 — WalletConnect (Reown AppKit)

| # | Problem | Cause | Fix |
| --- | --- | --- | --- |
| **D31** | No wallet could be connected from plain iOS Safari: Phantom/Solflare deeplinks need the app, Trust/TokenPocket need their in-app browser | The site only spoke to *injected* providers; Safari on iOS injects none | **WalletConnect (Reown AppKit)** added as a first-class adapter. The modal lists 600+ wallets and deep-links into the installed one, and the session comes back with a signer. Wired as `ReownWalletAdapter`, so every `useWallet()` call site is untouched. Loaded lazily on first tap. |
| **D32** | Judges were typing the long `sovereign-predict-iota` host | No short domain | `https://tsp-sp.vercel.app` added to the project as the primary domain (old host 307-redirects to it); `NEXT_PUBLIC_SITE_URL` updated so metadata/OG/Blink URLs use the short domain. |

Round 6 root cause of the whole wallet saga: a wallet-adapter-only integration is invisible to iOS Safari, which injects nothing. WalletConnect is the only transport that works there — the deep-link-per-wallet approach tried in rounds 2–5 could never cover wallets the user hasn't installed.


### Round 7 — wallet surface reduced to what actually works

| # | Symptom | Cause | Fix |
| --- | --- | --- | --- |
| **D33** | Disconnect WalletConnect → tap Phantom → Phantom's in-app browser opens on "something else" | The Phantom row used `phantom.com/ul/browse`, which **opens Phantom as a browser**, not an authenticate-sign-return round trip | Phantom/Solflare rows no longer carry any universal link. They render **only when the provider is injected into this page** (in-app browser). Everywhere else, the flow is: WalletConnect → pick wallet → approve → return signed in. |
| **D34** | Disconnect Phantom → WalletConnect spins and never shows the wallet list again | WalletConnect persists its pairing in `localStorage` (`wc@2:*`, `@appkit*`), so the next connect **resumed the old session** instead of starting a fresh handshake | `ReownWalletAdapter.disconnect()` now clears the stored pairing after `kit.disconnect('solana')`, and the connect wait was cut from 240 s to 75 s so a stalled session can't leave the header spinning. |
| **D35** | Trust / TokenPocket rows were dead ends | No reachable public universal link; TokenPocket bounced to its website, Trust returned `deeplink failed` | Both removed from the chooser **and** from the adapter list. Trust is reachable through WalletConnect (verified on device). |

The two-ways-to-connect rule, written down so it doesn't drift again: **(1) WalletConnect** = wallet authentication, sign, return to the app — works from any browser; **(2) injected provider** = only inside that wallet's own browser. There is no third "open the wallet as a browser" path.


### Round 8 — judge wallet, funding QR, trade feedback

| # | Ask | Result |
| --- | --- | --- |
| **D36** | Use `GwqqhwGbLfJSZkaYdGhLtqWKaYEfqs6BFQZrGLmP5qW3` as the Hackathon Wallet | The supplied recovery phrase derives that address at **`m/44'/501'/1'/0'`** (account index 1, not Phantom's default 0). Keypair derived offline; `DEMO_WALLET_SECRET_KEY` (Sensitive) + `DEMO_WALLET_PUBLIC_KEY` set on Vercel. The secret never enters the repo. |
| **D37** | Fund it easily | Portfolio now opens with a **Fund this wallet** card: QR (`solana:<address>`), full address, copy, live **Devnet SOL** balance (45 s refresh) and a faucet link. Works for the prefilled wallet *and* any connected wallet. |
| **D38** | Execution must feel responsive | New `ToastProvider` — every trade click now answers: `Signing Devnet swap…` → *confirmed* / *failed* / *fell back to LMSR*, plus an immediate error toast when the size exceeds balance. Prevents double-tap duplicate positions. |
| **D39** | Balance next to the button | The ticket now shows **Available balance** directly above the execute CTA, turning red with "Insufficient balance" when the amount exceeds it. |
| **D40** | Sheet floated centre; desktop scrolled up on execute | Trade sheet is now a **full-height panel** starting at the top (`100dvh`, safe-area padding) instead of a centred/bottom card. Desktop `openTicketSheet()` only scrolls when the rail is genuinely off-screen, so executing no longer yanks the page upward. |


### Round 9 — proof of transaction

| # | Ask | Result |
| --- | --- | --- |
| **D41** | A confirmed devnet trade must show its signature with a Solscan link | The success toast now carries the signature (`5Kd3…9xQp`) plus a **"Proof on Solscan"** button. `src/lib/explorer.ts` builds every explorer URL so devnet links always include `?cluster=devnet`. |
| **D42** | Portfolio transaction history must prove a trade is real | `TradeRecordEntry` gained `signature` + `cluster`. On-chain pm-AMM fills now write a row tagged **`pm-AMM Devnet`** with a clickable signature; everything that never touched the chain is explicitly tagged **"paper · not on-chain"** — the two can no longer be confused. The right-rail trade record in the terminal shows the same tag. |


| **D77** | Create-market screen showed a sentence and no hash — "we can say this is fake" | `client.send.createMarket()` blocks ~30 s waiting for confirmation **before returning**. On a slow confirm it threw, so the app never learned the market id, the PDA or even the hash — and printed prose instead. | Deploy is now **built and sent by the app** (CU.HEAVY + `initializeMarket` + collateral ATA + `depositLiquidity`), so `marketId` is randomU48'd and the PDA derived **before** signing. The signature, `tx …`, `market #N` and `PDA …` appear in the toast, the receipt strip, the popup and the portfolio row the moment the cluster accepts it; confirmation is a background step. |
| **D78** | Receipt strip showed only a label | The strip rendered `label` + a small icon, never the signature text | Rows now print `tx <full signature>` and `PDA <…> · ID #N` in monospace, selectable. |

| **D79** | "The judge asks where is the market I just created?" — it was live but buried at position ~7000 of 7,207 markets | The list sorted by pool TVL, and the refresh only ran *after* the 30 s confirmation wait, so a brand-new 25 mUSDC pool was both last and late | Active markets now sort **newest deployment first** (`startTs` desc), the chain is re-read **immediately after the send** (not after confirmation), the fresh card carries a **NEW** badge + "newest deployment" and a **yours** badge, and a **Yours (N)** filter lists only markets your wallet created. |

| **D80** | Phantom/Solflare swaps and deploys failed: *"Signature verification failed. Missing signature for public key [you]"* | `wallet.signTransaction(tx)` **returns** the signed transaction; it does not mutate in place. We ignored the return, so `tx.serialize()` sent an unsigned transaction, which Phantom simulated as *"Failed to simulate the results of this request"*. Burner mode worked because `tx.sign(burner)` really does mutate. | Swap and deploy now send `await wallet.signTransaction(tx)` and refuse to submit if the signer's signature is missing, with a plain-language reason. **This is why only your own wallet failed while the demo wallet worked.** |
| **D81** | Expired 5-minute markets sat above live ones; no way to choose order | The list had one implicit order (pool TVL) and the newest-first sort trusted the fetch order | Ordering now happens at render time — live markets always outrank expired, then **Sort: newest** (default) or **Sort: biggest pool** via a selector. |
| **D82** | Anyone with the link could spend the Hackathon wallet | The secret was served to every visitor by design | `DEMO_WALLET_ACCESS_TOKEN` is now set (`Hackathon888`). The key is only issued to `?judge=…` links or after the passphrase is entered in the new **Hackathon wallet is locked** prompt, which posts the passphrase to the server for the check. Wrong passphrase = no key, no signature. |

| **D83** | Passphrase prompt appeared on top of the pm-AMM page for everyone, including users on their own Phantom | The lock check ran on mount and opened the modal unconditionally | The lock is now only *detected* on load. The prompt opens when you click **Hackathon wallet 🔒**, or when a burner-mode swap/deploy is attempted while locked. Trading with Phantom never sees it. |
| **D84** | "Local burner" displayed the Hackathon address — wallets appeared mixed up | `DEMO_WALLET_*` keys handed out *before* the passphrase existed were still cached in `localStorage`, and the locked fallback reused that cached key | A `sp-demo-source-v1` marker now records where the cached key came from. When the server refuses (locked), that cached Hackathon key is **deleted** and a fresh throwaway burner is generated — so a locked browser can no longer sign with the funded wallet, and the label matches the address. |
| **D85** | Swap failure text was a 60-character fragment (`custom program error: 0xbcd4`) | The dialog trimmed the message and dropped `err.logs` | Error text now appends the last 12 lines of the failing program log, so an unknown code can be read instead of guessed. Note: `0xbcd4` (48340) is **not** in the pm-AMM error table (6000–6054), so it comes from a program the swap calls — full logs are needed to name it. |

### Round 18 — two defects, verified before shipping

| # | Defect | Why it happened | Verified fix |
| --- | --- | --- | --- |
| **D73** | A swap confirmed on Solscan but never appeared in Portfolio history | The success path had **no `pushReceipt` call**. It was deleted when the "submitted" toast was added and never restored, so only *timed-out* swaps wrote a ledger row — the exact inverse of what should happen. | `pushReceipt(done.label, sig, {kind:'swap'})` now runs **before** any other work in the success path. Grep proof: 6 call sites — swap success, late-landed, unconfirmed, LP, create, claim. |
| **D74** | The portfolio exposed a downloadable private key | Reveal + Save shipped as conveniences | The entire Backup-key block is **deleted** from `DevnetWalletPanel` (`grep -i "backup\|reveal\|secretKey"` → no matches). |
| **D75** | "Anyone can drain the demo wallet" | `/api/demo/wallet` serves the secret so judges need no setup — by design, but it means any visitor can sign | Optional **judge-token gate**: set `DEMO_WALLET_ACCESS_TOKEN` in Vercel and the secret is only served to `?judge=<token>` links. Unset = unchanged behaviour, so the demo cannot break by forgetting it. |
| **D76** | "Trade history doesn't show it" | Two different lists: the bottom-right **Trade Record** is paper fills; on-chain fills live in the **pm-AMM** card | Renamed to **On-chain trades (pm-AMM)** with "tap Proof to open Solscan", showing 8 rows, and the paper Trade Record now says *"paper fills · on-chain swaps are in Portfolio → On-chain trades"*. |

### Round 17 — the compute-budget answer

| # | Evidence | Root cause | Fix |
| --- | --- | --- | --- |
| **D70** | `Program GV1FMG… consumed 399850 of 399850 compute units … exceeded CUs meter` | The pm-AMM swap needs **more than 400k CU**. The SDK ships `CU.DEFAULT = 400_000` and `CU.HEAVY = 1_400_000`, and every swap path uses **HEAVY**. My smoke test used 400k, and my earlier hand-built transaction sent *no* limit at all (200k default) — hence "Program failed to complete" and the ceiling hit at 399,850. | Swap and smoke test both use `CU.HEAVY` (1.4M). The test now reports real compute usage instead of hugging the ceiling. |
| **D71** | A sell felt like 34 s | After every trade the app re-ran `fetchAllMarkets()` (a 6,900-account scan), and the transaction waited on a confirm poll before returning | Post-trade refresh now touches only balances + the selected pool. The swap sends with `sendRawTransaction` and returns the **signature immediately** (receipt + status), confirming in the background. |
| **D72** | "Anyone with that link can download the private key" | The Wallet panel had a one-click **Save** button and an unguarded Reveal | Download removed. Reveal requires ticking *"I understand this key can move the funds"*. A standing warning explains that the demo key ships to the browser by design so judges need no setup, and that it is devnet-only. |

### Round 16 — the honest count

| # | Ask | Delivered |
| --- | --- | --- |
| **D67** | "This is a trading game that fools me" | New **What is actually real** panel at the top of Portfolio: six modules, each tagged **ON-CHAIN**, **LIVE DATA · PAPER FILL**, or **SIMULATED**, with its data source and what pressing the button actually does. Current tally: **1 of 6 settles on-chain** (pm-AMM). |
| **D68** | Named the offenders | Smart Money is marked as live data with **locally generated co-buy clusters** (the Cabal Risk score), Binary LMSR as app-seeded markets, Perps as having no venue. Nothing claims to be an execution it is not. |
| **D69** | "I cannot tell whether pm-AMM even works" | **Test swap** button in the arena header: builds the exact 1 mUSDC swap instruction (compute budget + ATA creates included) and runs it through `simulateTransaction`. Spends nothing, signs nothing, returns **passed** with compute units or **failed** with the decoded program error. |

### Round 15 — my fast path broke swaps; reverted

| # | Symptom | Cause | Fix |
| --- | --- | --- | --- |
| **D63** | Every swap now fails instantly: *"Error processing Instruction 0: Program failed to complete"* | The round-14 fast path hand-built the transaction and **dropped two things the SDK's `send.*` adds**: the `ComputeBudgetProgram.setComputeUnitLimit` pre-instruction and the missing token-account creates. Without the CU bump the pool runs out of compute; without the ATA create the accounts do not exist | Reverted to `client.send.swap()`, which prepends both. Timing stays on screen (`signed, sent and confirmed in X s`) — correctness first, speed second. |
| **D64** | "No indicator shows that it landed" | Success only appeared in a modal and a banner at the top of the page | A persistent **✓ Bought 20.78 YES · 3:19:52 AM · Proof ↗** strip now sits directly under the execute button, plus the receipt lists the new YES/NO balance. |
| **D65** | Market creation froze at ~30 s with a notice nobody understood | Creation is several transactions; the last one timed out client-side although it landed, and the flow dead-ended | On a timed-out create the sheet closes, the market list refreshes, and a plain notice explains the market is being written and to press **Sync chain** rather than deploying the same question twice. |
| **D66** | Raw Anchor/log dumps in the error popup | — | `formatSdkError` now translates the three common families: out-of-compute ("the price moved between quote and send — try again"), expired blockhash ("press again, it rebuilds"), and insufficient funds. |

### Round 14 — Solana speed, not app speed

| # | Symptom | Cause | Fix |
| --- | --- | --- | --- |
| **D59** | "10–20 s to submit — feels like the satoshi era" | Every swap ran `fetchAllMarkets()` (**getProgramAccounts across 6,814 pools**) before signing, proxied every RPC through a Vercel function, then waited on a confirmation poll before showing anything | Swap now builds one instruction against the **selected pool only** (`fetchMarket`), sends with `sendRawTransaction`, and **shows the signature the moment it is accepted**. The 12 s pool re-scan is now 45 s. |
| **D60** | "How do I prove frictionless?" | No timing was visible | A **Last swap: submitted in 0.42s · confirmed in 1.31s** line sits under the balance strip, and the receipt repeats the split. That is the demo: the chain is fast, the app was the slow part. |
| **D61** | Buttons sat on a dead label for 10 s+ | No progress feedback | Waiting buttons now count elapsed seconds (*"Deploying permissionless pm-AMM market… 12s"*), so a long multi-transaction flow is visibly alive. |
| **D62** | Market creation looked like a total failure | Creation is 5+ transactions (YES/NO mints, metadata, market init, seed liquidity) — it is inherently slower than a swap | Same reconciliation and receipt as every other action, plus the elapsed timer. Demo advice: create the market before the pitch, then show a swap for the speed proof. |

### Round 13 — "I don't know what I'm doing"

| # | Complaint | Answer in the product |
| --- | --- | --- |
| **D55** | "Buy YES — what does that even mean?" | A **What this trade does** box sits directly above the execute button and rewrites itself as you change direction and size: *"You pay 10 mUSDC and receive ≈20.78 YES on 'BTC > $56,000'. Each YES pays 1 mUSDC if the market resolves YES — 20.78 mUSDC back. If it resolves NO they are worth 0 and you lose the 10 mUSDC."* Selling and flipping get their own sentences. |
| **D56** | "It just fails, no transaction detail" | Every on-chain action (swap, LP deposit, claim, market creation) now opens a **plain-English receipt** on completion: what you paid, what you received, what the position is worth at expiry, fee, pool price, the signature, and a **View on Solscan** button. No jargon-only rows. |
| **D57** | Same timeout, but on LP deposit / claim / market creation | Reconciliation was only wired to the swap. `settleTxFailure()` is now shared by all four actions: signature → `getSignatureStatuses` (60 s) → *landed* / *submitted* / *rejected*, each with its own receipt and copy. |
| **D58** | Receipt labels read `usdcToYes (10)` | Receipts and Portfolio rows now read **"Bought 20.78 YES · paid 10 mUSDC"**, **"Added 25 mUSDC of liquidity · 1.52% of the pool"**, **"Claimed winnings · swapped 1:1 into mUSDC"**. |

### Round 12 — "it succeeded but the app said it failed"

| # | Finding | Fix |
| --- | --- | --- |
| **D51** | Solscan showed `3FzDizue…` **SUCCESS** (signer `Gwqq…`, 50 SPL tokens moved) while the app showed *"Transaction was not confirmed in 30.00 seconds"* and recorded nothing | A client-side confirm timeout is not a failure. `extractSignatureFromError()` pulls the signature out of web3.js's timeout message, `confirmSignatureOutcome()` polls `getSignatureStatuses` for up to 45 s, and the swap then settles as **landed** (receipt + Solscan link) or **submitted, unconfirmed** (still recorded) or **rejected on-chain**. Applied to the arena swap and the terminal pm-AMM ticket. |
| **D52** | The popup was titled *"Not enough SOL to pay the devnet fee"* for an RPC timeout | The classifier tested `/SOL/i`, which matched the word **"Solana"** in the explorer hint. Now `isGasIssue()` requires real gas phrasing (`airdrop`, `insufficient lamports`, `no devnet sol`, …) and `isMusdcIssue()` handles the token case. |
| **D53** | No way to send, receive or inspect the burner | New `DevnetWalletPanel` in Portfolio: current-asset list (SOL + every SPL token held, mUSDC labelled), **Send** SOL/mUSDC to any address (locally signed, ATA created on demand), address copy + Solscan, and **Backup key** — reveal/copy/download the base58 private key. |
| **D54** | "Is the burner a keypair or a recovery phrase?" | A keypair. Random wallets are raw 64-byte ed25519 keys, so no mnemonic exists to write down — the panel says so and hands you the base58 key to import into Phantom. |

### Round 11 — one wallet, one mode, one popup

| # | Ask | What changed |
| --- | --- | --- |
| **D47** | "Use `Gwqq…5qW3` when I log in with the Hackathon account" | The arena burner tab now resolves through the server key and is labelled **Hackathon wallet** when that key is in use (was a silent random `2kJ8…` key). `resolveTradingSigner()` also reports its source, so the UI can name the wallet it is about to sign with. |
| **D48** | "Put SOL next to mUSDC" | The pm-AMM ticket now carries its own balance strip — **mUSDC · SOL** for the key that will sign that exact swap, with inline *Claim mUSDC* / *Get SOL* buttons that appear only when that balance is too low. |
| **D49** | "Show whether it is burner mode, paper mode or devnet mode" | New `TradeModeBadge`, driven by one `deriveTradeMode()`: **DEVNET · Gwqq…**, **DEVNET · wallet**, **BURNER MODE · 2kJ8…**, **PAPER MODE · simulated**, **NO SOL · on-chain blocked**, **NO mUSDC · on-chain blocked**. It replaces the static "LIVE ON-CHAIN DEVNET" label, which claimed on-chain even in paper mode. |
| **D50** | "Make a popup warning — we never look at the top" | New `AlertDialog`: a blocking, thumb-reachable popup (bottom sheet on mobile, centred on desktop) for every rejected execution — missing SOL, missing mUSDC, RPC rejection — with the raw error in a collapsible-looking detail block and a direct *Open SOL faucet* / *Claim mUSDC now* action. Inline banners stay for success and info. |

### Round 10 — the devnet wallet is the trading wallet

| # | Symptom | Cause | Fix |
| --- | --- | --- | --- |
| **D43** | "The devnet account only exists in Portfolio and is never used in the market" | `getOrCreateBurnerKeypair()` only read `localStorage` and **generated a fresh random key** if the chooser had never been opened — so the funded Hackathon wallet and the signing wallet were two different addresses | New `resolveTradingKeypair()` goes through the shared demo-wallet loader (server key first), and every on-chain path uses it: ticket, arena, deposit modal. The old key is copied to `sp-burner-legacy-v1` before being replaced, so a burner that still held mUSDC is never silently lost. |
| **D44** | Swap failed with a generic RPC error → looked like the devnet wallet was ignored | No preflight; the old code only checked SOL and blindly tried the swap with 0 mUSDC | Preflight now reads **both SOL and mUSDC** before signing. 0 mUSDC → explicit error toast naming the wallet, telling you to claim from the faucet, and falling back to a clearly-labelled paper fill. |
| **D45** | "How do we request mUSDC — the faucet blocks?" | The only source is the external pm-AMM faucet (`pm-amm-devnet.vercel.app/api/faucet`); the program has no mint instruction of its own | `GET /api/pm-amm/faucet` now reports whether Vercel can reach that upstream (reachable / status / latency / body). `POST` failures surface the upstream's own message instead of a generic failure. |
| **D46** | No way to see or get mUSDC | — | Portfolio → **Fund this wallet** now shows **SOL + mUSDC** and a **Claim 1k mUSDC** button against the same address the ticket signs with; the deposit modal links to Solscan and the SOL faucet, and explains that SOL pays fees while mUSDC is the pool token. |

**Answer on the prefilled wallet:** yes — but not hard-coded in the repo (public GitHub + it would be drained instantly).
Design: the key lives in a Vercel **sensitive env var** (`DEMO_WALLET_SECRET_KEY`); `/api/demo/wallet` hands it to the client only so the
one-tap "Hackathon Wallet" can sign locally. Devnet only, never mainnet funds.

---

## 7. Changed / new files

**New libraries:** `riskCopilot.ts`, `opportunityScanner.ts`, `binaryGuard.ts`, `pmAmmStore.ts`, `portfolioTypes.ts`
**New UI:** `OrderTicketCard`, `PortfolioDashboard`, `OpportunityRadar`, `QuickStartGuide`, `MobileTradeSheet`, `MobileBottomNav`, `PayoffBar`, `PmAmmPaperDesk`
**Rewritten:** `TermBadge`, `HeaderBar` (5 tabs + phone wrap)
**Modified:** `TradingTerminal`, `PmAmmArena`, `SmartMoneyPanel`, `ExitPlanPanel`, `terms.ts`, `globals.css`, `pmAmmBurner.ts`, `/api/rpc`, `/api/actions/pm-amm`, README, vercel.json, .gitignore, .npmrc
