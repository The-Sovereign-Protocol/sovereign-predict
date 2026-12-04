'use client';

import React, { useMemo, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { MarketAccount, solscanAccountUrl } from '@pm-amm/sdk';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  ExternalLink,
  Flame,
  Gavel,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Timer,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { DecodedMarketState } from '@/lib/pmAmmHelpers';
import {
  AtomicBundlePlan,
  DecodedBetVault,
  DecodedGroupArena,
  FairOddsVerdict,
  LpDecayTelemetry,
  MandateDecision,
  RoundTripHaircutRow,
  TraderMandateConfig,
  evaluateFairOddsGuard,
  measureRoundTripHaircut,
  previewBetDuelStake,
} from '@/lib/pmAmmEdges';
import type { ResolutionEvidencePacket } from '@/app/api/pm-amm/resolve-proof/route';

// -----------------------------------------------------------------------------
// EDGE 4: Mandate Guard (CRESCO-style standing key + 1-tap exception)
// -----------------------------------------------------------------------------

export function MandateGuardPanel({
  mandate,
  onChangeMandate,
  decision,
  exceptionApproved,
  onApproveException,
  onClearException,
}: {
  mandate: TraderMandateConfig;
  onChangeMandate: (next: TraderMandateConfig) => void;
  decision: MandateDecision;
  exceptionApproved: boolean;
  onApproveException: () => void;
  onClearException: () => void;
}) {
  const tone =
    decision.status === 'ALLOW'
      ? 'border-[#14F195]/45 bg-[#14F195]/[0.08] text-[#14F195]'
      : decision.status === 'EXCEPTION_GRANTED'
        ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
        : 'border-rose-400/50 bg-rose-500/10 text-rose-200';

  return (
    <div className={`rounded-2xl border p-3.5 ${tone}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" />
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
            Mandate Guard · Non-Custodial Key
          </span>
          <span className="rounded-md border border-current/30 px-1.5 py-0.5 font-mono text-[9px] font-bold">
            {decision.code}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeMandate({ ...mandate, enabled: !mandate.enabled })}
            className="rounded-lg border border-white/15 bg-black/30 px-2 py-1 font-mono text-[10px] text-slate-200 hover:border-white/40"
          >
            {mandate.enabled ? 'Mandate ON' : 'Mandate OFF'}
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeMandate({ ...mandate, pausedKillSwitch: !mandate.pausedKillSwitch })
            }
            className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-bold ${
              mandate.pausedKillSwitch
                ? 'border-rose-400/70 bg-rose-500/25 text-rose-200'
                : 'border-white/15 bg-black/30 text-slate-200 hover:border-rose-400/50'
            }`}
          >
            {mandate.pausedKillSwitch ? 'KILL SWITCH ENGAGED' : 'Kill Switch'}
          </button>
        </div>
      </div>

      <p className="mt-2 font-mono text-[11px] font-bold">{decision.summary}</p>
      <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">{decision.detail}</p>

      {decision.checkedRules.length > 0 && (
        <div className="mt-2.5 grid gap-1 sm:grid-cols-2">
          {decision.checkedRules.map((r) => (
            <div
              key={r.rule}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-2 py-1 font-mono text-[10px]"
            >
              <span className="text-slate-300">{r.rule}</span>
              <span className={r.passed ? 'text-[#14F195]' : 'text-rose-300'}>
                {r.passed ? 'PASS' : 'FAIL'} · {r.actual}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-slate-400">
          Daily cap ${mandate.dailySpendCapUsdc} · Single ${mandate.maxSingleTradeUsdc} · Haircut ≤
          {mandate.maxRoundTripHaircutBps} bps · TVL ≥ ${mandate.minPoolTvlUsdc} · Expiry ≥
          {mandate.minRemainingMinutes}m
        </span>
        {decision.status === 'REFUSE' &&
          decision.code !== 'MandatePausedKillSwitch' &&
          !exceptionApproved && (
            <button
              type="button"
              onClick={onApproveException}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 hover:bg-amber-500/30"
            >
              <ShieldAlert className="h-3 w-3" /> Approve Exact Exception Once
            </button>
          )}
        {exceptionApproved && (
          <button
            type="button"
            onClick={onClearException}
            className="inline-flex items-center gap-1 rounded-lg border border-[#14F195]/50 bg-[#14F195]/15 px-2.5 py-1 font-mono text-[10px] font-bold text-[#14F195]"
          >
            <Check className="h-3 w-3" /> 1-Tap Exception Armed (tap to revoke)
          </button>
        )}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// EDGE 1: Haircut Round-Trip Meter + Fair-Odds Guard
// -----------------------------------------------------------------------------

export function HaircutFairOddsPanel({
  market,
  decoded,
  referenceYesPct,
  onReferenceYesPctChange,
  side,
  onSideChange,
  nowSecs,
}: {
  market: MarketAccount;
  decoded: DecodedMarketState;
  referenceYesPct: number;
  onReferenceYesPctChange: (v: number) => void;
  side: 'yes' | 'no';
  onSideChange: (s: 'yes' | 'no') => void;
  nowSecs?: number;
}) {
  const rows: RoundTripHaircutRow[] = useMemo(
    () => measureRoundTripHaircut(market, side, [10, 50, 250], nowSecs),
    [market, side, nowSecs]
  );
  const midRow = rows[1] ?? rows[0];
  const fair: FairOddsVerdict = useMemo(
    () => evaluateFairOddsGuard(referenceYesPct, decoded.yesPrice, side, midRow?.roundTripHaircutBps ?? 0),
    [referenceYesPct, decoded.yesPrice, side, midRow]
  );

  const fairTone =
    fair.verdict === 'STRONG_EDGE'
      ? 'border-[#14F195]/50 bg-[#14F195]/10 text-[#14F195]'
      : fair.verdict === 'FAIR_VALUE'
        ? 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF]'
        : 'border-amber-400/50 bg-amber-500/10 text-amber-200';

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#00F0FF]">
            <Flame className="h-3.5 w-3.5" /> HAIRCUT · True Round-Trip Cost
          </span>
          <div className="flex rounded-lg border border-white/10 bg-black/40 p-0.5 font-mono text-[10px]">
            {(['yes', 'no'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSideChange(s)}
                className={`rounded-md px-2 py-0.5 font-bold uppercase ${
                  side === s ? 'bg-[#14F195]/20 text-[#14F195]' : 'text-slate-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 font-mono text-[10px] text-slate-400">
          Buy {side.toUpperCase()} then instantly sell the same shares. No index-price bias — only real
          pm-AMM curve + 2% USDC-leg fees.
        </p>
        <div className="mt-2 overflow-hidden rounded-xl border border-white/10">
          <table className="w-full font-mono text-[10px] tabular-nums">
            <thead className="bg-white/5 text-slate-400">
              <tr>
                <th className="px-2 py-1.5 text-left">Size</th>
                <th className="px-2 py-1.5 text-right">Round-Trip</th>
                <th className="px-2 py-1.5 text-right">Cost</th>
                <th className="px-2 py-1.5 text-right">0%-Flip</th>
                <th className="px-2 py-1.5 text-right">Saved</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map((r) => (
                <tr key={r.sizeUsdc}>
                  <td className="px-2 py-1.5 text-white">${r.sizeUsdc}</td>
                  <td className="px-2 py-1.5 text-right text-rose-300">
                    {(r.roundTripHaircutBps / 100).toFixed(2)}%
                  </td>
                  <td className="px-2 py-1.5 text-right text-slate-200">
                    ${r.roundTripCostUsdc.toFixed(3)}
                  </td>
                  <td className="px-2 py-1.5 text-right text-[#14F195]">
                    {(r.pureFlipEquivalentBps / 100).toFixed(2)}%
                  </td>
                  <td className="px-2 py-1.5 text-right text-[#00F0FF]">
                    {(r.flipSavingsBps / 100).toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 font-mono text-[10px] leading-relaxed text-slate-400">
          <strong className="text-[#14F195]">0%-Fee Regime Flip:</strong> YES↔NO swaps pay no protocol
          fee on pm-AMM. Exiting a stale thesis via flip instead of USDC sell avoids the second 2%
          leg.
        </p>
      </div>

      <div className={`rounded-2xl border p-3.5 ${fairTone}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold">
            <TrendingUp className="h-3.5 w-3.5" /> FAIR-ODDS GUARD · Manual / Live-Launch Reference
          </span>
          <div className="flex items-center gap-1 font-mono text-[10px]">
            <span className="opacity-75">Ref YES</span>
            <input
              type="number"
              min={1}
              max={99}
              value={Number(referenceYesPct.toFixed(1))}
              onChange={(e) => onReferenceYesPctChange(Number(e.target.value) || 50)}
              className="w-16 rounded-md border border-white/20 bg-black/50 px-1.5 py-0.5 text-right text-white"
            />
            <span className="opacity-75">%</span>
          </div>
        </div>
        <p className="mt-2 font-display text-base font-bold">{fair.headline}</p>
        <p className="mt-1 text-[11px] leading-relaxed opacity-90">{fair.explanation}</p>
        <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[10px]">
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block opacity-70">Signal ({side.toUpperCase()})</span>
            <strong className="text-sm">{fair.referencePct}%</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block opacity-70">Pool ({side.toUpperCase()})</span>
            <strong className="text-sm">{fair.poolPct}%</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block opacity-70">Edge</span>
            <strong className="text-sm">
              {fair.edgePct >= 0 ? '+' : ''}
              {fair.edgePct}%
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// EDGE 2: dC_t Decay Telemetry + Atomic Harvester + Expiry Departures Board
// -----------------------------------------------------------------------------

export function AtomicHarvesterPanel({
  telemetry,
  walletYes,
  walletNo,
  plan,
  onPreview,
  onExecute,
  txPending,
  hasSigner,
}: {
  telemetry: LpDecayTelemetry | null;
  walletYes: number;
  walletNo: number;
  plan: AtomicBundlePlan | null;
  onPreview: () => void;
  onExecute: () => void;
  txPending: boolean;
  hasSigner: boolean;
}) {
  if (!telemetry) {
    return (
      <div className="glass-card rounded-2xl p-6 text-center font-mono text-xs text-slate-400">
        Select an open pm-AMM pool to inspect L_eff decay and harvest dC_t residuals.
      </div>
    );
  }

  const urgencyTone =
    telemetry.urgency === 'CRITICAL_DECAY'
      ? 'border-rose-400/50 bg-rose-500/10 text-rose-200'
      : telemetry.urgency === 'ACTIVE_HARVEST'
        ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
        : 'border-[#14F195]/40 bg-[#14F195]/10 text-[#14F195]';

  return (
    <div className="space-y-3">
      <div className={`rounded-2xl border p-3.5 ${urgencyTone}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Timer className="h-4 w-4" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
              L_eff Decay Telemetry · {telemetry.name}
            </span>
          </div>
          <span className="rounded-md border border-current/30 px-2 py-0.5 font-mono text-[10px] font-bold">
            {telemetry.urgency}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[10px] sm:grid-cols-4">
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block text-slate-400">L_eff Now</span>
            <strong className="text-sm text-white">{telemetry.lEffNow.toFixed(2)}</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block text-slate-400">Decayed to LPs</span>
            <strong className="text-sm text-[#00F0FF]">{telemetry.lEffDecayPct.toFixed(1)}%</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block text-slate-400">Unaccrued</span>
            <strong className="text-sm text-white">{telemetry.unaccruedSecs}s</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/30 p-2">
            <span className="block text-slate-400">Remaining</span>
            <strong className="text-sm text-white">
              {Math.floor(telemetry.remainingSecs / 60)}m
            </strong>
          </div>
        </div>
        <p className="mt-2 font-mono text-[10px] leading-relaxed opacity-90">
          As time passes, L_eff = L_0·√(T−t) decays and the curve releases dC_t inventory to LPs.
          Anyone can accrue; LPs then claim YES+NO residuals and redeem matched pairs 1:1 for mUSDC.
        </p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#D8B4FE]">
            <Layers className="h-3.5 w-3.5" /> ATOMIC dC_t HARVESTER · 1 Signature
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            Wallet: {walletYes.toFixed(2)} YES · {walletNo.toFixed(2)} NO
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[10px]">
          <div className="rounded-lg border border-white/10 bg-black/40 p-2">
            <span className="block text-slate-400">Est. YES release</span>
            <strong className="text-[#14F195]">{telemetry.estReleasableYes.toFixed(3)}</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/40 p-2">
            <span className="block text-slate-400">Est. NO release</span>
            <strong className="text-rose-300">{telemetry.estReleasableNo.toFixed(3)}</strong>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/40 p-2">
            <span className="block text-slate-400">Redeemable pairs</span>
            <strong className="text-[#00F0FF]">
              ${telemetry.estRedeemablePairsUsdc.toFixed(3)}
            </strong>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onPreview}
            disabled={txPending}
            className="clay-pill inline-flex items-center gap-1 rounded-xl px-3 py-2 font-mono text-[11px] font-bold text-slate-200 disabled:opacity-50"
          >
            <RefreshCw className="h-3 w-3" /> Simulate Bundle
          </button>
          <button
            type="button"
            onClick={onExecute}
            disabled={txPending || !hasSigner}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#B829EA] to-[#00F0FF] px-3 py-2 font-mono text-[11px] font-bold text-[#070512] disabled:opacity-45"
          >
            <Zap className="h-3.5 w-3.5" />
            {txPending ? 'Signing atomic tx…' : 'Execute Atomic Harvest + Redeem'}
          </button>
        </div>

        {plan && (
          <div className="mt-3 rounded-xl border border-[#B829EA]/30 bg-[#B829EA]/[0.06] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
              <strong className="text-[#D8B4FE]">{plan.label}</strong>
              <span className="text-slate-300">
                {plan.instructionCount} ixs · {plan.estimatedTxBytes} / {plan.maxSolanaTxBytes} bytes ·{' '}
                {plan.computeUnitBudget.toLocaleString()} CU
              </span>
            </div>
            <ol className="mt-2 space-y-0.5 font-mono text-[10px] text-slate-300">
              {plan.steps.map((s, i) => (
                <li key={i}>
                  {i + 1}. {s}
                </li>
              ))}
            </ol>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full ${
                  plan.estimatedTxBytes > 1100 ? 'bg-amber-400' : 'bg-[#14F195]'
                }`}
                style={{ width: `${Math.min(100, (plan.estimatedTxBytes / plan.maxSolanaTxBytes) * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function DeparturesBoard({
  markets,
  onSelectMarket,
  onHarvestMarket,
  txPending,
}: {
  markets: Array<{ publicKey: PublicKey; decoded: DecodedMarketState }>;
  onSelectMarket: (pda: string) => void;
  onHarvestMarket: (pda: string) => void;
  txPending: boolean;
}) {
  const sorted = useMemo(
    () =>
      [...markets]
        .filter((m) => !m.decoded.resolved)
        .sort((a, b) => a.decoded.remainingSecs - b.decoded.remainingSecs)
        .slice(0, 8),
    [markets]
  );

  return (
    <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-amber-300">
          <Clock className="h-3.5 w-3.5" /> EXPIRY DEPARTURES BOARD · L_eff Countdown
        </span>
        <span className="font-mono text-[10px] text-slate-400">next {sorted.length} departures</span>
      </div>
      <div className="mt-2 space-y-1.5">
        {sorted.length === 0 && (
          <p className="font-mono text-[11px] text-slate-400">No open markets on Devnet.</p>
        )}
        {sorted.map(({ decoded }) => {
          const mins = Math.floor(decoded.remainingSecs / 60);
          const urgent = decoded.remainingSecs <= 3600;
          return (
            <div
              key={decoded.publicKey}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-[10px]"
            >
              <button
                type="button"
                onClick={() => onSelectMarket(decoded.publicKey)}
                className="min-w-0 flex-1 truncate text-left text-slate-200 hover:text-[#00F0FF]"
              >
                {decoded.name}
              </button>
              <span className={urgent ? 'text-rose-300' : 'text-slate-300'}>
                T−{mins}m · L_eff {decoded.lEff.toFixed(1)}
              </span>
              <button
                type="button"
                disabled={txPending}
                onClick={() => onHarvestMarket(decoded.publicKey)}
                className="rounded-lg border border-[#B829EA]/50 bg-[#B829EA]/15 px-2 py-1 font-bold text-[#D8B4FE] hover:bg-[#B829EA]/25 disabled:opacity-45"
              >
                Harvest dC_t
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// EDGE 3: Conviction Duels (BetVault v2 + Plinto guaranteed floor + Blink)
// -----------------------------------------------------------------------------

export function ConvictionDuelsPanel({
  vaults,
  loading,
  selectedVault,
  onSelectVault,
  onRefresh,
  onCreate,
  onCommit,
  onLaunch,
  onClaim,
  onRefund,
  onCopyBlink,
  copiedVault,
  txPending,
  activePubkey,
}: {
  vaults: DecodedBetVault[];
  loading: boolean;
  selectedVault: DecodedBetVault | null;
  onSelectVault: (pda: string) => void;
  onRefresh: () => void;
  onCreate: (input: {
    name: string;
    commitMins: number;
    marketMins: number;
    minTotal: number;
    lpBps: number;
  }) => Promise<void>;
  onCommit: (vault: DecodedBetVault, side: 'yes' | 'no', amount: number) => Promise<void>;
  onLaunch: (vault: DecodedBetVault) => Promise<void>;
  onClaim: (vault: DecodedBetVault) => Promise<void>;
  onRefund: (vault: DecodedBetVault) => Promise<void>;
  onCopyBlink: (vault: DecodedBetVault) => void;
  copiedVault: string | null;
  txPending: boolean;
  activePubkey: string | null;
}) {
  const [newName, setNewName] = useState('Will this attention narrative break out in 24h?');
  const [commitMins, setCommitMins] = useState('15');
  const [marketMins, setMarketMins] = useState('60');
  const [minTotal, setMinTotal] = useState('20');
  const [lpBps, setLpBps] = useState('5000');
  const [stakeAmount, setStakeAmount] = useState('10');
  const [stakeSide, setStakeSide] = useState<'yes' | 'no'>('yes');

  const preview = useMemo(() => {
    if (!selectedVault) return null;
    return previewBetDuelStake(
      selectedVault.yesTotalUsdc,
      selectedVault.noTotalUsdc,
      stakeSide,
      Number(stakeAmount) || 0,
      selectedVault.requestedLpBps
    );
  }, [selectedVault, stakeSide, stakeAmount]);

  return (
    <div className="grid gap-3 lg:grid-cols-12">
      <div className="space-y-3 lg:col-span-5">
        <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#D8B4FE]">
            <Swords className="h-3.5 w-3.5" /> LAUNCH CONVICTION DUEL · BetVault v2
          </span>
          <p className="mt-1 font-mono text-[10px] leading-relaxed text-slate-400">
            Two sides stake one pot. At launch the pot becomes pm-AMM liquidity; the winner takes
            the pot plus 1% creator swap fees. LP share is hard-capped at the favourite&apos;s share
            so winners never get less than 1.0x principal.
          </p>
          <div className="mt-2 rounded-xl border border-[#14F195]/30 bg-[#14F195]/[0.06] p-2.5 font-mono text-[10px] leading-relaxed text-[#14F195]">
            <strong>Plinto-style Guaranteed Principal Floor</strong>
            <p className="mt-0.5 text-slate-300">
              effective_lp_bps = min(lp_bps, favourite_share) → kept_collateral = pot × (1 −
              effective_lp_bps). Winners split at least their own principal back; the remainder
              earns 1% creator swap fees from outside traders.
            </p>
          </div>
          <div className="mt-2 space-y-2">
            <input
              value={newName}
              maxLength={48}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              placeholder="Duel question"
            />
            <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
              <label className="text-slate-400">
                Commit (min)
                <input
                  type="number"
                  min={1}
                  value={commitMins}
                  onChange={(e) => setCommitMins(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-white"
                />
              </label>
              <label className="text-slate-400">
                Market (min)
                <input
                  type="number"
                  min={5}
                  value={marketMins}
                  onChange={(e) => setMarketMins(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-white"
                />
              </label>
              <label className="text-slate-400">
                Min pot (mUSDC)
                <input
                  type="number"
                  min={1}
                  value={minTotal}
                  onChange={(e) => setMinTotal(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-white"
                />
              </label>
              <label className="text-slate-400">
                LP share (bps)
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={500}
                  value={lpBps}
                  onChange={(e) => setLpBps(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-white"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={txPending || !activePubkey}
              onClick={() =>
                void onCreate({
                  name: newName,
                  commitMins: Number(commitMins) || 15,
                  marketMins: Number(marketMins) || 60,
                  minTotal: Number(minTotal) || 20,
                  lpBps: Number(lpBps) || 5000,
                })
              }
              className="w-full rounded-xl bg-gradient-to-r from-[#B829EA] to-[#14F195] px-3 py-2.5 font-display text-xs font-bold text-[#070512] disabled:opacity-45"
            >
              {txPending ? 'Signing…' : 'Create Duel on Devnet'}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 lg:col-span-7">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] font-bold text-slate-300">
            Live Duels ({vaults.length})
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="clay-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-[10px] text-[#00F0FF]"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Sync
          </button>
        </div>

        {vaults.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-black/30 p-5 text-center font-mono text-[11px] text-slate-400">
            No BetVault v2 duels found. Create the first Bull vs Cabal duel.
          </div>
        ) : (
          <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
            {vaults.map((v) => {
              const isSel = selectedVault?.publicKey === v.publicKey;
              return (
                <div
                  key={v.publicKey}
                  onClick={() => onSelectVault(v.publicKey)}
                  className={`cursor-pointer rounded-2xl border p-3 transition ${
                    isSel
                      ? 'border-[#B829EA]/60 bg-[#B829EA]/[0.08]'
                      : 'border-white/10 bg-black/30 hover:border-white/25'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#D8B4FE]">{v.phase}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      Pot ${v.totalPotUsdc.toFixed(2)} · {v.impliedYesPct}% YES
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-white">{v.name}</p>
                  <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[10px]">
                    <div className="rounded-lg bg-black/40 p-1.5">
                      <span className="block text-slate-400">Guaranteed Floor</span>
                      <strong className="text-[#14F195]">
                        ${v.keptPrincipalFloorUsdc.toFixed(2)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-black/40 p-1.5">
                      <span className="block text-slate-400">Effective LP</span>
                      <strong className="text-white">{(v.effectiveLpBps / 100).toFixed(1)}%</strong>
                    </div>
                    <div className="rounded-lg bg-black/40 p-1.5">
                      <span className="block text-slate-400">AMM Liquidity</span>
                      <strong className="text-[#00F0FF]">${v.ammLiquiditySliceUsdc.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedVault && (
          <div className="rounded-2xl border border-[#14F195]/30 bg-[#14F195]/[0.05] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-[#14F195]">
                Stake in: {selectedVault.name}
              </span>
              <button
                type="button"
                onClick={() => onCopyBlink(selectedVault)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-2 py-1 font-mono text-[10px] text-slate-200 hover:border-[#00F0FF]/50"
              >
                {copiedVault === selectedVault.publicKey ? (
                  <Check className="h-3 w-3 text-[#14F195]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Share Blink
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-white/10 bg-black/40 p-0.5 font-mono text-[10px]">
                {(['yes', 'no'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStakeSide(s)}
                    className={`rounded-md px-3 py-1 font-bold uppercase ${
                      stakeSide === s
                        ? s === 'yes'
                          ? 'bg-[#14F195]/20 text-[#14F195]'
                          : 'bg-rose-500/20 text-rose-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                value={stakeAmount}
                onChange={(e) => setStakeAmount(e.target.value)}
                className="w-24 rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 font-mono text-xs text-white"
              />
              <button
                type="button"
                disabled={txPending || selectedVault.phase !== 'COMMIT_OPEN'}
                onClick={() => void onCommit(selectedVault, stakeSide, Number(stakeAmount) || 0)}
                className="flex-1 rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-3 py-2 font-display text-xs font-bold text-[#070512] disabled:opacity-40"
              >
                Stake {stakeSide.toUpperCase()} on Devnet
              </button>
            </div>

            {preview && (
              <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[10px] sm:grid-cols-4">
                <div className="rounded-lg border border-white/10 bg-black/30 p-2">
                  <span className="block text-slate-400">Next YES odds</span>
                  <strong className="text-white">{preview.nextYesPct}%</strong>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/30 p-2">
                  <span className="block text-slate-400">Effective LP</span>
                  <strong className="text-white">{preview.effectiveLpPct}%</strong>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/30 p-2">
                  <span className="block text-slate-400">Kept floor</span>
                  <strong className="text-[#14F195]">${preview.keptFloorUsdc.toFixed(2)}</strong>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/30 p-2">
                  <span className="block text-slate-400">Winner multiple</span>
                  <strong className="text-[#14F195]">
                    ≥ {preview.guaranteedMinimumMultiple.toFixed(1)}x
                  </strong>
                </div>
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-2">
              {selectedVault.phase === 'READY_TO_LAUNCH' && (
                <button
                  type="button"
                  disabled={txPending}
                  onClick={() => void onLaunch(selectedVault)}
                  className="rounded-lg border border-[#00F0FF]/50 bg-[#00F0FF]/15 px-3 py-1.5 font-mono text-[10px] font-bold text-[#00F0FF]"
                >
                  Launch Pot → pm-AMM Liquidity
                </button>
              )}
              {selectedVault.phase === 'SETTLED' && (
                <button
                  type="button"
                  disabled={txPending}
                  onClick={() => void onClaim(selectedVault)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#14F195]/50 bg-[#14F195]/15 px-3 py-1.5 font-mono text-[10px] font-bold text-[#14F195]"
                >
                  <Trophy className="h-3 w-3" /> Claim Winnings
                </button>
              )}
              {(selectedVault.phase === 'REFUNDABLE_UNDER_MIN' || selectedVault.phase === 'VOIDED') && (
                <button
                  type="button"
                  disabled={txPending}
                  onClick={() => void onRefund(selectedVault)}
                  className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 font-mono text-[10px] font-bold text-amber-200"
                >
                  Refund Stake
                </button>
              )}
              <a
                href={solscanAccountUrl(selectedVault.publicKey, 'devnet')}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 font-mono text-[10px] text-slate-300"
              >
                Vault PDA <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// EDGE 5: GroupMarket Σ p_i Arb Scanner + Evidence-Backed Resolution
// -----------------------------------------------------------------------------

export function GroupArbPanel({
  groups,
  loading,
  onRefresh,
  onExecuteBasket,
  txPending,
}: {
  groups: DecodedGroupArena[];
  loading: boolean;
  onRefresh: () => void;
  onExecuteBasket: (group: DecodedGroupArena, side: 'yes' | 'no') => void;
  txPending: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#00F0FF]">
            <ArrowRightLeft className="h-3.5 w-3.5" /> GROUPMARKET Σ p_i = 100% ARB SCANNER
          </span>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            Multi-outcome categorical markets must sum to 100%. When the basket drifts, one atomic
            multi-leg swap captures the incoherence.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="clay-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-[10px] text-[#00F0FF]"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Sync Groups
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-black/30 p-5 text-center font-mono text-[11px] text-slate-400">
          No multi-outcome GroupMarkets on Devnet yet. Group legs will appear here when created.
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {groups.map((g) => {
            const arb = g.arbDirection !== 'COHERENT';
            return (
              <div
                key={g.publicKey}
                className={`rounded-2xl border p-3.5 ${
                  arb ? 'border-[#14F195]/50 bg-[#14F195]/[0.06]' : 'border-white/10 bg-black/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-white">{g.name}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                      arb ? 'bg-[#14F195]/20 text-[#14F195]' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    Σ YES {g.sumYesPct}% · drift {g.driftPct}%
                  </span>
                </div>
                <div className="mt-2 space-y-1">
                  {g.legs.map((leg) => (
                    <div
                      key={leg.marketPda}
                      className="flex items-center justify-between rounded-lg bg-black/40 px-2 py-1 font-mono text-[10px]"
                    >
                      <span className="truncate text-slate-300">
                        #{leg.legIndex} {leg.name}
                      </span>
                      <span className="text-[#14F195]">{leg.yesPct}%</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-slate-400">
                    {g.arbDirection === 'COHERENT'
                      ? 'Coherent — no riskless basket'
                      : `${g.arbDirection} · est. gross ${g.estGrossArbPct}%`}
                  </span>
                  {arb && (
                    <button
                      type="button"
                      disabled={txPending}
                      onClick={() =>
                        onExecuteBasket(g, g.arbDirection === 'BUY_ALL_YES_BASKET' ? 'yes' : 'no')
                      }
                      className="rounded-lg bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-3 py-1.5 font-mono text-[10px] font-bold text-[#070512] disabled:opacity-45"
                    >
                      {txPending ? 'Signing…' : 'Atomic Basket Swap'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Evidence-backed resolution proof card (Backstop + /proof ledger)
// -----------------------------------------------------------------------------

export function ResolutionProofCard({
  marketPda,
  marketName,
  onNotify,
}: {
  marketPda: string;
  marketName: string;
  onNotify: (kind: 'ok' | 'err', text: string, sig?: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [packet, setPacket] = useState<ResolutionEvidencePacket | null>(null);
  const [threshold, setThreshold] = useState('50');
  const [refScore, setRefScore] = useState('');

  const generate = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/pm-amm/resolve-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marketPda,
          targetThreshold: Number(threshold),
          referenceScore: refScore.trim() === '' ? undefined : Number(refScore),
          evidenceSource: 'User-supplied observed metric + on-chain market state',
        }),
      });
      const data = (await res.json()) as { ok?: boolean; packet?: ResolutionEvidencePacket; error?: string };
      if (data.ok && data.packet) {
        setPacket(data.packet);
        onNotify('ok', `SHA-256 evidence packet ${data.packet.proofId} anchored to Devnet slot ${data.packet.solanaSlot}.`);
      } else {
        onNotify('err', data.error || 'Failed to generate evidence packet');
      }
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Evidence endpoint unreachable');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#00F0FF]">
          <Gavel className="h-3.5 w-3.5" /> EVIDENCE-BACKED RESOLUTION · SHA-256
        </span>
        <span className="max-w-[220px] truncate font-mono text-[10px] text-slate-400">
          {marketName}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="font-mono text-[10px] text-slate-400">
          Threshold
          <input
            type="number"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="mt-0.5 block w-20 rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-white"
          />
        </label>
        <label className="font-mono text-[10px] text-slate-400">
          Observed metric (0–100, required)
          <input
            type="number"
            value={refScore}
            onChange={(e) => setRefScore(e.target.value)}
            placeholder="required"
            className="mt-0.5 block w-28 rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-white"
          />
        </label>
        <button
          type="button"
          disabled={loading}
          onClick={() => void generate()}
          className="inline-flex items-center gap-1 rounded-xl border border-[#00F0FF]/50 bg-[#00F0FF]/15 px-3 py-2 font-mono text-[11px] font-bold text-[#00F0FF] disabled:opacity-50"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {loading ? 'Hashing Devnet state…' : 'Generate Resolution Proof'}
        </button>
      </div>
      {packet && (
        <div className="mt-3 rounded-xl border border-[#14F195]/30 bg-[#14F195]/[0.05] p-3 font-mono text-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-[#14F195]">{packet.proofId}</strong>
            <span className="text-slate-300">
              slot {packet.solanaSlot} · YES {packet.poolImpliedYesPct}% · TVL ${packet.poolTvlUsdc}
            </span>
          </div>
          <p className="mt-1 break-all text-[#00F0FF]">sha256:{packet.sha256EvidenceDigest}</p>
          <p className="mt-1 text-slate-300">
            Rule: {packet.evidenceRule} → <strong>{packet.recommendedOutcome.toUpperCase()}</strong>
          </p>
          <p className="mt-0.5 text-slate-400">{packet.confidenceNote}</p>
          <a
            href={`/proof?market=${encodeURIComponent(packet.marketPda)}#proofs`}
            className="mt-1.5 inline-flex items-center gap-1 text-[#14F195] underline"
          >
            View in Reality Ledger <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
    </div>
  );
}

// Shared banner for markets initialized from a live external quote
export function LaunchDraftBanner({
  draft,
  onDismiss,
}: {
  draft: { name: string; initialPriceBps: number; referenceYesPct?: number; sourceLabel?: string };
  onDismiss: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#B829EA]/45 bg-[#B829EA]/10 px-4 py-2.5 font-mono text-[11px]">
      <span className="inline-flex items-center gap-1.5 text-[#e5a8ff]">
        <Sparkles className="h-3.5 w-3.5" />
        Live draft from <strong>{draft.sourceLabel || 'Sovereign Signal'}</strong>: {draft.name} · initial YES{' '}
        {(draft.initialPriceBps / 100).toFixed(1)}%
        {typeof draft.referenceYesPct === 'number' && (
          <> · reference {draft.referenceYesPct.toFixed(1)}%</>
        )}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-lg border border-white/15 px-2 py-1 text-[10px] text-slate-300 hover:text-white"
      >
        Dismiss
      </button>
    </div>
  );
}

export { AlertTriangle, CheckCircle2, Coins };