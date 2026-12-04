/**
 * Unified Opportunity Scanner (Step 3)
 *
 * One ranking function across the three Sovereign engines:
 *   1. Attention Alpha  — 5/5 safety Gates + organic co-buy + lagging Mindshare
 *   2. Prediction Arb   — Polymarket vs Sovereign spread **net of fees & slippage**
 *   3. pm-AMM LP        — estimated fee yield minus expected daily LVR
 */

import { AttentionMarket, BinaryMarket } from './lmsr';
import { EvaluatedToken } from './screener/types';

export interface PolyArbLike {
  id: string;
  question: string;
  polyYesPct: number;
  spYesPct: number;
  spreadPct: number;
  volume24hUsd: number;
  linkedBinaryId: string;
  linkedAttentionTicker: string;
}

export interface PoolLike {
  publicKey: string;
  name: string;
  yesPrice: number;
  remainingSecs: number;
  poolValueUsdc: number;
  expectedDailyLvrUsdc: number;
  isExpired: boolean;
  resolved: boolean;
}

export type OpportunityKind = 'attention' | 'arb' | 'lp';

export interface RadarOpportunity {
  id: string;
  kind: OpportunityKind;
  eyebrow: string;
  title: string;
  subtitle: string;
  /** 0-100 expected edge strength */
  conviction: number;
  /** 0-100 capital-safety score */
  safety: number;
  evLabel: string;
  actionLabel: string;
  accent: 'emerald' | 'cyan' | 'magenta';
  target:
    | { type: 'token'; mint: string }
    | { type: 'arb'; rowId: string; linkedBinaryId: string }
    | { type: 'lp'; poolPda: string };
}

const SWAP_FEE = 0.02; // 2% USDC leg on pm-AMM / binary venues
const SLIPPAGE = 0.005; // 50 bps conservative

/**
 * Net expected value of a $100 cross-venue YES round trip after 2% entry fee,
 * 2% exit fee and 50 bps slippage. Raw spread alone overstates the edge.
 */
export function netArbEvPer100(polyYesPct: number, spYesPct: number): {
  netEvUsd: number;
  grossUsd: number;
  feesUsd: number;
  cheapVenue: 'Polymarket' | 'Sovereign';
  cheapPricePct: number;
} {
  const cheapPrice = Math.min(polyYesPct, spYesPct) / 100;
  const richPrice = Math.max(polyYesPct, spYesPct) / 100;
  if (!Number.isFinite(cheapPrice) || cheapPrice <= 0.01 || richPrice <= cheapPrice) {
    return {
      netEvUsd: 0,
      grossUsd: 0,
      feesUsd: 0,
      cheapVenue: polyYesPct <= spYesPct ? 'Polymarket' : 'Sovereign',
      cheapPricePct: Math.min(polyYesPct, spYesPct),
    };
  }
  const shares = 100 / cheapPrice;
  const exitValue = shares * richPrice;
  const grossUsd = exitValue - 100;
  const feesUsd = 100 * SWAP_FEE + exitValue * SWAP_FEE + exitValue * SLIPPAGE;
  return {
    netEvUsd: Number((grossUsd - feesUsd).toFixed(2)),
    grossUsd: Number(grossUsd.toFixed(2)),
    feesUsd: Number(feesUsd.toFixed(2)),
    cheapVenue: polyYesPct <= spYesPct ? 'Polymarket' : 'Sovereign',
    cheapPricePct: Math.min(polyYesPct, spYesPct),
  };
}

export interface PoolEconomics {
  feeYieldDailyUsd: number;
  lvrDailyUsd: number;
  netDailyUsd: number;
  netEvPer100Usd: number;
  apyPct: number;
  isPositiveEv: boolean;
}

/**
 * Conservative LP economics. Daily fee yield assumes 25% pool turnover at the
 * 2% swap fee; LVR is the pool's own expected-loss-vs-rebalance figure.
 */
