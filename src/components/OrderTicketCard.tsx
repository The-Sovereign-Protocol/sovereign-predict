'use client';

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  GitCompareArrows,
  Layers,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import { TermTheme } from '@/config/terms';
import { AttentionMarket, BinaryMarket } from '@/lib/lmsr';
import { ExitPlanConfig } from '@/lib/exitEngine';
import { BinaryGuardConfig } from '@/lib/binaryGuard';
import { RiskAssessment } from '@/lib/riskCopilot';
import { OrderBookDepthSnapshot } from '@/lib/screener/orderBookDepth';
import { TermBadge } from './TermBadge';
import { ExitPlanPanel } from './ExitPlanPanel';
import { OrderBookDepthBar } from './OrderBookDepthBar';
import { PayoffBar } from './PayoffBar';

export interface LinkedBinaryInfo {
  question: string;
  binaryYesPct: number;
  polyYesPct: number | null;
  spreadPct: number | null;
}

interface OrderTicketCardProps {
  theme: TermTheme;
  ogUnlocked: boolean;
  onOpenOgModal: () => void;

  balanceUsd: number;
  amountUsd: number;
  onAmountChange: (value: number) => void;

  orderMode: 'attention' | 'binary';
  onChangeOrderMode: (mode: 'attention' | 'binary') => void;

  attentionMarket: AttentionMarket;
  binaryMarket: BinaryMarket;
  binaryPrices: { yes: number; no: number };
  binaryQuote: { shares: number; avgPrice: number };

  perpDirection: 'LONG' | 'SHORT';
  onDirectionChange: (dir: 'LONG' | 'SHORT') => void;
  leverage: number;
  onLeverageChange: (lev: number) => void;
  exitPlan: ExitPlanConfig;
  onExitPlanChange: (plan: ExitPlanConfig) => void;

  binarySide: 'YES' | 'NO';
  onBinarySideChange: (side: 'YES' | 'NO') => void;
  binaryEngine: 'lmsr' | 'pm_amm';
  onBinaryEngineChange: (engine: 'lmsr' | 'pm_amm') => void;
  pmPoolLabel: string | null;
  pmPoolRemainingSecs: number | null;
  binaryGuard: BinaryGuardConfig;
  onBinaryGuardChange: (config: BinaryGuardConfig) => void;

  depth: OrderBookDepthSnapshot;
  shieldedMode: boolean;
  pmAmmTxLoading: boolean;
  orderFeedback: string | null;

  risk: RiskAssessment;
  payoff: { maxLossUsd: number; maxProfitUsd: number; note?: string };
  safeSizeLabel: string | null;
  onSafeSize: (riskPct: number) => void;
  onApplyGuard: () => void;
  onHedge: () => void;

  linked: LinkedBinaryInfo | null;
  onTradeLinked: () => void;
  onOpenArena: () => void;

  onExecutePerp: () => void;
  onExecuteBinary: () => void;
}

const RISK_STYLES = {
  ok: {
    wrap: 'border-[#14F195]/35 bg-[#14F195]/[0.07]',
    icon: 'text-[#14F195]',
    text: 'text-[#14F195]',
    Icon: ShieldCheck,
  },
  warn: {
    wrap: 'border-amber-400/40 bg-amber-400/[0.08]',
    icon: 'text-amber-400',
    text: 'text-amber-300',
    Icon: AlertTriangle,
  },
  block: {
    wrap: 'border-rose-500/45 bg-rose-500/[0.09]',
    icon: 'text-rose-400',
    text: 'text-rose-300',
    Icon: ShieldAlert,
  },
} as const;

