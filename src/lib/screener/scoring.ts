import {
  EvaluatedToken,
  GateCheck,
  PumpToken,
  ScoreBreakdown,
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

export const DEFAULT_GATES = {
  maxDevPct: 2.0,
  maxBundlePct: 10.0,
  maxTop10Pct: 22.0,
  minUniqueBuyers5m: 24,
  minBuySellRatio: 1.5,
  minTradesForRatio: 8,
};

export const STRATEGY_PRESETS: Record<Exclude<StrategyPresetId, 'custom'>, StrategyPreset> = {
  'anti-rug': {
    id: 'anti-rug',
    name: 'Anti-Rug Strict',
    tagline: 'Dev <= 2%, Bundlers <= 10%, Top-10 <= 22% (excl. curve/LP), Buyers >= 24, B/S >= 1.5x',
    curveSweetSpot: [40, 88],
    weights: {
      curvePosition: 22,
      buyerVelocity: 26,
      decentralization: 24,
      volumeHealth: 16,
      narrativeSocials: 12,
    },
  },
  'sweet-spot': {
    id: 'sweet-spot',
    name: 'Pre-Grad Sweet Spot',
    tagline: '45%–85% bonding curve · survived first dip, targeting KOTH acceleration',
    curveSweetSpot: [45, 85],
    weights: {
      curvePosition: 28,
      buyerVelocity: 26,
      decentralization: 20,
      volumeHealth: 15,
      narrativeSocials: 11,
    },
  },
  'early-sniper': {
    id: 'early-sniper',
    name: 'Early Curve Velocity',
    tagline: '15%–45% curve · prioritizes unique buyer speed right after launch',
    curveSweetSpot: [15, 45],
    weights: {
      curvePosition: 18,
      buyerVelocity: 36,
      decentralization: 18,
      volumeHealth: 17,
      narrativeSocials: 11,
    },
  },
  graduated: {
    id: 'graduated',
    name: 'Graduated Runners',
    tagline: '88%–100% / PumpSwap migrated · established LP & decentralized holders',
    curveSweetSpot: [88, 100],
    weights: {
      curvePosition: 14,
      buyerVelocity: 24,
      decentralization: 30,
      volumeHealth: 20,
      narrativeSocials: 12,
    },
  },
};

export const DEFAULT_SCREENER_SPECS: ScreenerSpecs = {
  preset: 'anti-rug',
  curveSweetSpot: STRATEGY_PRESETS['anti-rug'].curveSweetSpot,
  ...DEFAULT_GATES,
  hideFailedGates: false,
  weights: STRATEGY_PRESETS['anti-rug'].weights,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function evaluateToken(token: PumpToken, specs: ScreenerSpecs): EvaluatedToken {
  const totalTrades = token.buys5m + token.sells5m;
  const hasEnoughTrades = totalTrades >= specs.minTradesForRatio && token.sellVolumeSol5m > 0;

  const buySellCountRatio = hasEnoughTrades
    ? Number((token.buys5m / Math.max(1, token.sells5m)).toFixed(2))
    : null;
  const buySellSolRatio = hasEnoughTrades
    ? Number((token.buyVolumeSol5m / Math.max(0.05, token.sellVolumeSol5m)).toFixed(2))
    : null;

  // Module 5.1–5.3: Hard Gates (separate from score)
  const gates: GateCheck[] = [
    {
      id: 'dev',
      label: 'Dev Holding',
      rule: `<= ${specs.maxDevPct}%`,
      actual: `${token.devHoldingPct.toFixed(1)}%`,
      status: token.devHoldingPct <= specs.maxDevPct ? 'PASS' : 'FAIL',
    },
    {
      id: 'bundler',
      label: 'Bundlers',
      rule: `<= ${specs.maxBundlePct}%`,
      actual: `${token.bundlerPct.toFixed(1)}%`,
      status: token.bundlerPct <= specs.maxBundlePct ? 'PASS' : 'FAIL',
    },
    {
      id: 'top10',
      label: 'Top-10 (Excl. Curve/LP)',
      rule: `<= ${specs.maxTop10Pct}%`,
      actual: `${token.top10ExclCurveLpPct.toFixed(1)}%`,
      status: token.top10ExclCurveLpPct <= specs.maxTop10Pct ? 'PASS' : 'FAIL',
    },
    {
      id: 'buyers',
      label: 'Unique Buyers (5m)',
      rule: `>= ${specs.minUniqueBuyers5m}`,
      actual: `${token.uniqueBuyers5m}`,
      status: token.uniqueBuyers5m >= specs.minUniqueBuyers5m ? 'PASS' : 'FAIL',
    },
    {
      id: 'buy_sell',
      label: 'Buy/Sell (SOL Vol)',
      rule: `>= ${specs.minBuySellRatio}x (min ${specs.minTradesForRatio} txs)`,
      actual:
        buySellSolRatio !== null
          ? `${buySellSolRatio.toFixed(2)}x (${buySellCountRatio?.toFixed(2)}x tx)`
          : `Insufficient data (${totalTrades}/${specs.minTradesForRatio} txs)`,
      status:
        buySellSolRatio === null
          ? 'INSUFFICIENT_DATA'
          : buySellSolRatio >= specs.minBuySellRatio
            ? 'PASS'
            : 'FAIL',
    },
  ];

  const failedGateCount = gates.filter((g) => g.status === 'FAIL').length;
  const insufficientData = gates.some((g) => g.status === 'INSUFFICIENT_DATA');
  const gatesPassed = failedGateCount === 0 && !insufficientData;

  // Module 5.4: Five Pillars (0–100 each)
  const [sweetMin, sweetMax] = specs.curveSweetSpot;
  const sweetMid = (sweetMin + sweetMax) / 2;
  const halfSpan = Math.max(8, (sweetMax - sweetMin) / 2);
  let curvePosition = 0;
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

  // Unique buyer velocity (per 5m)
  const buyerVelocity = clamp(Math.round((token.uniqueBuyers5m / 65) * 100), 5, 100);

  // Holder decentralization (penalize dev, bundler, top10 excl curve/LP)
  const penalty =
    token.devHoldingPct * 4.5 +
    token.bundlerPct * 2.4 +
    Math.max(0, token.top10ExclCurveLpPct - 12) * 2.2;
  const decentralization = clamp(Math.round(100 - penalty), 5, 100);

  // Volume / liquidity health
  const liqRatio = token.volume5mUsd / Math.max(1000, token.liquidityUsd);
  const ratioBoost = buySellSolRatio !== null ? Math.min(25, buySellSolRatio * 10) : 0;
  const volumeHealth = clamp(Math.round(Math.min(75, liqRatio * 34) + ratioBoost), 8, 100);

  // Module 5.5: Missing socials = narrative penalty (not a gate); duplicate/dead links penalized harder
  const socialCount = [token.socials.twitter, token.socials.telegram, token.socials.website].filter(
    Boolean
  ).length;
  let narrativeSocials = 28 + socialCount * 22;
  let narrativeNote = 'Live unique socials verified';
  if (socialCount === 0) {
    narrativeSocials = 22;
    narrativeNote = 'No socials yet (narrative penalty applied, not a hard gate)';
  } else if (token.socials.copiedFromOtherToken) {
    narrativeSocials = 8;
    narrativeNote = `Copied social link detected (matches ${token.socials.copiedFromOtherToken})`;
  } else if (!token.socials.linksLive) {
    narrativeSocials = 18;
    narrativeNote = 'Social link failed liveness check';
  }
  narrativeSocials = clamp(narrativeSocials, 0, 100);

  const w = specs.weights;
  const weightSum = Math.max(
    1,
    w.curvePosition + w.buyerVelocity + w.decentralization + w.volumeHealth + w.narrativeSocials
  );

  const weightedScore = Math.round(
    (curvePosition * w.curvePosition +
      buyerVelocity * w.buyerVelocity +
      decentralization * w.decentralization +
      volumeHealth * w.volumeHealth +
      narrativeSocials * w.narrativeSocials) /
      weightSum
  );

  const score = clamp(weightedScore, 0, 100);

  // Module 5.6: Alpha Confluence = passes all gates + high pillar score (>= 72) + Organic Co-Buy
  const alphaConfluence =
    gatesPassed && score >= 72 && Boolean(token.organicCobuyConfirmed) && (token.cabalScore ?? 0) < 45;

  let verdict: VerdictTier = 'CAUTION';
  if (failedGateCount > 0) verdict = 'GATE_FAIL';
  else if (alphaConfluence) verdict = 'ALPHA_CONFLUENCE';
  else if (gatesPassed && score >= 72) verdict = 'PRIME';
  else if (score >= 54) verdict = 'WATCH';

  const whyFired: string[] = [];
  if (alphaConfluence) {
    whyFired.push(
      `All 5 safety Gates passed`,
      `5-Pillar Score ${score}/100 (>= 72)`,
      `Organic Co-Buy confirmed`
    );
  } else if (failedGateCount > 0) {
    const failed = gates.filter((g) => g.status === 'FAIL').map((g) => `${g.label}: ${g.actual}`);
    whyFired.push(`Failed ${failedGateCount} Gate(s): ${failed.join(' · ')}`);
  } else if (insufficientData) {
    whyFired.push(`Waiting for minimum ${specs.minTradesForRatio} trades to validate Buy/Sell SOL ratio`);
  } else {
    whyFired.push(`5/5 Gates passed · Curve ${token.bondingCurvePct.toFixed(0)}% · ${token.uniqueBuyers5m} unique buyers/5m`);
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
      decentralization,
      volumeHealth,
      narrativeSocials,
      narrativeNote,
    },
    buySellCountRatio,
    buySellSolRatio,
    verdict,
    alphaConfluence,
    whyFired,
  };
}

export function formatCompactUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}