export function estimatePoolEconomics(pool: PoolLike): PoolEconomics {
  const tvl = Math.max(0, pool.poolValueUsdc);
  const feeYieldDailyUsd = tvl * 0.25 * SWAP_FEE;
  const lvrDailyUsd = Math.max(0, pool.expectedDailyLvrUsdc);
  const netDailyUsd = feeYieldDailyUsd - lvrDailyUsd;
  const netEvPer100Usd = tvl > 0 ? (netDailyUsd / tvl) * 100 : 0;
  const apyPct = tvl > 0 ? (netDailyUsd * 365 * 100) / tvl : 0;
  return {
    feeYieldDailyUsd: Number(feeYieldDailyUsd.toFixed(2)),
    lvrDailyUsd: Number(lvrDailyUsd.toFixed(2)),
    netDailyUsd: Number(netDailyUsd.toFixed(2)),
    netEvPer100Usd: Number(netEvPer100Usd.toFixed(2)),
    apyPct: Number(apyPct.toFixed(1)),
    isPositiveEv: netDailyUsd > 0.01,
  };
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export function buildAttentionOpportunities(
  tokens: EvaluatedToken[],
  cabalBySymbol: Record<string, number> = {}
): RadarOpportunity[] {
  return tokens
    .filter((ev) => ev.failedGateCount === 0 && ev.score >= 60)
    .sort((a, b) => {
      if (a.alphaConfluence !== b.alphaConfluence) return a.alphaConfluence ? -1 : 1;
      return b.score - a.score;
    })
    .slice(0, 2)
    .map((ev) => {
      const cabal = cabalBySymbol[ev.token.symbol] ?? 0;
      return {
        id: `att-${ev.token.mint}`,
        kind: 'attention' as const,
        eyebrow: ev.alphaConfluence ? 'ATTENTION ALPHA · CONFLUENCE' : 'ATTENTION ALPHA',
        title: `$${ev.token.symbol} · ${ev.token.name}`,
        subtitle:
          ev.whyFired[0] ??
          `Passes all 5 Gates with a ${ev.score}/100 Mindshare read and ${ev.token.uniqueBuyers5m} unique buyers.`,
        conviction: clamp(ev.score),
        safety: clamp(100 - cabal),
        evLabel: `${ev.score}/100 signal · ${ev.token.bondingCurvePct.toFixed(0)}% curve`,
        actionLabel: 'Load signal',
        accent: 'emerald' as const,
        target: { type: 'token' as const, mint: ev.token.mint },
      };
    });
}

export function buildArbOpportunities(rows: PolyArbLike[]): RadarOpportunity[] {
  return rows
    .map((row) => ({ row, ev: netArbEvPer100(row.polyYesPct, row.spYesPct) }))
    .filter(({ ev }) => ev.netEvUsd > 0.25)
    .sort((a, b) => b.ev.netEvUsd - a.ev.netEvUsd)
    .slice(0, 2)
    .map(({ row, ev }) => ({
      id: `arb-${row.id}`,
      kind: 'arb' as const,
      eyebrow: 'PREDICTION ARB · NET OF FEES',
      title: row.question,
      subtitle: `Buy ${ev.cheapVenue} at ${ev.cheapPricePct.toFixed(1)}¢, exit at ${Math.max(
        row.polyYesPct,
        row.spYesPct
      ).toFixed(1)}¢. ${ev.feesUsd.toFixed(2)} in fees + slippage already deducted.`,
      conviction: clamp(52 + ev.netEvUsd * 5),
      safety: clamp(74 + Math.min(18, row.volume24hUsd / 120000)),
      evLabel: `+$${ev.netEvUsd.toFixed(2)} net per $100`,
      actionLabel: 'Trade the spread',
      accent: 'cyan' as const,
      target: { type: 'arb' as const, rowId: row.id, linkedBinaryId: row.linkedBinaryId },
    }));
}

export function buildLpOpportunities(pools: PoolLike[]): RadarOpportunity[] {
  return pools
    .filter((p) => !p.resolved && !p.isExpired && p.poolValueUsdc > 1 && p.remainingSecs > 300)
    .map((pool) => ({ pool, economics: estimatePoolEconomics(pool) }))
    .filter(({ economics }) => economics.isPositiveEv)
    .sort((a, b) => b.economics.netEvPer100Usd - a.economics.netEvPer100Usd)
    .slice(0, 2)
    .map(({ pool, economics }) => {
      const daysLeft = pool.remainingSecs / 86400;
      return {
        id: `lp-${pool.publicKey}`,
        kind: 'lp' as const,
        eyebrow: '+EV LIQUIDITY · FEE YIELD > LVR',
        title: pool.name,
        subtitle: `Est. $${economics.feeYieldDailyUsd.toFixed(2)}/day fees vs $${economics.lvrDailyUsd.toFixed(
          2
        )}/day LVR across a $${pool.poolValueUsdc.toFixed(0)} pool · ${daysLeft.toFixed(1)} days left.`,
        conviction: clamp(55 + economics.netEvPer100Usd * 12),
        safety: clamp(58 + Math.min(30, daysLeft * 6)),
        evLabel: `+$${economics.netEvPer100Usd.toFixed(2)} net per $100 LP`,
        actionLabel: 'Provide liquidity',
        accent: 'magenta' as const,
        target: { type: 'lp' as const, poolPda: pool.publicKey },
      };
    });
}

export function rankOpportunities(list: RadarOpportunity[], limit = 3): RadarOpportunity[] {
  return [...list]
    .sort((a, b) => b.conviction * 0.6 + b.safety * 0.4 - (a.conviction * 0.6 + a.safety * 0.4))
    .slice(0, limit);
}

const TICKER_TO_BINARY: Record<string, string> = {
  'ATT-FDN': 'bin-sol-tvl',
  'ATT-SWARM': 'bin-ai-agents-tv',
  'ATT-DEPIN': 'bin-restaking-sol',
  'ATT-VIRAL': 'bin-social-clips',
};

/** Cross-market link: the same narrative, tradable as a binary contract. */
export function findLinkedBinary(
  ticker: string,
  attention: AttentionMarket[],
  binaries: BinaryMarket[]
): { binary: BinaryMarket; attention: AttentionMarket } | null {
  const attentionMarket = attention.find((m) => m.ticker === ticker);
  if (!attentionMarket) return null;

  const direct = TICKER_TO_BINARY[ticker];
  const byId = direct ? binaries.find((b) => b.id === direct) : undefined;
  if (byId) return { binary: byId, attention: attentionMarket };

  const byCategory = binaries.find((b) => b.category === attentionMarket.category);
  if (byCategory) return { binary: byCategory, attention: attentionMarket };
  return binaries[0] ? { binary: binaries[0], attention: attentionMarket } : null;
}
