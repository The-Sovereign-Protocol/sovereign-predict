import type {
  EvaluatedToken,
  GateCheck,
  PumpToken,
  ScoreWeights,
  ScreenerSpecs,
  StrategyPresetId,
  VerdictTier,
} from './types';

export interface StrategyPreset {
  id: Exclude<StrategyPresetId, 'custom'>;
  name: string;
  tagline: string;
  curveSweetSpot: [number, number];
  weights: ScoreWeights;
}

/**
 * Presets only change how LIVE DexScreener fields are weighted.
 * No holder/dev/bundler claims are made because no live source is wired.
 */
export const STRATEGY_PRESETS: Record<Exclude<StrategyPresetId, 'custom'>, StrategyPreset> = {
  'anti-rug': {
    id: 'anti-rug',
    name: 'Liquidity Guard',
    tagline: 'Live liquidity floor · live trade activity · live buy/sell imbalance',
    curveSweetSpot: [40, 88],
    weights: { curvePosition: 22, buyerVelocity: 30, volumeHealth: 28, narrativeSocials: 20 },
  },
  'sweet-spot': {
    id: 'sweet-spot',
    name: 'Pre-Grad Momentum',
    tagline: 'Derived curve position from live market cap · live flow confirmation',
    curveSweetSpot: [45, 85],
    weights: { curvePosition: 30, buyerVelocity: 28, volumeHealth: 24, narrativeSocials: 18 },
  },
  'early-sniper': {
    id: 'early-sniper',
    name: 'Early Velocity',
    tagline: 'Weights live 5m buy velocity and volume/liquidity expansion',
    curveSweetSpot: [15, 45],
    weights: { curvePosition: 18, buyerVelocity: 38, volumeHealth: 26, narrativeSocials: 18 },
  },
  graduated: {
    id: 'graduated',
    name: 'Migrated Pairs',
    tagline: 'Live Raydium/PumpSwap pairs with established liquidity',
    curveSweetSpot: [88, 100],
    weights: { curvePosition: 14, buyerVelocity: 28, volumeHealth: 34, narrativeSocials: 24 },
  },
};

