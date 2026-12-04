'use client';

import { FundWalletCard } from './FundWalletCard';
import { DevnetWalletPanel } from './DevnetWalletPanel';
import { TruthPanel } from './TruthPanel';

import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Coins,
  ExternalLink,
  Layers,
  Share2,
  Shield,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AttentionMarket, BinaryMarket, lmsrPrices } from '@/lib/lmsr';
import { AttentionPosition, KeeperLogEntry, computePositionPnl } from '@/lib/exitEngine';
import { BinaryPosition, TradeRecordEntry } from '@/lib/portfolioTypes';
import type { PmAmmLedgerEntry } from '@/lib/pmAmmStore';
import { solscanTxUrl } from '@pm-amm/sdk';
import { shortSignature, solscanAccount, solscanTx } from '@/lib/explorer';

interface PortfolioDashboardProps {
  balanceUsd: number;
  shieldedMode: boolean;
  positions: AttentionPosition[];
  binaryPositions: BinaryPosition[];
  attentionMarkets: AttentionMarket[];
  binaryMarkets: BinaryMarket[];
  keeperLogs: KeeperLogEntry[];
  tradeRecord: TradeRecordEntry[];
  pmAmmLedger: PmAmmLedgerEntry[];
  autoGuardOnCabal: boolean;
  onToggleAutoGuard: (value: boolean) => void;
  onClosePosition: (id: string) => void;
  onCloseBinary: (id: string) => void;
  onGoToEngine: (engine: 'perps' | 'binary' | 'pmamm') => void;
  onOpenTicket: () => void;
}