export function OrderTicketCard({
  theme,
  ogUnlocked,
  onOpenOgModal,
  balanceUsd,
  amountUsd,
  onAmountChange,
  orderMode,
  onChangeOrderMode,
  attentionMarket,
  binaryMarket,
  binaryPrices,
  binaryQuote,
  perpDirection,
  onDirectionChange,
  leverage,
  onLeverageChange,
  exitPlan,
  onExitPlanChange,
  binarySide,
  onBinarySideChange,
  binaryEngine,
  onBinaryEngineChange,
  pmPoolLabel,
  pmPoolRemainingSecs,
  binaryGuard,
  onBinaryGuardChange,
  depth,
  shieldedMode,
  pmAmmTxLoading,
  orderFeedback,
  risk,
  payoff,
  safeSizeLabel,
  onSafeSize,
  onApplyGuard,
  onHedge,
  linked,
  onTradeLinked,
  onOpenArena,
  onExecutePerp,
  onExecuteBinary,
}: OrderTicketCardProps) {
  const riskStyle = RISK_STYLES[risk.level];
  const RiskIcon = riskStyle.Icon;

  const decayRiskPct =
    pmPoolRemainingSecs === null
      ? 0
      : Math.max(0, Math.min(100, 100 - (pmPoolRemainingSecs / 3600) * 6));
  const decayHours = pmPoolRemainingSecs === null ? null : pmPoolRemainingSecs / 3600;

  return (
    <div className="glass-card space-y-3 rounded-2xl p-4 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F0FF]">
            {orderMode === 'attention' ? 'Attention Perp ticket' : 'Binary outcome ticket'}
          </div>
          <h2 className="sp-break mt-0.5 text-sm font-bold leading-snug text-white">
            {orderMode === 'attention'
              ? `$${attentionMarket.ticker} · ${attentionMarket.topic}`
              : binaryMarket.question}
          </h2>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">
            {orderMode === 'attention' ? (
              <>
                <strong className="text-slate-200">Mindshare score</strong> is the 0–100 attention
                index. You win if it rises (long) or falls (short).
              </>
            ) : (
              <>
                <strong className="text-slate-200">Binary odds</strong> pay $1.00 per winning share
                at settlement. Buy the side you think is underpriced.
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 rounded-lg border border-white/10 bg-black/30 p-0.5 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => onChangeOrderMode('attention')}
            className={`rounded-md px-2 py-1 font-bold ${
              orderMode === 'attention' ? 'bg-[#14F195]/20 text-[#14F195]' : 'text-slate-400'
            }`}
          >
            Perp
          </button>
          <button
            type="button"
            onClick={() => onChangeOrderMode('binary')}
            className={`rounded-md px-2 py-1 font-bold ${
              orderMode === 'binary' ? 'bg-[#00F0FF]/20 text-[#00F0FF]' : 'text-slate-400'
            }`}
          >
            Binary
          </button>
        </div>
      </div>

      {/* Cross-market link: same narrative, better instrument */}
      {orderMode === 'attention' && linked && (
        <button
          type="button"
          onClick={onTradeLinked}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#B829EA]/35 bg-[#B829EA]/[0.08] px-2.5 py-2 text-left transition hover:border-[#B829EA]/70"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <GitCompareArrows className="h-3.5 w-3.5 shrink-0 text-[#e5a8ff]" />
            <span className="min-w-0">
              <span className="block truncate font-mono text-[10px] font-bold text-[#e5a8ff]">
                Also tradable as a binary
              </span>
              <span className="block truncate text-[10px] text-slate-300">
                YES {linked.binaryYesPct.toFixed(0)}¢
                {linked.polyYesPct !== null
                  ? ` · Polymarket ${linked.polyYesPct.toFixed(1)}¢ (${linked.spreadPct !== null && linked.spreadPct >= 0 ? '+' : ''}${linked.spreadPct?.toFixed(1)}¢ spread)`
                  : ''}
              </span>
            </span>
          </span>
          <span className="shrink-0 rounded-lg bg-white/10 px-2 py-1 font-mono text-[10px] font-bold text-white">
            Compare →
          </span>
        </button>
      )}

      {/* Amount */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">Available balance</span>
          <span className="font-mono font-bold text-[#14F195] tabular-nums">
            ${balanceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
            USDC
          </span>
        </div>

        <div className="clay-pill flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
          <span className="text-xs font-medium text-slate-300">Amount (USDC)</span>
          <input
            type="number"
            min={1}
            step={5}
            inputMode="decimal"
            value={amountUsd}
            onChange={(e) => onAmountChange(Math.max(1, Number(e.target.value) || 0))}
            className="w-28 bg-transparent text-right font-mono text-base font-bold text-white outline-none tabular-nums"
          />
        </div>

        <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
          {[25, 100, 250, 500].map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => onAmountChange(amt)}
              className={`clay-pill rounded-xl py-1.5 font-bold tabular-nums ${
                amountUsd === amt ? 'border-[#00F0FF]/70 text-[#00F0FF]' : 'text-slate-300'
              }`}
            >
              ${amt}
            </button>
          ))}
        </div>

        {/* Safe sizing from the risk copilot */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Safe size
          </span>
          {[0.01, 0.02, 0.05].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => onSafeSize(pct)}
              className="clay-pill rounded-lg px-2 py-1 font-mono text-[10px] font-bold text-[#14F195] hover:border-[#14F195]/60"
              title={`Size the trade so a stop-out costs ${(pct * 100).toFixed(0)}% of your balance`}
            >
              {(pct * 100).toFixed(0)}% risk
            </button>
          ))}
          {safeSizeLabel && (
            <span className="font-mono text-[10px] text-slate-400">{safeSizeLabel}</span>
          )}
        </div>
      </div>

      {/* Pre-trade risk guardrail */}
      <div className={`rounded-xl border px-2.5 py-2 ${riskStyle.wrap}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider ${riskStyle.text}`}>
            <RiskIcon className="h-3.5 w-3.5" />
            {risk.headline}
          </span>
          {(risk.level !== 'ok' || orderMode === 'attention') && (
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={onApplyGuard}
                className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white hover:border-[#14F195]/60"
                title="Arm the stop, enable break-even lock and safe size"
              >
                Apply guard
              </button>
              {orderMode === 'attention' && (
                <button
                  type="button"
                  onClick={onHedge}
                  className="rounded-md border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-rose-200 hover:border-rose-300"
                  title="Short the narrative at 1x with the stop armed"
                >
                  Hedge
                </button>
              )}
            </div>
          )}
        </div>
        <ul className="mt-1 space-y-0.5">
          {risk.reasons.slice(0, 2).map((reason) => (
            <li key={reason} className="flex gap-1 text-[10px] leading-snug text-slate-300">
              <span className="text-slate-500">•</span>
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      </div>

      {orderMode === 'attention' ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => onDirectionChange('LONG')}
              className={`clay-pill flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-bold ${
                perpDirection === 'LONG' ? 'border-[#14F195]/75 text-[#14F195]' : 'text-slate-300'
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
              Long
            </button>
            <button
              type="button"
              onClick={() => onDirectionChange('SHORT')}
              className={`clay-pill flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-bold ${
                perpDirection === 'SHORT' ? 'border-rose-400/75 text-rose-300' : 'text-slate-300'
              }`}
            >
              <ArrowDownRight className="h-4 w-4" />
              Short
            </button>
          </div>

          <div className="flex items-center justify-between border-y border-white/10 py-2.5 text-xs">
            <span className="text-slate-300">
              <TermBadge termKey="mindshare_score" theme={theme} showIcon={false} />
              <strong className="ml-1 font-mono text-white tabular-nums">
                {attentionMarket.indexScore.toFixed(1)}
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 5].map((lev) => (
                <button
                  key={lev}
                  type="button"
                  onClick={() => onLeverageChange(lev)}
                  className={`clay-pill rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold ${
                    leverage === lev ? 'border-[#00F0FF]/75 text-[#00F0FF]' : 'text-slate-300'
                  }`}
                >
                  {lev}x
                </button>
              ))}
            </div>
          </div>

          <ExitPlanPanel
            theme={theme}
            entryScore={attentionMarket.indexScore}
            direction={perpDirection}
            collateralUsd={amountUsd}
            leverage={leverage}
            fundingRate8h={attentionMarket.fundingRate8h}
            plan={exitPlan}
            onChangePlan={onExitPlanChange}
            ogUnlocked={ogUnlocked}
            onOpenOgModal={onOpenOgModal}
          />

          <PayoffBar
            maxLossUsd={payoff.maxLossUsd}
            maxProfitUsd={payoff.maxProfitUsd}
            note={payoff.note}
          />
        </>
      ) : (
        <>
          {/* Settlement engine */}
          <div className="rounded-lg border border-[#1E293B] bg-[#080B11] px-3 py-2 font-mono text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Settlement engine</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => onBinaryEngineChange('pm_amm')}
                  className={`rounded px-2 py-0.5 font-bold ${
                    binaryEngine === 'pm_amm' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  $PREDICT pm-AMM
                </button>
                <button
                  type="button"
                  onClick={() => onBinaryEngineChange('lmsr')}
                  className={`rounded px-2 py-0.5 font-bold ${
                    binaryEngine === 'lmsr' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  LMSR Instant
                </button>
              </div>
            </div>
            {binaryEngine === 'pm_amm' && (
              <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
                <span className="inline-flex min-w-0 items-center gap-1 text-slate-300">
                  <Layers className="h-3 w-3 shrink-0 text-emerald-300" />
                  <span className="truncate">{pmPoolLabel ?? 'No live pool cached yet'}</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenArena}
                  className="shrink-0 rounded border border-emerald-400/40 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300"
                >
                  Open arena
                </button>
              </div>
            )}
          </div>

          {/* On-chain time-decay risk meter */}
          {binaryEngine === 'pm_amm' && decayHours !== null && (
            <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock3 className="h-3 w-3" />
                  Liquidity decay  L_eff ∝ √(T−t)
                </span>
                <span className={decayRiskPct > 65 ? 'font-bold text-amber-300' : 'text-slate-300'}>
                  {decayHours.toFixed(1)}h left
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full ${decayRiskPct > 65 ? 'bg-amber-400' : 'bg-[#14F195]'}`}
                  style={{ width: `${Math.max(4, decayRiskPct)}%` }}
                />
              </div>
              {decayRiskPct > 65 && (
                <p className="mt-1 text-[10px] text-amber-300">
                  Near expiry: pool depth shrinks fast, so quotes move more per trade. Expect higher
                  slippage or provide liquidity for the final fee burst.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
            <button
              type="button"
              onClick={() => onBinarySideChange('YES')}
              className={`rounded-lg border py-2.5 font-bold ${
                binarySide === 'YES'
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                  : 'border-[#1E293B] bg-[#080B11] text-slate-400'
              }`}
            >
              Buy YES · {(binaryPrices.yes * 100).toFixed(1)}¢
            </button>
            <button
              type="button"
              onClick={() => onBinarySideChange('NO')}
              className={`rounded-lg border py-2.5 font-bold ${
                binarySide === 'NO'
                  ? 'border-rose-400/70 bg-rose-500/20 text-rose-300'
                  : 'border-[#1E293B] bg-[#080B11] text-slate-400'
              }`}
            >
              Buy NO · {(binaryPrices.no * 100).toFixed(1)}¢
            </button>
          </div>

          <div className="flex justify-between rounded-lg border border-[#1E293B] bg-[#080B11] px-3 py-2 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">Est. payout shares</span>
            <span className="font-bold text-white">
              {binaryQuote.shares.toFixed(2)} shares @ {(binaryQuote.avgPrice * 100).toFixed(1)}¢
            </span>
          </div>

          {/* Binary auto-protection */}
          <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
            <label className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={binaryGuard.enabled}
                  onChange={(e) =>
                    onBinaryGuardChange({ ...binaryGuard, enabled: e.target.checked })
                  }
                  className="accent-emerald-400"
                />
                <Shield className="h-3 w-3 text-[#14F195]" />
                Auto-protect this binary position
              </span>
              <span className="text-[9px] text-slate-400">Exit rules</span>
            </label>
            {binaryGuard.enabled && (
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                <label className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1">
                  <span className="text-emerald-300">Take profit +</span>
                  <input
                    type="number"
                    min={2}
                    max={80}
                    value={binaryGuard.takeProfitCents}
                    onChange={(e) =>
                      onBinaryGuardChange({
                        ...binaryGuard,
                        takeProfitCents: Math.max(2, Number(e.target.value) || 2),
                      })
                    }
                    className="w-10 bg-transparent text-right font-bold text-white outline-none"
                  />
                  <span className="text-slate-500">¢</span>
                </label>
                <label className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1">
                  <span className="text-rose-300">Stop loss −</span>
                  <input
                    type="number"
                    min={2}
                    max={80}
                    value={binaryGuard.stopLossCents}
                    onChange={(e) =>
                      onBinaryGuardChange({
                        ...binaryGuard,
                        stopLossCents: Math.max(2, Number(e.target.value) || 2),
                      })
                    }
                    className="w-10 bg-transparent text-right font-bold text-white outline-none"
                  />
                  <span className="text-slate-500">¢</span>
                </label>
              </div>
            )}
          </div>

          <PayoffBar
            maxLossUsd={payoff.maxLossUsd}
            maxProfitUsd={payoff.maxProfitUsd}
            note={payoff.note}
          />
        </>
      )}

      <OrderBookDepthBar depth={depth} />

      {shieldedMode && (
        <div className="flex items-center gap-2 rounded-xl border border-[#14F195]/35 bg-[#14F195]/10 px-3 py-2 text-[11px] text-[#14F195]">
          <Shield className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Sovereign Shield active</strong> · ephemeral execution routing
          </span>
        </div>
      )}

      {/* Balance sits next to the button that spends it — the single number
          people check before committing. */}
      {(() => {
        const over = amountUsd > balanceUsd;
        return (
          <div
            className={`mb-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 font-mono text-[11px] ${
              over
                ? 'border-rose-400/45 bg-rose-500/10 text-rose-200'
                : 'border-white/10 bg-black/30 text-slate-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" />
              {over ? 'Insufficient balance' : 'Available balance'}
            </span>
            <span className="flex items-baseline gap-1.5">
              <strong className="text-[13px] font-extrabold text-white">
                ${balanceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
              <span className="text-[9px] uppercase tracking-wide text-slate-500">paper</span>
            </span>
          </div>
        );
      })()}

      <button
        type="button"
        disabled={pmAmmTxLoading}
        onClick={orderMode === 'attention' ? onExecutePerp : onExecuteBinary}
        className={`clay-cta w-full rounded-xl py-3.5 text-sm font-bold disabled:opacity-50 ${
          orderMode === 'attention' && perpDirection === 'SHORT'
            ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white'
            : 'bg-gradient-to-r from-[#00F0FF] to-[#14F195] text-[#07070D]'
        }`}
      >
        {orderMode === 'attention' ? (
          <>
            {perpDirection === 'LONG' ? 'Long' : 'Short'} mindshare · ${amountUsd}
            {exitPlan.enabled ? ' · guard armed' : ''}
          </>
        ) : pmAmmTxLoading ? (
          'Signing Devnet swap…'
        ) : (
          <>
            Execute {binarySide} · ${amountUsd}
            {binaryEngine === 'pm_amm' ? ' on-chain' : ''}
          </>
        )}
      </button>

      <p className="flex items-center justify-center gap-1 text-center font-mono text-[9px] text-slate-500">
        <Sparkles className="h-2.5 w-2.5" />
        Pre-trade simulation only · Devnet / paper balances · no real funds
      </p>

      {orderFeedback && (
        <div className="rounded-xl border border-[#00F0FF]/30 bg-[#00F0FF]/10 px-3 py-2 font-mono text-[11px] text-cyan-200">
          {orderFeedback}
        </div>
      )}

      {!ogUnlocked && (
        <button
          type="button"
          onClick={onOpenOgModal}
          className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 py-1.5 font-mono text-[10px] font-bold text-amber-300"
        >
          <Zap className="h-3 w-3" /> Unlock shock testing & priority signals
        </button>
      )}
    </div>
  );
}