export const DEFAULT_SCREENER_SPECS: ScreenerSpecs = {
  preset: 'anti-rug',
  curveSweetSpot: STRATEGY_PRESETS['anti-rug'].curveSweetSpot,
  minLiquidityUsd: 1200,
  minTrades5m: 8,
  minBuySellRatio: 1.2,
  hideFailedGates: false,
  weights: STRATEGY_PRESETS['anti-rug'].weights,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function evaluateToken(token: PumpToken, specs: ScreenerSpecs): EvaluatedToken {
  const totalTrades = token.buys5m + token.sells5m;
  const hasEnoughTrades = totalTrades >= specs.minTrades5m;
  const buySellCountRatio = hasEnoughTrades
    ? Number((token.buys5m / Math.max(1, token.sells5m)).toFixed(2))
    : null;

  const gates: GateCheck[] = [
    {
      id: 'liquidity',
      label: 'Live Liquidity',
      rule: `>= $${specs.minLiquidityUsd.toLocaleString()}`,
      actual: `$${Math.round(token.liquidityUsd).toLocaleString()}`,
      status: token.liquidityUsd >= specs.minLiquidityUsd ? 'PASS' : 'FAIL',
    },
    {
      id: 'activity',
      label: 'Live 5m Trades',
      rule: `>= ${specs.minTrades5m}`,
      actual: `${totalTrades}`,
      status: hasEnoughTrades ? 'PASS' : 'INSUFFICIENT_DATA',
    },
    {
      id: 'buy_sell',
      label: 'Buy/Sell Tx Ratio',
      rule: `>= ${specs.minBuySellRatio}x`,
      actual:
        buySellCountRatio !== null
          ? `${buySellCountRatio.toFixed(2)}x (${token.buys5m}B/${token.sells5m}S)`
          : `Insufficient live trades (${totalTrades}/${specs.minTrades5m})`,
      status:
        buySellCountRatio === null
          ? 'INSUFFICIENT_DATA'
          : buySellCountRatio >= specs.minBuySellRatio
            ? 'PASS'
            : 'FAIL',
    },
  ];

  const failedGateCount = gates.filter((g) => g.status === 'FAIL').length;
  const insufficientData = gates.some((g) => g.status === 'INSUFFICIENT_DATA');
  const gatesPassed = failedGateCount === 0 && !insufficientData;

  // Pillar 1: derived curve position (only when live SOL price made it available)
  let curvePosition: number | null = null;
  if (token.bondingCurvePct !== null) {
    const [sweetMin, sweetMax] = specs.curveSweetSpot;
    const sweetMid = (sweetMin + sweetMax) / 2;
    const halfSpan = Math.max(8, (sweetMax - sweetMin) / 2);
    if (token.bondingCurvePct >= sweetMin && token.bondingCurvePct <= sweetMax) {
      const dist = Math.abs(token.bondingCurvePct - sweetMid) / halfSpan;
      curvePosition = clamp(Math.round(100 - dist * 18), 75, 100);
    } else {
      const outside =
        token.bondingCurvePct < sweetMin
          ? sweetMin - token.bondingCurvePct
          : token.bondingCurvePct - sweetMax;
      curvePosition = clamp(Math.round(74 - outside * 2.1), 8, 74);
    }
  }

  // Pillar 2: live buy transaction velocity
  const buyerVelocity = clamp(Math.round((token.buys5m / 80) * 100), 0, 100);

  // Pillar 3: live volume / liquidity health
  const liqRatio = token.volume5mUsd / Math.max(1, token.liquidityUsd);
  const ratioBoost =
    buySellCountRatio !== null ? clamp((buySellCountRatio - 1) * 18, -20, 25) : 0;
  const volumeHealth = clamp(Math.round(Math.min(75, liqRatio * 45) + ratioBoost), 0, 100);

  // Pillar 4: live social links returned by DexScreener
  const socialCount = [token.socials.twitter, token.socials.telegram, token.socials.website].filter(
    Boolean
  ).length;
  let narrativeSocials = clamp(socialCount * 30, 0, 90);
  let narrativeNote = `${socialCount} live social link(s) returned by DexScreener`;
  if (socialCount === 0) narrativeNote = 'No social links returned by DexScreener';
  if (!token.socials.linksLive) narrativeNote = 'No live social links returned by DexScreener';

  const w = specs.weights;
  const parts: Array<{ value: number | null; weight: number }> = [
    { value: curvePosition, weight: w.curvePosition },
    { value: buyerVelocity, weight: w.buyerVelocity },
    { value: volumeHealth, weight: w.volumeHealth },
    { value: narrativeSocials, weight: w.narrativeSocials },
  ];
  const available = parts.filter((p) => p.value !== null && p.weight > 0) as Array<{
    value: number;
    weight: number;
  }>;
  const weightSum = available.reduce((s, p) => s + p.weight, 0);
  const score =
    weightSum > 0
      ? clamp(
          Math.round(available.reduce((s, p) => s + p.value * p.weight, 0) / weightSum),
          0,
          100
        )
      : 0;

  const alphaConfluence = gatesPassed && score >= 72 && socialCount > 0;

  let verdict: VerdictTier = 'CAUTION';
  if (failedGateCount > 0) verdict = 'GATE_FAIL';
  else if (alphaConfluence) verdict = 'ALPHA_CONFLUENCE';
  else if (gatesPassed && score >= 72) verdict = 'PRIME';
  else if (score >= 54) verdict = 'WATCH';

  const whyFired: string[] = [];
  if (alphaConfluence) {
    whyFired.push(
      'All live gates passed',
      `Derived score ${score}/100 from DexScreener inputs`,
      `${socialCount} live social link(s)`
    );
  } else if (failedGateCount > 0) {
    const failed = gates.filter((g) => g.status === 'FAIL').map((g) => `${g.label}: ${g.actual}`);
    whyFired.push(`Failed ${failedGateCount} live gate(s): ${failed.join(' · ')}`);
  } else if (insufficientData) {
    whyFired.push(`Waiting for ${specs.minTrades5m} live 5m trades to validate flow`);
  } else {
    whyFired.push(
      `Live gates passed · ${token.buys5m} buys / ${token.sells5m} sells in 5m`,
      `Derived score ${score}/100`
    );
  }

  return {
    token,
    score,
    gatesPassed,
    failedGateCount,
    insufficientData,
    gates,
    breakdown: {
      curvePosition,
      buyerVelocity,
      volumeHealth,
      narrativeSocials,
      narrativeNote,
      derivedFrom: 'DexScreener live pair fields (market cap, liquidity, 5m txns, volume, socials)',
    },
    buySellCountRatio,
    verdict,
    alphaConfluence,
    whyFired,
  };
}
export function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}
