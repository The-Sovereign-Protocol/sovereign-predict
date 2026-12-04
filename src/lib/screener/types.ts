export type StrategyPresetId = 'anti-rug' | 'sweet-spot' | 'early-sniper' | 'graduated' | 'custom';

export type VerdictTier = 'ALPHA_CONFLUENCE' | 'PRIME' | 'WATCH' | 'CAUTION' | 'GATE_FAIL';

export interface SocialMeta {
  twitter?: string;
  telegram?: string;
  website?: string;
  linksLive: boolean;
  copiedFromOtherToken?: string | null;
}

/**
 * Live-only token snapshot. Every numeric field is either returned by
 * DexScreener or derived from those live fields. No generated/simulated values.
 */
export interface PumpToken {
  mint: string;
  symbol: string;
  name: string;
  marketCapUsd: number;
  liquidityUsd: number;
  /** Current token price in USD from the live DexScreener pair. */
  priceUsd: number;
  /** Derived from live market cap + live SOL price; null when unavailable. */
  bondingCurvePct: number | null;
  graduated: boolean;
  buys5m: number;
  sells5m: number;
  volume5mUsd: number;
  priceChange5mPct: number;
  priceChangeH1Pct: number;
  priceChangeH24Pct: number;
  ageMinutes: number;
  socials: SocialMeta;
  /** Accumulated client-side from successive live snapshots only. */
  sparkline: number[];
  pairAddress?: string;
  dexId?: string;
  source: 'LIVE';
  updatedAt: number;
}

export interface ScoreWeights {
  curvePosition: number;
  buyerVelocity: number;
  volumeHealth: number;
  narrativeSocials: number;
}

export interface ScreenerSpecs {
  preset: StrategyPresetId;
  curveSweetSpot: [number, number];
  minLiquidityUsd: number;
  minTrades5m: number;
  minBuySellRatio: number;
  hideFailedGates: boolean;
  weights: ScoreWeights;
}

export interface GateCheck {
  id: 'liquidity' | 'activity' | 'buy_sell';
  label: string;
  rule: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'INSUFFICIENT_DATA';
}

export interface ScoreBreakdown {
  curvePosition: number | null;
  buyerVelocity: number | null;
  volumeHealth: number | null;
  narrativeSocials: number | null;
  narrativeNote: string;
  derivedFrom: string;
}

export interface EvaluatedToken {
  token: PumpToken;
  score: number;
  gatesPassed: boolean;
  failedGateCount: number;
  insufficientData: boolean;
  gates: GateCheck[];
  breakdown: ScoreBreakdown;
  buySellCountRatio: number | null;
  verdict: VerdictTier;
  alphaConfluence: boolean;
  whyFired: string[];
}