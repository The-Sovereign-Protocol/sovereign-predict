'use client';

import { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Clock,
  GitCompare,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { TermTheme } from '@/config/terms';
import { ScoredCoBuyCluster } from '@/lib/screener/clusterDetector';
import {
  TrackedAlphaWallet,
  computeWalletOverlapMatrix,
  isLowSampleWallet,
} from '@/lib/screener/alphaWallets';
import { formatCompactUsd } from '@/lib/screener/scoring';
import { TermBadge } from './TermBadge';

export interface AlphaWebhookFeedItem {
  id: string;
  signature: string;
  type: string;
  source: string;
  feePayer: string;
  slot: number;
  description: string;
  solAmount?: number;
}

interface SmartMoneyPanelProps {
  theme: TermTheme;
  clusters: ScoredCoBuyCluster[];
  wallets: TrackedAlphaWallet[];
  onAddWallet: (w: TrackedAlphaWallet) => void;
  onRemoveWallet: (address: string) => void;
  onTradeSymbol: (symbol: string) => void;
  /** One-click protective hedge: short the narrative with a guard already armed. */
  onHedgeSymbol: (symbol: string) => void;
  webhookEvents: AlphaWebhookFeedItem[];
  onRefreshWebhooks: () => void;
  diagnosticMode?: boolean;
}

export function SmartMoneyPanel({
  theme,
  clusters,
  wallets,
  onAddWallet,
  onRemoveWallet,
  onTradeSymbol,
  onHedgeSymbol,
  webhookEvents,
  onRefreshWebhooks,
  diagnosticMode = false,
}: SmartMoneyPanelProps) {
  const [newAddress, setNewAddress] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectNote, setInspectNote] = useState<string | null>(null);

  const overlapPairs = computeWalletOverlapMatrix(wallets);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const addr = newAddress.trim();
    if (addr.length < 32) {
      setInspectNote('Enter a valid Solana wallet address (>= 32 chars).');
      return;
    }
    if (wallets.some((w) => w.address === addr)) return;

    setInspecting(true);
    setInspectNote(null);

    let sampledTxCount = 12;
    let source: 'DEFAULT' | 'HELIUS_LIVE' = 'DEFAULT';
    try {
      const res = await fetch(`/api/alpha/inspect?address=${encodeURIComponent(addr)}`);
      const data = (await res.json()) as { ok?: boolean; sampledTxCount?: number; solBalance?: number };
      if (data.ok && typeof data.sampledTxCount === 'number') {
        sampledTxCount = data.sampledTxCount;
        source = 'HELIUS_LIVE';
        setInspectNote(
          `Helius RPC pulled ${sampledTxCount} recent txs (${data.solBalance ?? 0} SOL balance).`
        );
      }
    } catch {
      // keep safe default
    }

    onAddWallet({
      address: addr,
      label: newLabel.trim() || `Wallet ${addr.slice(0, 4)}…${addr.slice(-4)}`,
      tier: 'ALPHA',
      entryMcUsd: 26000,
      realizedPnlSol: 0,
      tradeCount: sampledTxCount,
      medianHoldMinutes: 42,
      lagSeconds: 12,
      priceMoveInLagPct: 3.8,
      recentTokens: ['SOVAI'],
      recentAction: 'BUY',
      minutesAgo: 0,
      source,
    });
    setNewAddress('');
    setNewLabel('');
    setInspecting(false);
  };

  return (
    <div className="space-y-4">
      {/* Module 3: Co-Buy & Cabal Cluster Detector */}
      <div className="glass-card rounded-2xl p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-400" />
            <h3 className="font-mono text-xs font-bold text-white">
              Co-Buy &amp; <TermBadge termKey="cabal_cluster" theme={theme} showIcon={false} /> Detector (0–100)
            </h3>
          </div>
          <span className="clay-pill rounded-lg px-2 py-0.5 font-mono text-[10px] text-slate-300">
            CEX Hot Wallets Excluded
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {clusters.map((cl) => {
            const isCabal = cl.verdict === 'Cabal Cluster';
            const isOrganic = cl.verdict === 'Organic Co-Buy';
            return (
              <div
                key={cl.id}
                className={`flex h-full flex-col justify-between rounded-2xl border p-4 ${
                  isCabal
                    ? 'border-rose-500/40 bg-rose-500/[0.07]'
                    : isOrganic
                      ? 'border-[#14F195]/40 bg-[#14F195]/[0.06]'
                      : 'border-amber-500/40 bg-amber-500/[0.06]'
                }`}
              >
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-white">${cl.symbol}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          isCabal
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        <TermBadge
                          termKey={isCabal ? 'cabal_cluster' : 'organic_cobuy'}
                          theme={theme}
                          showIcon={false}
                        />
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold text-white tabular-nums">
                      Cabal Risk: {cl.cabalScore}/100
                    </span>
                  </div>

                  {/* Signal Telemetry Chips */}
                  <div className="mb-3 grid grid-cols-3 gap-1.5 font-mono text-[10px] text-slate-300 tabular-nums">
                    <div className="rounded-lg border border-white/5 bg-black/30 px-2 py-1.5">
                      <span className="block font-sans text-[9px] text-slate-400">Same Funder</span>
                      {cl.signals.nonCexSharedFunderPct}%
                    </div>
                    <div className="rounded-lg border border-white/5 bg-black/30 px-2 py-1.5">
                      <span className="block font-sans text-[9px] text-slate-400">Same Slot / Jito</span>
                      {cl.signals.sameSlotBundlePct}%
                    </div>
                    <div className="rounded-lg border border-white/5 bg-black/30 px-2 py-1.5">
                      <span className="block font-sans text-[9px] text-slate-400">Fresh &lt;24h</span>
                      {cl.signals.freshWalletPct}%
                    </div>
                  </div>

                  {/* Clean 2-line capped summary; full breakdown only in Developer Diagnostic Mode */}
                  <div className="text-[11px] text-slate-300">
                    <p className="line-clamp-2 font-mono text-[10px] leading-relaxed text-slate-400">
                      {cl.whyFired.slice(0, 2).join(' · ')}
                    </p>
                    {diagnosticMode && cl.whyFired.length > 2 && (
                      <div className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5 font-mono text-[10px] text-slate-400">
                        {cl.whyFired.slice(2).map((reason, idx) => (
                          <div key={idx}>• {reason}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Fixed bottom footer aligned across all cards */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {cl.walletCount} wallets · {cl.totalSolIn} SOL @ {formatCompactUsd(cl.avgEntryMcUsd)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      isCabal ? onHedgeSymbol(cl.symbol) : onTradeSymbol(cl.symbol)
                    }
                    className={`min-w-[124px] shrink-0 rounded-xl px-3.5 py-2 text-center font-mono text-[11px] font-bold transition active:scale-95 ${
                      isCabal
                        ? 'clay-pill border-rose-500/50 text-rose-200 hover:border-rose-400'
                        : 'clay-bet bg-gradient-to-r from-[#14F195] to-emerald-400 text-[#07070D]'
                    }`}
                  >
                    {isCabal ? `Hedge $${cl.symbol}` : `Bet $${cl.symbol}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Module 4: Tracked Alpha Wallets + Lag + Overlap Matrix */}
      <div className="glass-card rounded-2xl p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" />
            <h3 className="font-mono text-xs font-bold text-white">
              Tracked Alpha Wallets &amp; <TermBadge termKey="lag" theme={theme} showIcon={false} />
            </h3>
          </div>
          <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="Solana address…"
              className="w-40 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1 font-mono text-[11px] text-white outline-none focus:border-[#00F0FF]/55"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label"
              className="w-24 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1 font-mono text-[11px] text-white outline-none focus:border-[#00F0FF]/55"
            />
            <button
              type="submit"
              disabled={inspecting}
              className="clay-pill inline-flex items-center gap-1 rounded-xl border-[#00F0FF]/60 px-3 py-1 font-mono text-[11px] font-bold text-[#00F0FF] disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
              {inspecting ? 'Pulling…' : 'Add'}
            </button>
          </form>
        </div>

        {inspectNote && (
          <div className="mb-2.5 rounded border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-[10px] text-cyan-200">
            {inspectNote}
          </div>
        )}

        {/* Mobile wallet cards */}
        <div className="space-y-2 lg:hidden">
          {wallets.map((w) => {
            const lowSample = isLowSampleWallet(w);
            return (
              <div
                key={`m-${w.address}`}
                className="rounded-xl border border-white/10 bg-black/25 p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12px] font-bold text-white">{w.label}</span>
                      {lowSample && (
                        <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[8px] font-bold text-amber-300">
                          low sample
                        </span>
                      )}
                    </div>
                    <p className="truncate font-mono text-[9px] text-slate-500">{w.address}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveWallet(w.address)}
                    aria-label={`Remove ${w.label}`}
                    className="shrink-0 rounded border border-white/10 p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
                  <span className="rounded-lg bg-white/[0.04] px-2 py-1">
                    <span className="block text-[8px] uppercase text-slate-500">Entry MC</span>
                    {formatCompactUsd(w.entryMcUsd)}
                  </span>
                  <span className="rounded-lg bg-white/[0.04] px-2 py-1">
                    <span className="block text-[8px] uppercase text-slate-500">Realized</span>
                    <span className={w.realizedPnlSol >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {w.realizedPnlSol >= 0 ? '+' : ''}
                      {w.realizedPnlSol.toFixed(1)} SOL
                    </span>
                  </span>
                  <span className="rounded-lg bg-white/[0.04] px-2 py-1">
                    <span className="block text-[8px] uppercase text-slate-500">Copy lag</span>
                    {w.lagSeconds}s
                    <span className={w.priceMoveInLagPct > 8 ? 'text-rose-400' : 'text-emerald-400'}>
                      {' '}
                      (+{w.priceMoveInLagPct.toFixed(1)}%)
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="border-b border-[#1E293B] text-[10px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-2">Wallet</th>
                <th className="px-2 py-2">Entry MC</th>
                <th className="px-2 py-2">Realized PnL</th>
                <th className="px-2 py-2">Trades / Hold</th>
                <th className="px-2 py-2">
                  <TermBadge termKey="lag" theme={theme} />
                </th>
                <th className="py-2 pl-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/70">
              {wallets.map((w) => {
                const lowSample = isLowSampleWallet(w);
                return (
                  <tr key={w.address} className="hover:bg-white/[0.02]">
                    <td className="py-2 pr-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white">{w.label}</span>
                        {lowSample && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                            Low sample (&lt;20)
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {w.address.slice(0, 6)}…{w.address.slice(-4)}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-slate-200">{formatCompactUsd(w.entryMcUsd)}</td>
                    <td
                      className={`px-2 py-2 font-bold ${
                        w.realizedPnlSol >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      +{w.realizedPnlSol.toFixed(1)} SOL
                    </td>
                    <td className="px-2 py-2 text-slate-300">
                      {w.tradeCount} txs · {w.medianHoldMinutes}m
                    </td>
                    <td className="px-2 py-2">
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <Clock className="h-3 w-3 text-cyan-400" />
                        {w.lagSeconds}s
                      </span>
                      <span
                        className={`ml-1.5 text-[10px] ${
                          w.priceMoveInLagPct > 8 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        (+{w.priceMoveInLagPct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveWallet(w.address)}
                        className="text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Module 4.3: Co-Buy Overlap Matrix */}
        <div className="mt-3 rounded-lg border border-[#1E293B] bg-[#080B11] p-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
            <GitCompare className="h-3.5 w-3.5 text-cyan-400" />
            <span>Co-Buy Overlap Matrix</span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {overlapPairs.slice(0, 4).map((p) => (
              <div
                key={`${p.walletA}-${p.walletB}`}
                className={`flex items-center justify-between rounded border px-2 py-1.5 font-mono text-[10px] ${
                  p.likelySameOwner
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    : 'border-[#1E293B] bg-[#0F1520] text-slate-300'
                }`}
              >
                <span className="truncate pr-2">
                  {p.labelA} ↔ {p.labelB}
                </span>
                <span className="shrink-0 font-bold tabular-nums">
                  {p.overlapPct}%{' '}
                  {p.likelySameOwner && (
                    <span className="ml-1 rounded bg-amber-500/25 px-1 py-0.5 text-[9px] text-amber-300">
                      Likely same owner
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Helius Alpha Webhook Feed (/api/webhooks/alpha) */}
      <div className="glass-card rounded-2xl p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 font-mono text-xs font-bold text-white">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span>Helius Real-Time Webhook Stream</span>
            <code className="rounded bg-[#080B11] px-1.5 py-0.5 text-[10px] text-cyan-300">
              /api/webhooks/alpha
            </code>
          </div>
          <button
            type="button"
            onClick={onRefreshWebhooks}
            className="inline-flex items-center gap-1 rounded border border-[#1E293B] bg-[#080B11] px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
            Pull
          </button>
        </div>
        {webhookEvents.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-[#1E293B] bg-[#080B11] p-2.5 font-mono text-[10px] text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5 text-cyan-400" />
            <span>
              Listening for Helius Enhanced Tx events (SWAP / Transfer). Point Helius webhook URL to{' '}
              <code>/api/webhooks/alpha</code> to stream live wallet buys &amp; auto-cluster checks.
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {webhookEvents.slice(0, 5).map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded border border-[#1E293B] bg-[#080B11] px-2.5 py-1.5 font-mono text-[10px]"
              >
                <div className="truncate pr-2 text-slate-200">
                  <span className="mr-1.5 text-emerald-400">{ev.type}</span>
                  {ev.description}
                </div>
                <span className="shrink-0 text-slate-400 tabular-nums">
                  {ev.solAmount ? `${ev.solAmount} SOL` : `Slot ${ev.slot}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