function Kpi({
  label,
  value,
  sub,
  tone = 'neutral',
  Icon,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'neutral' | 'positive' | 'negative';
  Icon: typeof Wallet;
}) {
  const toneClass =
    tone === 'positive'
      ? 'text-[#14F195]'
      : tone === 'negative'
        ? 'text-rose-300'
        : 'text-white';
  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">{label}</span>
        <Icon className="h-3.5 w-3.5 text-slate-500" />
      </div>
      <p className={`mt-1 font-mono text-lg font-bold tabular-nums ${toneClass}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[10px] text-slate-400">{sub}</p>}
    </div>
  );
}

function SectionCard({
  title,
  subtitle,
  engine,
  onGo,
  actionLabel,
  children,
}: {
  title: string;
  subtitle: string;
  engine: 'perps' | 'binary' | 'pmamm';
  onGo: (engine: 'perps' | 'binary' | 'pmamm') => void;
  actionLabel: string;
  children: React.ReactNode;
}) {
  return (
    <div className="glass-card flex h-full flex-col rounded-2xl p-4">
      <div className="mb-3 flex items-start justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="min-w-0">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-white">{title}</h3>
          <p className="mt-0.5 text-[10px] text-slate-400">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => onGo(engine)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 font-mono text-[10px] font-bold text-slate-200 transition hover:border-[#00F0FF]/50 hover:text-[#00F0FF]"
        >
          {actionLabel}
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>
      <div className="flex-1 space-y-2">{children}</div>
    </div>
  );
}

const EmptyRow = ({ text }: { text: string }) => (
  <p className="rounded-lg border border-dashed border-white/10 bg-black/20 px-3 py-4 text-center font-mono text-[10px] leading-relaxed text-slate-400">
    {text}
  </p>
);

export function PortfolioDashboard({
  balanceUsd,
  shieldedMode,
  positions,
  binaryPositions,
  attentionMarkets,
  binaryMarkets,
  keeperLogs,
  tradeRecord,
  pmAmmLedger,
  autoGuardOnCabal,
  onToggleAutoGuard,
  onClosePosition,
  onCloseBinary,
  onGoToEngine,
  onOpenTicket,
}: PortfolioDashboardProps) {
  const [shareNote, setShareNote] = useState<string | null>(null);

  const openPerps = positions.filter((p) => p.status === 'OPEN');
  const openBinary = binaryPositions.filter((b) => b.status === 'OPEN');

  const perpsRows = openPerps.map((pos) => {
    const market = attentionMarkets.find((m) => m.ticker === pos.ticker);
    const live = market ? market.indexScore : pos.entryScore;
    return { pos, live, pnl: computePositionPnl(pos.entryScore, live, pos.direction, pos.remainingCollateralUsd, pos.leverage) };
  });

  const binaryRows = openBinary.map((bp) => {
    const market = binaryMarkets.find((m) => m.id === bp.marketId);
    const prices = market ? lmsrPrices(market.qYes, market.qNo, market.b) : { yes: bp.avgPrice, no: bp.avgPrice };
    const mark = bp.side === 'YES' ? prices.yes : prices.no;
    return { bp, mark, pnl: bp.shares * mark - bp.costUsd };
  });

  const perpsExposure = openPerps.reduce((s, p) => s + p.remainingCollateralUsd, 0);
  const binaryExposure = openBinary.reduce((s, b) => s + b.costUsd, 0);
  const unrealized =
    perpsRows.reduce((s, r) => s + r.pnl, 0) + binaryRows.reduce((s, r) => s + r.pnl, 0);
  const realized = tradeRecord.reduce((s, t) => s + (t.pnlUsd ?? 0), 0);
  const equity = balanceUsd + perpsExposure + binaryExposure + unrealized;
  const openCount = openPerps.length + openBinary.length;

  const copyPnlCard = async () => {
    const text = [
      'Sovereign Predict · portfolio receipt',
      `Equity $${equity.toFixed(2)} · open exposure $${(perpsExposure + binaryExposure).toFixed(0)}`,
      `Unrealized ${unrealized >= 0 ? '+' : '-'}$${Math.abs(unrealized).toFixed(2)} · realized ${realized >= 0 ? '+' : '-'}$${Math.abs(realized).toFixed(2)}`,
      `${openCount} open across Mindshare perps / LMSR binaries / pm-AMM`,
      `Guards: ${autoGuardOnCabal ? 'Cabal auto-arm ON' : 'Cabal auto-arm OFF'} · Shield ${shieldedMode ? 'ON' : 'OFF'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setShareNote('PnL receipt copied');
    } catch {
      setShareNote('Clipboard blocked — copy blocked by the browser');
    }
    window.setTimeout(() => setShareNote(null), 2200);
  };

  return (
    <div className="space-y-4">
      {shareNote && (
        <div className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-sm rounded-xl border border-[#14F195]/45 bg-[#0B1A16] px-3 py-2 text-center font-mono text-[11px] font-bold text-[#14F195] shadow-2xl lg:bottom-6">
          {shareNote}
        </div>
      )}

      {/* Header */}
      <div className="glass-card rounded-2xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/10">
                <Wallet className="h-4 w-4 text-[#00F0FF]" />
              </span>
              <div>
                <h1 className="font-display text-lg font-bold leading-tight text-white">
                  Portfolio command deck
                </h1>
                <p className="text-[11px] text-slate-400">
                  Every engine in one place — Mindshare perps, LMSR binaries and on-chain pm-AMM.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
              <input
                type="checkbox"
                checked={autoGuardOnCabal}
                onChange={(e) => onToggleAutoGuard(e.target.checked)}
                className="accent-emerald-400"
              />
              Auto-guard on Cabal
            </label>
            <span
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[10px] font-bold ${
                shieldedMode
                  ? 'border-[#14F195]/45 bg-[#14F195]/10 text-[#14F195]'
                  : 'border-white/10 bg-black/30 text-slate-400'
              }`}
            >
              <Shield className="h-3 w-3" /> Shield {shieldedMode ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              onClick={() => void copyPnlCard()}
              className="clay-pill inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-[10px] font-bold text-slate-200"
              title="Copy a shareable portfolio receipt"
            >
              <Share2 className="h-3 w-3" />
              PnL card
            </button>
            <button
              type="button"
              onClick={onOpenTicket}
              className="clay-cta rounded-xl bg-gradient-to-r from-[#00F0FF] to-[#14F195] px-3 py-1.5 font-mono text-[11px] font-bold text-[#07070D] lg:hidden"
            >
              Open ticket
            </button>
          </div>
        </div>

      </div>

      <TruthPanel lastTx={tradeRecord.find((r) => r.signature)?.signature ?? null} />
      <FundWalletCard />
      <DevnetWalletPanel />

      <div className="glass-card rounded-2xl p-4">
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Kpi
            label="Equity"
            value={`$${equity.toFixed(2)}`}
            sub={`$${balanceUsd.toFixed(0)} free cash`}
            Icon={Wallet}
          />
          <Kpi
            label="Open exposure"
            value={`$${(perpsExposure + binaryExposure).toFixed(0)}`}
            sub={`${openCount} live position${openCount === 1 ? '' : 's'}`}
            Icon={Layers}
          />
          <Kpi
            label="Unrealized PnL"
            value={`${unrealized >= 0 ? '+' : '−'}$${Math.abs(unrealized).toFixed(2)}`}
            sub="Marked against live scores & LMSR odds"
            tone={unrealized >= 0 ? 'positive' : 'negative'}
            Icon={unrealized >= 0 ? TrendingUp : TrendingDown}
          />
          <Kpi
            label="Realized PnL"
            value={`${realized >= 0 ? '+' : '−'}$${Math.abs(realized).toFixed(2)}`}
            sub={`${tradeRecord.length} executed trades`}
            tone={realized >= 0 ? 'positive' : 'negative'}
            Icon={Coins}
          />
        </div>
      </div>

      {/* Three engines */}
      <div className="grid gap-3 lg:grid-cols-3">
        <SectionCard
          title="Mindshare Perps"
          subtitle="Exit-plan protected 0–100 attention index"
          engine="perps"
          onGo={onGoToEngine}
          actionLabel="Trade"
        >
          {perpsRows.length === 0 ? (
            <EmptyRow text="No open perps. Load a signal from the radar to open your first protected position." />
          ) : (
            perpsRows.map(({ pos, live, pnl }) => (
              <div
                key={pos.id}
                className="rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono text-[11px] tabular-nums"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-bold text-white">
                    ${pos.ticker}
                    <span
                      className={`rounded px-1 py-0.5 text-[9px] ${
                        pos.direction === 'LONG'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {pos.leverage}x {pos.direction}
                    </span>
                  </span>
                  <span className={`font-bold ${pnl >= 0 ? 'text-[#14F195]' : 'text-rose-300'}`}>
                    {pnl >= 0 ? '+' : '−'}${Math.abs(pnl).toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span>
                    Entry {pos.entryScore.toFixed(1)} → {live.toFixed(1)} · ${pos.remainingCollateralUsd.toFixed(0)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onClosePosition(pos.id)}
                    className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-slate-200 hover:border-rose-400/60 hover:text-rose-300"
                  >
                    Close
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-1 text-[9px] text-slate-500">
                  <ShieldCheck className="h-2.5 w-2.5" />
                  {pos.exitPlan.enabled ? 'Exit guard armed' : 'No guard'} · liquidation{' '}
                  {pos.burnoutScore.toFixed(1)}
                </div>
              </div>
            ))
          )}
        </SectionCard>

        <SectionCard
          title="Binary outcomes"
          subtitle="LMSR instant + auto take-profit / stop-loss"
          engine="binary"
          onGo={onGoToEngine}
          actionLabel="Trade"
        >
          {binaryRows.length === 0 ? (
            <EmptyRow text="No open binary positions. Pick a YES / NO market and enable auto-protect on the ticket." />
          ) : (
            binaryRows.map(({ bp, mark, pnl }) => (
              <div
                key={bp.id}
                className="rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono text-[11px] tabular-nums"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span
                      className={`mr-1 rounded px-1 py-0.5 text-[9px] font-bold ${
                        bp.side === 'YES'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {bp.side}
                    </span>
                    <span className="sp-break line-clamp-2 text-[10px] text-slate-200">
                      {bp.question}
                    </span>
                  </span>
                  <span className={`shrink-0 font-bold ${pnl >= 0 ? 'text-[#14F195]' : 'text-rose-300'}`}>
                    {pnl >= 0 ? '+' : '−'}${Math.abs(pnl).toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span>
                    {bp.shares.toFixed(1)} sh · {(bp.avgPrice * 100).toFixed(1)}¢ → {(mark * 100).toFixed(1)}¢
                  </span>
                  <button
                    type="button"
                    onClick={() => onCloseBinary(bp.id)}
                    className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-slate-200 hover:border-rose-400/60 hover:text-rose-300"
                  >
                    Close
                  </button>
                </div>
              </div>
            ))
          )}
        </SectionCard>

        <SectionCard
          title="On-chain trades (pm-AMM)"
          subtitle="Every verified devnet fill, newest first — tap Proof to open Solscan"
          engine="pmamm"
          onGo={onGoToEngine}
          actionLabel="Arena"
        >
          {pmAmmLedger.length === 0 ? (
            <EmptyRow text="No on-chain fills yet. Swaps in the pm-AMM arena land here with their signature." />
          ) : (
            pmAmmLedger.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono text-[10px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-white">{entry.label}</span>
                    <span className="block truncate text-[9px] text-slate-400">
                      {entry.ts} · {entry.kind.toUpperCase()}
                      {typeof entry.marketId === 'number' ? ` · ID #${entry.marketId}` : ''}
                      {entry.simulated ? ' · simulated' : ''}
                    </span>
                    {entry.marketPda ? (
                      <a
                        href={solscanAccount(entry.marketPda, 'devnet')}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-[9px] text-slate-500 hover:text-[#14F195]"
                      >
                        PDA {entry.marketPda} ↗
                      </a>
                    ) : null}
                  </span>
                  {entry.sig && !entry.simulated ? (
                    <a
                      href={solscanTxUrl(entry.sig, 'devnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-[#14F195]/40 px-1.5 py-0.5 text-[9px] font-bold text-[#14F195]"
                    >
                      Proof <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ) : (
                    <span className="shrink-0 rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-slate-400">
                      Paper
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </SectionCard>
      </div>

      {/* Keeper + record */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="glass-card rounded-2xl p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-white">
              <Activity className="h-3.5 w-3.5 text-cyan-300" />
              Oracle keeper log
            </h3>
            <span className="font-mono text-[10px] text-slate-400">{keeperLogs.length} triggers</span>
          </div>
          {keeperLogs.length === 0 ? (
            <EmptyRow text="Guards fire automatically here: harvest, stop-loss, trailing peak, liquidation and Cabal auto-arm." />
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {keeperLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 font-mono text-[10px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      [{log.timestamp}] ${log.ticker} · {log.action}
                    </span>
                    <span className={log.pnlUsd >= 0 ? 'text-[#14F195]' : 'text-rose-300'}>
                      {log.pnlUsd >= 0 ? '+' : '−'}${Math.abs(log.pnlUsd).toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-0.5 leading-snug text-slate-400">{log.whyFired.join(' · ')}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-white">
              <Coins className="h-3.5 w-3.5 text-[#B829EA]" />
              Trade record
            </h3>
            <span className="font-mono text-[10px] text-slate-400">{tradeRecord.length} entries</span>
          </div>
          {tradeRecord.length === 0 ? (
            <EmptyRow text="Opened and closed trades appear here with engine, fill and realized PnL." />
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {tradeRecord.slice(0, 20).map((tr) => (
                <div
                  key={tr.id}
                  className="rounded-lg border border-white/5 bg-black/25 px-2.5 py-1.5 font-mono text-[10px] tabular-nums"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-300">
                      <span className="text-slate-500">[{tr.timestamp}]</span>{' '}
                      <strong className="text-[#00F0FF]">{tr.action}</strong> {tr.asset}
                    </span>
                    <span className="shrink-0 font-bold text-white">
                      ${tr.amountUsd.toFixed(0)}
                      {tr.pnlUsd !== undefined && (
                        <span className={`ml-1 ${tr.pnlUsd >= 0 ? 'text-[#14F195]' : 'text-rose-300'}`}>
                          ({tr.pnlUsd >= 0 ? '+' : '−'}${Math.abs(tr.pnlUsd).toFixed(2)})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9px]">
                    <span className="rounded bg-white/5 px-1 py-0.5 text-slate-400">{tr.engine}</span>
                    {tr.signature ? (
                      <a
                        href={solscanTx(tr.signature, tr.cluster ?? 'devnet')}
                        target="_blank"
                        rel="noreferrer"
                        title={`Solscan proof · ${tr.signature}`}
                        className="inline-flex items-center gap-1 rounded bg-[#14F195]/10 px-1 py-0.5 font-bold text-[#14F195] underline decoration-dotted"
                      >
                        <ExternalLink className="h-2.5 w-2.5" />
                        {shortSignature(tr.signature)}
                      </a>
                    ) : (
                      <span className="rounded bg-amber-400/10 px-1 py-0.5 text-amber-300/90">
                        paper · not on-chain
                      </span>
                    )}
                    <span className="truncate text-slate-500">{tr.fillLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
