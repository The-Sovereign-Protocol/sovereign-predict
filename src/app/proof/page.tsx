'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Connection } from '@solana/web3.js';
import { PmAmmClient, solscanAccountUrl } from '@pm-amm/sdk';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gavel,
  RefreshCw,
  ShieldCheck,
  Timer,
  Zap,
} from 'lucide-react';
import {
  PM_AMM_DEVNET_MUSDC_MINT,
  PM_AMM_MARKET_DATA_SIZE,
  PM_AMM_PROGRAM_ID,
  DecodedMarketState,
  decodeMarketAccount,
} from '@/lib/pmAmmHelpers';
import type { ResolutionEvidencePacket } from '@/app/api/pm-amm/resolve-proof/route';

export default function RealityLedgerPage() {
  const [markets, setMarkets] = useState<DecodedMarketState[]>([]);
  const [proofs, setProofs] = useState<ResolutionEvidencePacket[]>([]);
  const [slot, setSlot] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [lastSync, setLastSync] = useState<string>('—');
  const [chainError, setChainError] = useState<string | null>(null);
  const [hasChainSnapshot, setHasChainSnapshot] = useState(false);
  const [highlightMarket, setHighlightMarket] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    setHighlightMarket(params.get('market'));
  }, []);

  const conn = useMemo(
    () =>
      new Connection(
        typeof window !== 'undefined'
          ? `${window.location.origin}/api/rpc?cluster=devnet`
          : 'https://api.devnet.solana.com',
        'confirmed'
      ),
    []
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    const proofRes = await fetch('/api/pm-amm/resolve-proof', { cache: 'no-store' })
      .then((r) => r.json())
      .catch(() => ({ proofs: [] }));
    setProofs(Array.isArray(proofRes.proofs) ? proofRes.proofs : []);

    try {
      const client = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const nowSecs = Math.floor(Date.now() / 1000);
      const [rawMarkets, currentSlot] = await Promise.all([
        client.fetchAllMarkets(PM_AMM_MARKET_DATA_SIZE),
        conn.getSlot('confirmed'),
      ]);
      const decoded = rawMarkets
        .map((m) => decodeMarketAccount(m.publicKey, m.account, nowSecs))
        .sort((a, b) => a.remainingSecs - b.remainingSecs);
      setMarkets(decoded);
      setSlot(currentSlot);
      setChainError(null);
      setHasChainSnapshot(true);
      setLastSync(new Date().toLocaleTimeString());
    } catch (err) {
      setMarkets([]);
      setSlot(0);
      setHasChainSnapshot(false);
      setLastSync('—');
      setChainError(
        err instanceof Error ? err.message : 'Solana Devnet RPC is unreachable from this environment'
      );
    } finally {
      setLoading(false);
    }
  }, [conn]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(id);
  }, [refresh]);

  const totalTvl = markets.reduce((s, m) => s + m.poolValueUsdc, 0);
  const activeCount = markets.filter((m) => !m.resolved && !m.isExpired).length;
  const departures = markets.filter((m) => !m.resolved).slice(0, 10);

  return (
    <div className="min-h-screen bg-[#07070D] text-slate-100">
      <div className="mx-auto max-w-[1200px] space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-xs text-slate-300 hover:border-[#00F0FF]/45 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Terminal
            </Link>
            <div>
              <h1 className="font-display text-xl font-bold text-white sm:text-2xl">
                Reality Ledger &amp; Expiry Departures
              </h1>
              <p className="font-mono text-[11px] text-slate-400">
                Verifiable Devnet state · SHA-256 evidence packets · no fake mainnet claims
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="clay-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-mono text-xs text-[#00F0FF] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync Ledger · {lastSync}
          </button>
        </div>

        {chainError && (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 font-mono text-xs text-rose-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Devnet market state unavailable: {chainError}. No zero balances or synthetic
                markets are substituted.
              </span>
              <button
                type="button"
                onClick={() => void refresh()}
                className="rounded-lg border border-rose-300/40 px-2.5 py-1 text-[10px]"
              >
                Retry chain sync
              </button>
            </div>
          </div>
        )}

        {/* 2-minute judge guide */}
        <div className="glass-card rounded-2xl border border-[#14F195]/25 p-5">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#14F195]" />
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#14F195]">
              2-Minute Judge Guide
            </h2>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '1',
                title: 'Open the terminal',
                body: 'Claim the 1-tap Devnet burner (or connect Phantom). Faucet mUSDC + SOL for gas.',
              },
              {
                step: '2',
                title: 'Launch an attention market',
                body: 'From the live Pump.fun screener or Polymarket tab, tap “Launch on-chain”. The live quote or derived score sets the initial YES parameter.',
              },
              {
                step: '3',
                title: 'Verify the edge',
                body: 'Inspect the Haircut meter ($10/$50/$250 round-trip), Fair-Odds Guard, Mandate Guard, and 0%-fee regime flip before signing.',
              },
              {
                step: '4',
                title: 'Harvest + prove',
                body: 'Use the 1-signature dC_t harvester, then generate a SHA-256 resolution packet anchored to a live Devnet slot.',
              },
            ].map((s) => (
              <div key={s.step} className="rounded-xl border border-white/10 bg-black/30 p-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#14F195]/20 font-mono text-xs font-bold text-[#14F195]">
                  {s.step}
                </span>
                <p className="mt-1.5 text-sm font-bold text-white">{s.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{s.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/"
              className="rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-4 py-2 font-display text-xs font-bold text-[#070512]"
            >
              Launch Terminal
            </Link>
            <a
              href={solscanAccountUrl(PM_AMM_PROGRAM_ID.toBase58(), 'devnet')}
              target="_blank"
              rel="noreferrer"
              className="clay-pill inline-flex items-center gap-1 rounded-xl px-3 py-2 font-mono text-[11px] text-slate-200"
            >
              Program on Solscan <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Live telemetry strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Program (Devnet)
            </span>
            <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#00F0FF]">
              {PM_AMM_PROGRAM_ID.toBase58().slice(0, 8)}…{PM_AMM_PROGRAM_ID.toBase58().slice(-4)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              mUSDC Mint (Devnet)
            </span>
            <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#14F195]">
              {PM_AMM_DEVNET_MUSDC_MINT.toBase58().slice(0, 8)}…
              {PM_AMM_DEVNET_MUSDC_MINT.toBase58().slice(-4)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Live Markets / TVL
            </span>
            <p className="mt-0.5 font-mono text-sm font-bold text-white">
              {!hasChainSnapshot ? '—' : `${activeCount} / ${markets.length} · $${totalTvl.toFixed(2)}`}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Solana Slot
            </span>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#B829EA]">
              {!hasChainSnapshot || !slot ? '—' : slot.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Honest boundary table */}
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#00F0FF]" />
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-white">
              Honest Devnet ↔ Mainnet Boundary
            </h2>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-white/10 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Capability</th>
                  <th className="px-3 py-2">Devnet (live now)</th>
                  <th className="py-2 pl-3">Mainnet (not claimed)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-300">
                {[
                  ['pm-AMM binary pools', 'Real program GV1FM…N16y, real txs', 'Same program binary, not deployed by us'],
                  ['mUSDC faucet', 'Devnet test token, 1 claim/wallet/hr', 'No mainnet USDC custody'],
                  ['Attention/Polymarket signal', 'Deterministic 5-Pillar score + Gamma reference', 'Signal is evidence, not an oracle guarantee'],
                  ['Resolution', 'Authority/resolver signs after SHA-256 evidence packet', 'No automated fake resolution'],
                  ['Mandate Guard', 'Client-side preflight + explainable REFUSE codes', 'Not a custody or delegation contract'],
                  ['Conviction Duels', 'BetVault v2 on Devnet + shareable Blinks', 'Blink unfurls only on public deployment'],
                ].map(([cap, dev, main]) => (
                  <tr key={cap}>
                    <td className="py-2 pr-3 font-bold text-white">{cap}</td>
                    <td className="px-3 py-2 text-[#14F195]">{dev}</td>
                    <td className="py-2 pl-3 text-slate-400">{main}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Data provenance: production market data is live-only */}
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#14F195]" />
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-white">
              Data Provenance Audit · Live, Derived, and Opt-In Paper
            </h2>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-white/10 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Module</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2">Failure behavior / boundary</th>
                  <th className="py-2 pl-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-300">
                {[
                  [
                    'Pump.fun screener',
                    'DexScreener pairs, 5m txns, volume, liquidity + live SOL/USD',
                    'Empty state with error and retry; scores/curve % labeled derived',
                    'LIVE / DERIVED',
                  ],
                  [
                    'Polymarket markets',
                    'Gamma active market YES/NO, volume, liquidity',
                    'Empty state with error and retry; no “Sovereign price” or arb claim',
                    'LIVE',
                  ],
                  [
                    'Paper trading',
                    'Current live quote selected by the user',
                    'Opt-in only, localStorage only, every position tagged SIM',
                    'SIM (ISOLATED)',
                  ],
                  [
                    '$PREDICT pm-AMM / Duels / Groups',
                    'Solana Devnet program GV1FM…N16y accounts and transactions',
                    'RPC error leaves market/actions empty; no sandbox market',
                    'LIVE ON DEVNET',
                  ],
                  [
                    'Resolution proofs',
                    'Live market PDA + slot read before SHA-256 digest',
                    'Recent-proof list is in-memory; digest is not posted on-chain',
                    'LIVE + EPHEMERAL',
                  ],
                  [
                    'Mandate Guard',
                    'Deterministic client-side preflight',
                    'Not an on-chain delegation/custody contract',
                    'DERIVED',
                  ],
                ].map(([mod, real, fallback, status]) => (
                  <tr key={mod}>
                    <td className="py-2 pr-3 font-bold text-white">{mod}</td>
                    <td className="px-3 py-2 text-[#14F195]">{real}</td>
                    <td className="px-3 py-2 text-slate-400">{fallback}</td>
                    <td className="py-2 pl-3">
                      <span className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-slate-200">
                        {status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Departures board */}
          <div className="lg:col-span-7">
            <div className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-amber-300">
                  <Timer className="h-4 w-4" /> L_eff EXPIRY DEPARTURES BOARD
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  L_eff = L_0·√(T−t) · refreshes 20s
                </span>
              </div>
              <div className="mt-3 space-y-1.5">
                {departures.length === 0 && (
                  <p className="font-mono text-[11px] text-slate-400">
                    No open markets. Launch one from the terminal.
                  </p>
                )}
                {departures.map((m) => {
                  const totalSpan = Math.max(1, m.endTs - m.startTs);
                  const lStart = m.lZero * Math.sqrt(totalSpan);
                  const decayPct =
                    lStart > 0
                      ? Math.min(100, Math.max(0, ((lStart - m.lEff) / lStart) * 100))
                      : 0;
                  const urgent = m.remainingSecs <= 3600;
                  const isHighlight = highlightMarket === m.publicKey;
                  return (
                    <div
                      key={m.publicKey}
                      className={`rounded-xl border px-3 py-2.5 ${
                        isHighlight
                          ? 'border-[#14F195]/70 bg-[#14F195]/[0.08]'
                          : 'border-white/10 bg-black/30'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">
                          {m.name}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            urgent ? 'text-rose-300' : 'text-slate-300'
                          }`}
                        >
                          T−{Math.floor(m.remainingSecs / 60)}m · L_eff {m.lEff.toFixed(1)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className={`h-full ${urgent ? 'bg-rose-400' : 'bg-[#00F0FF]'}`}
                            style={{ width: `${decayPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-[#00F0FF]">
                          {decayPct.toFixed(1)}% released
                        </span>
                        <a
                          href={solscanAccountUrl(m.publicKey, 'devnet')}
                          target="_blank"
                          rel="noreferrer"
                          className="text-slate-400 hover:text-white"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SHA-256 proof feed */}
          <div className="lg:col-span-5" id="proofs">
            <div className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#00F0FF]">
                  <Gavel className="h-4 w-4" /> SHA-256 RESOLUTION PROOFS
                </span>
                <span className="font-mono text-[10px] text-slate-400">{proofs.length} recent</span>
              </div>
              <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
                {proofs.length === 0 && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-4 text-center font-mono text-[11px] text-slate-400">
                    No evidence packets yet. In the terminal, open{' '}
                    <strong className="text-slate-200">$PREDICT pm-AMM → Evidence Resolver</strong>{' '}
                    and generate one against a live Devnet market.
                  </div>
                )}
                {proofs.map((p) => (
                  <div
                    key={p.proofId}
                    className={`rounded-xl border p-3 ${
                      highlightMarket === p.marketPda
                        ? 'border-[#14F195]/60 bg-[#14F195]/[0.06]'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <strong className="text-[#14F195]">{p.proofId}</strong>
                      <span className="text-slate-400">
                        slot {p.solanaSlot} · {new Date(p.generatedAtIso).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-white">{p.marketQuestion}</p>
                    <p className="mt-1 break-all font-mono text-[9px] text-[#00F0FF]">
                      sha256:{p.sha256EvidenceDigest}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-300">
                      <span>
                        {p.observedMetricValue} →{' '}
                        <strong
                          className={p.recommendedOutcome === 'yes' ? 'text-[#14F195]' : 'text-rose-300'}
                        >
                          {p.recommendedOutcome.toUpperCase()}
                        </strong>
                      </span>
                      <a
                        href={solscanAccountUrl(p.marketPda, 'devnet')}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                      >
                        PDA <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-1 font-mono text-[9px] text-slate-500">{p.confidenceNote}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 font-mono text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 text-[#14F195]" />
            Sovereign Protocol · Discovery → Execution → Verifiable Settlement
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> All on-chain reads are live Solana Devnet RPC
          </span>
        </div>
      </div>
    </div>
  );
}