export type StrategyPresetId = 'anti-rug' | 'sweet-spot' | 'early-sniper' | 'graduated' | 'custom';

export type VerdictTier = 'ALPHA_CONFLUENCE' | 'PRIME' | 'WATCH' | 'CAUTION' | 'GATE_FAIL';

export interface SocialMeta {
  twitter?: string;
  telegram?: string;
  website?: string;
  linksLive: boolean;
  copiedFromOtherToken?: string | null;
}

export interface PumpToken {
  mint: string;
  symbol: string;
  name: string;
  marketCapUsd: number;
  liquidityUsd: number;
  bondingCurvePct: number;
  graduated: boolean;
  devHoldingPct: number;
  bundlerPct: number;
  // Module 5.2: Top-10 EXCLUDES bonding curve account & LP pool
  top10ExclCurveLpPct: number;
  uniqueBuyers5m: number;
  buys5m: number;
  sells5m: number;
  buyVolumeSol5m: number;
  sellVolumeSol5m: number;
  volume5mUsd: number;
  ageMinutes: number;
  socials: SocialMeta;
  sparkline: number[];
  organicCobuyConfirmed?: boolean;
  cabalScore?: number;
  source?: 'SIM' | 'LIVE' | 'ENRICHED';
  updatedAt: number;
}

export interface ScoreWeights {
  curvePosition: number;
  buyerVelocity: number;
  decentralization: number;
  volumeHealth: number;
  narrativeSocials: number;
}

export interface ScreenerSpecs {
  preset: StrategyPresetId;
  curveSweetSpot: [number, number]; // configurable [min, max]
  maxDevPct: number; // default 2
  maxBundlePct: number; // default 10
  maxTop10Pct: number; // default 22
  minUniqueBuyers5m: number; // default 24
  minBuySellRatio: number; // default 1.5
  minTradesForRatio: number; // default 8 (below -> Insufficient data)
  hideFailedGates: boolean;
  weights: ScoreWeights;
}

export interface GateCheck {
  id: 'dev' | 'bundler' | 'top10' | 'buyers' | 'buy_sell';
  label: string;
  rule: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'INSUFFICIENT_DATA';
}

export interface ScoreBreakdown {
  curvePosition: number;
  buyerVelocity: number;
  decentralization: number;
  volumeHealth: number;
  narrativeSocials: number;
  narrativeNote: string;
}

export interface EvaluatedToken {
  token: PumpToken;
  score: number; // 0 - 100
  gatesPassed: boolean;
  failedGateCount: number;
  insufficientData: boolean;
  gates: GateCheck[];
  breakdown: ScoreBreakdown;
  buySellCountRatio: number | null;
  buySellSolRatio: number | null;
  verdict: VerdictTier;
  alphaConfluence: boolean;
  whyFired: string[];
}
