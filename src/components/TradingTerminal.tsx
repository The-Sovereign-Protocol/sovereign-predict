'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BookOpen,
  ExternalLink,
  Gavel,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_SCREENER_SPECS,
  STRATEGY_PRESETS,
  evaluateToken,
  formatCompactUsd,
} from '@/lib/screener/scoring';
import { EvaluatedToken, PumpToken, StrategyPresetId } from '@/lib/screener/types';
import type { LivePolymarketMarket } from '@/app/api/polymarket/route';
import { ArenaView, PmAmmArena, PmAmmLaunchDraft } from './PmAmmArena';
import {
  SIMULATION_BANNER,
  SIMULATION_LABEL,
  SimulationProvider,
  markPriceFor,
  useSimulation,
} from '@/lib/simulation';

export type LeftFeedTab = 'pump' | 'poly_arb' | 'pm_amm_arena';

interface TradingTerminalProps {
  initialTab?: LeftFeedTab;
  initialArenaView?: ArenaView;
}

type FeedStatus = 'loading' | 'live' | 'error';

interface FeedState<T> {
  status: FeedStatus;
  data: T[];
  error: string | null;
  fetchedAt: number | null;
  latencyMs: number | null;
  source: string;
}

function useLiveFeed<T>(
  url: string,
  select: (payload: Record<string, unknown>) => T[],
  intervalMs = 20_000
): FeedState<T> & { retry: () => void } {
  const [state, setState] = useState<FeedState<T>>({
    status: 'loading',
    data: [],
    error: null,
    fetchedAt: null,
    latencyMs: null,
    source: url,
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const started = performance.now();

    const load = async () => {
      try {
        const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
        const payload = (await res.json()) as Record<string, unknown>;
        if (!res.ok || payload.ok !== true) {
          throw new Error(
            typeof payload.error === 'string' ? payload.error : `Feed HTTP ${res.status}`
          );
        }
        const rows = select(payload);
        if (cancelled) return;
        setState({
          status: 'live',
          data: rows,
          error: null,
          fetchedAt: Number(payload.fetchedAt) || Date.now(),
          latencyMs:
            typeof payload.latencyMs === 'number'
              ? payload.latencyMs
              : Math.round(performance.now() - started),
          source: String(payload.source || url),
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: err instanceof Error ? err.message : 'Live feed unreachable',
        }));
      }
    };

    void load();
    const timer = setInterval(() => void load(), intervalMs);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, nonce, intervalMs]);

  return { ...state, retry: () => setNonce((n) => n + 1) };
}

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function ageLabel(now: number, fetchedAt: number | null): string {
  if (!fetchedAt) return 'never';
  const seconds = Math.max(0, Math.floor((now - fetchedAt) / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)}m ago`;
}

function LiveFeedBadge({
  status,
  source,
  fetchedAt,
  latencyMs,
  now,
  onRetry,
}: {
  status: FeedStatus;
  source: string;
  fetchedAt: number | null;
  latencyMs: number | null;
  now: number;
  onRetry: () => void;
}) {
  if (status === 'error') {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] text-rose-200 hover:bg-rose-500/20"
      >
        <TriangleAlert className="h-3 w-3" /> FEED DOWN · Retry
      </button>
    );
  }
  if (status === 'loading' && !fetchedAt) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[10px] text-slate-300">
        <RefreshCw className="h-3 w-3 animate-spin" /> Connecting to live source…
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[#14F195]/35 bg-[#14F195]/10 px-2.5 py-1 font-mono text-[10px] text-[#14F195]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#14F195]" /> LIVE · {source} · updated{' '}
      {ageLabel(now, fetchedAt)}
      {latencyMs !== null && ` · ${latencyMs}ms`}
    </span>
  );
}

function EmptyFeed({
  error,
  onRetry,
  source,
}: {
  error: string | null;
  onRetry: () => void;
  source: string;
}) {
  return (
    <div className="glass-card rounded-2xl border border-rose-400/25 p-8 text-center">
      <TriangleAlert className="mx-auto h-6 w-6 text-rose-300" />
      <p className="mt-2 font-mono text-sm text-rose-100">No live data from {source}</p>
      <p className="mx-auto mt-1 max-w-xl font-mono text-[11px] leading-relaxed text-slate-400">
        {error || 'The live source returned no usable rows.'}
      </p>
      <p className="mt-1 font-mono text-[10px] text-slate-500">
        No fallback values are displayed. The table stays empty rather than inventing numbers.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3 py-2 font-mono text-xs text-[#00F0FF]"
      >
        <RefreshCw className="h-3.5 w-3.5" /> Retry live feed
      </button>
    </div>
  );
}

function SimulationControls() {
  const { state, setEnabled, setStartingBalance, resetPaper } = useSimulation();
  const [balanceInput, setBalanceInput] = useState(String(state.startingBalanceUsdc));

  useEffect(() => setBalanceInput(String(state.startingBalanceUsdc)), [state.startingBalanceUsdc]);

  return (
    <div className="rounded-2xl border border-white/10 bg-black/25 p-3">
      <label className="flex cursor-pointer items-center gap-2 font-mono text-xs text-slate-200">
        <input
          type="checkbox"
          checked={state.enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-4 w-4 accent-[#B829EA]"
        />
        <span className="font-semibold">{SIMULATION_LABEL}</span>
      </label>
      <p className="mt-1 font-mono text-[10px] leading-relaxed text-slate-400">
        Market quotes stay live. Only paper fills and positions are simulated, stored in this
        browser&apos;s localStorage. Nothing enters the Reality Ledger.
      </p>
      {state.enabled && (
        <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-white/10 pt-2">
          <label className="font-mono text-[10px] text-slate-400">
            Paper starting USDC
            <input
              type="number"
              min="1"
              step="any"
              value={balanceInput}
              onChange={(e) => setBalanceInput(e.target.value)}
              onBlur={() => setStartingBalance(Number(balanceInput))}
              className="mt-1 block w-28 rounded-lg border border-white/15 bg-black/40 px-2 py-1 font-mono text-xs text-white"
            />
          </label>
          <button
            type="button"
            onClick={resetPaper}
            className="rounded-lg border border-white/15 px-2.5 py-1.5 font-mono text-[10px] text-slate-300 hover:text-white"
          >
            Reset paper
          </button>
          <span className="font-mono text-[10px] text-[#B829EA]">
            Paper cash: {state.cashUsdc.toFixed(2)} USDC · Paper positions:{' '}
            {state.positions.length}
          </span>
        </div>
      )}
    </div>
  );
}

function TerminalInner({ initialTab, initialArenaView }: TradingTerminalProps) {
  const [tab, setTab] = useState<LeftFeedTab>(initialTab ?? 'pump');
  const [presetId, setPresetId] = useState<Exclude<StrategyPresetId, 'custom'>>('anti-rug');
  const [launchDraft, setLaunchDraft] = useState<PmAmmLaunchDraft | null>(null);
  const [selectedPaper, setSelectedPaper] = useState<
    | { kind: 'TOKEN_USD'; id: string; symbol: string; question: string; price: number }
    | { kind: 'POLY_YES' | 'POLY_NO'; id: string; symbol: string; question: string; price: number }
    | null
  >(null);
  const [quantity, setQuantity] = useState('10');
  const [paperError, setPaperError] = useState<string | null>(null);
  const now = useNow();
  const sim = useSimulation();

  const pumpFeed = useLiveFeed<PumpToken>(
    '/api/pumpfun/live',
    useCallback((payload) => (Array.isArray(payload.tokens) ? (payload.tokens as PumpToken[]) : []), []),
    20_000
  );
  const polyFeed = useLiveFeed<LivePolymarketMarket>(
    '/api/polymarket',
    useCallback(
      (payload) => (Array.isArray(payload.markets) ? (payload.markets as LivePolymarketMarket[]) : []),
      []
    ),
    30_000
  );

  const evaluated: EvaluatedToken[] = useMemo(() => {
    const preset = STRATEGY_PRESETS[presetId];
    const specs = {
      ...DEFAULT_SCREENER_SPECS,
      preset: preset.id,
      curveSweetSpot: preset.curveSweetSpot,
      weights: preset.weights,
    };
    return pumpFeed.data
      .map((token) => evaluateToken(token, specs))
      .sort((a, b) => b.score - a.score);
  }, [pumpFeed.data, presetId]);

  const launchFromLive = (name: string, yesPrice: number, sourceLabel: string) => {
    setLaunchDraft({
      name: name.slice(0, 62),
      initialPriceBps: Math.round(Math.min(0.99, Math.max(0.01, yesPrice)) * 10_000),
      referenceYesPct: Number((yesPrice * 100).toFixed(1)),
      sourceLabel,
    });
    setTab('pm_amm_arena');
  };

  const submitPaper = () => {
    if (!selectedPaper) return;
    const result = sim.openPaperPosition({
      kind: selectedPaper.kind,
      marketId: selectedPaper.id,
      symbol: selectedPaper.symbol,
      question: selectedPaper.question,
      quantity: Number(quantity),
      price: selectedPaper.price,
    });
    setPaperError(result.ok ? null : result.error ?? 'Paper fill rejected');
    if (result.ok) setSelectedPaper(null);
  };

  const tokenQuote = (mint: string) => pumpFeed.data.find((t) => t.mint === mint)?.priceUsd ?? 0;
  const polyQuote = (id: string) => {
    const market = polyFeed.data.find((m) => m.id === id);
    return market ? { yesPrice: market.yesPrice, noPrice: market.noPrice } : {};
  };

  return (
    <div className="min-h-screen bg-[#07070D] text-slate-100">
      {sim.state.enabled && (
        <div className="border-b border-[#B829EA]/50 bg-[#B829EA]/20 px-4 py-2 text-center font-mono text-xs font-bold tracking-wide text-[#E9B8FF]">
          {SIMULATION_BANNER}
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07070D]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <img src="/images/logo-square.png" alt="" className="h-8 w-8 rounded-lg" />
              <span className="font-display text-sm font-bold tracking-wider">SOVEREIGN PREDICT</span>
            </Link>
            <span className="rounded-full border border-[#14F195]/35 bg-[#14F195]/10 px-2 py-0.5 font-mono text-[9px] text-[#14F195]">
              DEVNET
            </span>
          </div>
          <nav className="flex items-center gap-1.5">
            <Link
              href="/status"
              className="rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 hover:text-white"
            >
              Feed Status
            </Link>
            <Link
              href="/glossary"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-slate-300 hover:text-white"
            >
              <BookOpen className="h-3.5 w-3.5" /> Glossary
            </Link>
            <Link
              href="/proof"
              className="inline-flex items-center gap-1 rounded-lg border border-[#14F195]/30 bg-[#14F195]/10 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#14F195]"
            >
              <Gavel className="h-3.5 w-3.5" /> Reality Ledger
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-5 sm:px-6">
        <section className="grid gap-3 lg:grid-cols-[1fr_360px]">
          <div className="glass-card rounded-2xl p-5">
            <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F0FF]">
              <Zap className="h-3.5 w-3.5" /> Discovery → Execution · live data only
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-white">
              Screen live Solana flow, then launch an on-chain market.
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-400">
              Token rows come from DexScreener. Prediction rows come from Polymarket Gamma. On-chain
              markets, positions, and proofs come from Solana Devnet accounts. If a source fails,
              the screen goes empty with the error — never to invented prices.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                { id: 'pump', label: '🚀 Pump.fun Screener' },
                { id: 'poly_arb', label: '♾️ Polymarket Live' },
                { id: 'pm_amm_arena', label: '🔮 $PREDICT On-Chain' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as LeftFeedTab)}
                  className={`rounded-xl px-3.5 py-2 font-mono text-xs font-semibold transition ${
                    tab === item.id
                      ? 'border border-[#00F0FF]/55 bg-[#00F0FF]/15 text-[#00F0FF]'
                      : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <SimulationControls />
        </section>

        {sim.state.enabled && (
          <PaperPortfolio
            now={now}
            tokenQuote={tokenQuote}
            polyQuote={polyQuote}
            onClose={(id, price) => sim.closePaperPosition(id, price)}
          />
        )}

        {selectedPaper && (
          <div className="rounded-2xl border border-[#B829EA]/45 bg-[#B829EA]/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#E9B8FF]">
                  Paper fill from current live quote · not on-chain
                </p>
                <p className="mt-1 text-sm font-semibold text-white">{selectedPaper.question}</p>
                <p className="font-mono text-[11px] text-slate-300">
                  {selectedPaper.kind} · live quote ${selectedPaper.price.toFixed(6)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-28 rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={submitPaper}
                  className="rounded-lg bg-[#B829EA] px-3 py-1.5 font-mono text-xs font-bold text-white"
                >
                  Paper fill
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPaper(null)}
                  className="rounded-lg border border-white/15 px-3 py-1.5 font-mono text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
            {paperError && <p className="mt-2 font-mono text-[11px] text-rose-300">{paperError}</p>}
          </div>
        )}

        {tab === 'pump' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(STRATEGY_PRESETS) as Array<Exclude<StrategyPresetId, 'custom'>>).map(
                  (id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPresetId(id)}
                      className={`rounded-lg px-2.5 py-1.5 font-mono text-[10px] ${
                        presetId === id
                          ? 'border border-[#14F195]/45 bg-[#14F195]/10 text-[#14F195]'
                          : 'border border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {STRATEGY_PRESETS[id].name}
                    </button>
                  )
                )}
              </div>
              <LiveFeedBadge
                status={pumpFeed.status}
                source={pumpFeed.source}
                fetchedAt={pumpFeed.fetchedAt}
                latencyMs={pumpFeed.latencyMs}
                now={now}
                onRetry={pumpFeed.retry}
              />
            </div>
            <p className="font-mono text-[10px] leading-relaxed text-slate-500">
              {STRATEGY_PRESETS[presetId].tagline}. Score and curve % are DERIVED from live
              DexScreener fields. Curve % additionally needs the live SOL/USD quote; when absent it
              renders “—”. No holder, dev-wallet, or bundle claims are made without a live source.
            </p>

            {pumpFeed.status === 'error' || (pumpFeed.status === 'live' && evaluated.length === 0) ? (
              <EmptyFeed
                error={pumpFeed.error}
                onRetry={pumpFeed.retry}
                source="DexScreener"
              />
            ) : (
              <div className="glass-card overflow-x-auto rounded-2xl">
                <table className="w-full min-w-[1040px] text-left font-mono text-xs">
                  <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Token</th>
                      <th className="px-3 py-3">Live price</th>
                      <th className="px-3 py-3">Market cap</th>
                      <th className="px-3 py-3">Liquidity</th>
                      <th className="px-3 py-3">5m buys/sells</th>
                      <th className="px-3 py-3">5m volume</th>
                      <th className="px-3 py-3">Curve (derived)</th>
                      <th className="px-3 py-3">Score (derived)</th>
                      <th className="px-3 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pumpFeed.status === 'loading' && evaluated.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                          Loading live DexScreener pairs…
                        </td>
                      </tr>
                    ) : (
                      evaluated.map((row) => (
                        <tr key={row.token.mint} className="border-b border-white/5 hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <div className="font-bold text-white">{row.token.symbol}</div>
                            <div className="max-w-[160px] truncate text-[10px] text-slate-500">
                              {row.token.name}
                            </div>
                            <div className="text-[9px] text-[#14F195]">
                              LIVE · {row.token.dexId || 'solana'}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-200">
                            {row.token.priceUsd > 0 ? `$${row.token.priceUsd.toPrecision(4)}` : '—'}
                          </td>
                          <td className="px-3 py-3 text-slate-300">
                            {formatCompactUsd(row.token.marketCapUsd)}
                          </td>
                          <td className="px-3 py-3 text-slate-300">
                            {formatCompactUsd(row.token.liquidityUsd)}
                          </td>
                          <td className="px-3 py-3">
                            <span className="text-[#14F195]">{row.token.buys5m}B</span>
                            <span className="text-slate-600"> / </span>
                            <span className="text-rose-300">{row.token.sells5m}S</span>
                            <div className="text-[9px] text-slate-500">
                              {row.buySellCountRatio !== null
                                ? `${row.buySellCountRatio.toFixed(2)}x ratio`
                                : 'insufficient trades'}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-300">
                            {formatCompactUsd(row.token.volume5mUsd)}
                          </td>
                          <td className="px-3 py-3 text-slate-300">
                            {row.token.bondingCurvePct !== null
                              ? `${row.token.bondingCurvePct.toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`font-bold ${
                                row.score >= 72
                                  ? 'text-[#14F195]'
                                  : row.score >= 54
                                    ? 'text-[#00F0FF]'
                                    : 'text-slate-300'
                              }`}
                            >
                              {row.score}/100
                            </span>
                            <div className="text-[9px] text-slate-500">
                              {row.failedGateCount > 0
                                ? `${row.failedGateCount} gate fail`
                                : row.insufficientData
                                  ? 'insufficient data'
                                  : 'live gates pass'}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  launchFromLive(
                                    `${row.token.symbol} attention > ${(row.score / 10).toFixed(1)}?`,
                                    row.score / 100,
                                    'DexScreener live + derived score'
                                  )
                                }
                                className="rounded-lg border border-[#14F195]/40 bg-[#14F195]/10 px-2 py-1 text-[10px] text-[#14F195]"
                              >
                                Launch on-chain
                              </button>
                              {sim.state.enabled && row.token.priceUsd > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPaperError(null);
                                    setSelectedPaper({
                                      kind: 'TOKEN_USD',
                                      id: row.token.mint,
                                      symbol: row.token.symbol,
                                      question: `${row.token.symbol} paper token position`,
                                      price: row.token.priceUsd,
                                    });
                                  }}
                                  className="rounded-lg border border-[#B829EA]/45 bg-[#B829EA]/10 px-2 py-1 text-[10px] text-[#E9B8FF]"
                                >
                                  Paper buy
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === 'poly_arb' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Polymarket live markets</h2>
                <p className="font-mono text-[10px] text-slate-500">
                  Prices, volume, and liquidity are returned by Gamma. Launching uses the current
                  live YES price as an on-chain starting parameter; it is not an executable arb.
                </p>
              </div>
              <LiveFeedBadge
                status={polyFeed.status}
                source={polyFeed.source}
                fetchedAt={polyFeed.fetchedAt}
                latencyMs={polyFeed.latencyMs}
                now={now}
                onRetry={polyFeed.retry}
              />
            </div>
            {polyFeed.status === 'error' ||
            (polyFeed.status === 'live' && polyFeed.data.length === 0) ? (
              <EmptyFeed
                error={polyFeed.error}
                onRetry={polyFeed.retry}
                source="Polymarket Gamma"
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {polyFeed.status === 'loading' && polyFeed.data.length === 0 ? (
                  <div className="glass-card col-span-full rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
                    Loading Polymarket Gamma markets…
                  </div>
                ) : (
                  polyFeed.data.map((market) => (
                    <article key={market.id} className="glass-card rounded-2xl p-4">
                      <div className="flex items-center justify-between font-mono text-[9px] text-[#14F195]">
                        <span>LIVE · GAMMA</span>
                        <span>{market.category}</span>
                      </div>
                      <h3 className="mt-2 min-h-[44px] text-sm font-semibold leading-snug text-white">
                        {market.question}
                      </h3>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-xl border border-[#14F195]/25 bg-[#14F195]/10 p-2.5">
                          <span className="font-mono text-[9px] text-slate-400">YES</span>
                          <p className="font-mono text-lg font-bold text-[#14F195]">
                            {(market.yesPrice * 100).toFixed(1)}¢
                          </p>
                        </div>
                        <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-2.5">
                          <span className="font-mono text-[9px] text-slate-400">NO</span>
                          <p className="font-mono text-lg font-bold text-rose-300">
                            {(market.noPrice * 100).toFixed(1)}¢
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex justify-between font-mono text-[10px] text-slate-400">
                        <span>24h vol {formatCompactUsd(market.volume24hUsd)}</span>
                        <span>liq {formatCompactUsd(market.liquidityUsd)}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            launchFromLive(
                              market.question,
                              market.yesPrice,
                              'Polymarket Gamma live quote'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#14F195]/40 bg-[#14F195]/10 px-2.5 py-1.5 font-mono text-[10px] text-[#14F195]"
                        >
                          Launch on-chain <ArrowRight className="h-3 w-3" />
                        </button>
                        {sim.state.enabled && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPaperError(null);
                                setSelectedPaper({
                                  kind: 'POLY_YES',
                                  id: market.id,
                                  symbol: 'YES',
                                  question: market.question,
                                  price: market.yesPrice,
                                });
                              }}
                              className="rounded-lg border border-[#B829EA]/45 bg-[#B829EA]/10 px-2.5 py-1.5 font-mono text-[10px] text-[#E9B8FF]"
                            >
                              Paper YES
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPaperError(null);
                                setSelectedPaper({
                                  kind: 'POLY_NO',
                                  id: market.id,
                                  symbol: 'NO',
                                  question: market.question,
                                  price: market.noPrice,
                                });
                              }}
                              className="rounded-lg border border-[#B829EA]/45 bg-[#B829EA]/10 px-2.5 py-1.5 font-mono text-[10px] text-[#E9B8FF]"
                            >
                              Paper NO
                            </button>
                          </>
                        )}
                        {market.slug && (
                          <a
                            href={`https://polymarket.com/event/${market.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[10px] text-slate-400 hover:text-white"
                          >
                            Source <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </article>
                  ))
                )}
              </div>
            )}
          </section>
        )}

        {tab === 'pm_amm_arena' && (
          <section className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl border border-[#14F195]/25 bg-[#14F195]/10 px-3 py-2 font-mono text-[10px] text-[#14F195]">
              <ShieldCheck className="h-3.5 w-3.5" /> ON-CHAIN DEVNET · markets, reserves, LP
              positions, and receipts below come from Solana accounts. RPC failure shows an error,
              not a synthetic market.
            </div>
            <PmAmmArena
              launchDraft={launchDraft}
              onLaunchDraftConsumed={() => setLaunchDraft(null)}
              initialView={initialArenaView}
            />
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 font-mono text-[10px] text-slate-500">
          <span>Every market number is LIVE or DERIVED from a cited live response.</span>
          <span className="inline-flex items-center gap-1">
            <Activity className="h-3 w-3" /> Per-feed health at /status · no fake transaction hashes
          </span>
        </footer>
      </main>
    </div>
  );
}

function PaperPortfolio({
  now,
  tokenQuote,
  polyQuote,
  onClose,
}: {
  now: number;
  tokenQuote: (mint: string) => number;
  polyQuote: (id: string) => { yesPrice?: number; noPrice?: number };
  onClose: (id: string, markPrice: number) => void;
}) {
  const { state } = useSimulation();
  if (state.positions.length === 0) {
    return (
      <div className="rounded-2xl border border-[#B829EA]/25 bg-[#B829EA]/5 px-4 py-3 font-mono text-[11px] text-[#D9A7F2]">
        No paper positions. Enable a Paper buy/YES/NO action from a live row to open one. Paper
        starting balance: {state.startingBalanceUsdc.toFixed(2)} USDC.
      </div>
    );
  }

  return (
    <div className="glass-card overflow-x-auto rounded-2xl border border-[#B829EA]/30">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <span className="font-mono text-xs font-bold text-[#E9B8FF]">
          SIM · Paper positions (local only)
        </span>
        <span className="font-mono text-[10px] text-slate-400">
          Paper cash {state.cashUsdc.toFixed(2)} USDC · marked from current live quotes
        </span>
      </div>
      <table className="w-full min-w-[860px] text-left font-mono text-xs">
        <thead className="text-[10px] uppercase text-slate-500">
          <tr>
            <th className="px-4 py-2">Tag</th>
            <th className="px-3 py-2">Market</th>
            <th className="px-3 py-2">Qty</th>
            <th className="px-3 py-2">Entry</th>
            <th className="px-3 py-2">Live mark</th>
            <th className="px-3 py-2">Paper PnL</th>
            <th className="px-3 py-2">Age</th>
            <th className="px-3 py-2">Action</th>
          </tr>
        </thead>
        <tbody>
          {state.positions.map((position) => {
            const live = polyQuote(position.marketId);
            const mark =
              position.kind === 'TOKEN_USD'
                ? markPriceFor(position, { tokenPriceUsd: tokenQuote(position.marketId) })
                : markPriceFor(position, live);
            const pnl = mark !== null ? (mark - position.entryPrice) * position.quantity : null;
            return (
              <tr key={position.id} className="border-t border-white/5">
                <td className="px-4 py-2.5">
                  <span className="rounded bg-[#B829EA]/25 px-1.5 py-0.5 text-[9px] font-bold text-[#E9B8FF]">
                    SIM
                  </span>
                </td>
                <td className="max-w-[280px] truncate px-3 py-2.5 text-slate-200">
                  {position.symbol} · {position.question}
                </td>
                <td className="px-3 py-2.5 text-slate-300">{position.quantity}</td>
                <td className="px-3 py-2.5 text-slate-300">${position.entryPrice.toFixed(6)}</td>
                <td className="px-3 py-2.5 text-slate-200">
                  {mark !== null ? `$${mark.toFixed(6)}` : 'awaiting live quote'}
                </td>
                <td
                  className={`px-3 py-2.5 font-bold ${
                    pnl === null ? 'text-slate-500' : pnl >= 0 ? 'text-[#14F195]' : 'text-rose-300'
                  }`}
                >
                  {pnl !== null ? `${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)} USDC` : '—'}
                </td>
                <td className="px-3 py-2.5 text-slate-500">
                  {Math.max(0, Math.floor((now - position.openedAt) / 1000))}s
                </td>
                <td className="px-3 py-2.5">
                  <button
                    type="button"
                    disabled={mark === null}
                    onClick={() => mark !== null && onClose(position.id, mark)}
                    className="rounded-lg border border-[#B829EA]/45 px-2 py-1 text-[10px] text-[#E9B8FF] disabled:opacity-40"
                  >
                    Close at live mark
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TradingTerminal(props: TradingTerminalProps) {
  return (
    <SimulationProvider>
      <TerminalInner {...props} />
    </SimulationProvider>
  );
}

export default TradingTerminal;