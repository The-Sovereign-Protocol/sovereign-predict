export type MarketCategory =
  | 'Crypto & DeFi'
  | 'AI Agents'
  | 'Social Trends'
  | 'Tech & Launches';

export const MARKET_CATEGORIES: Array<'All' | MarketCategory> = [
  'All',
  'Crypto & DeFi',
  'AI Agents',
  'Social Trends',
  'Tech & Launches',
];

export interface BinaryMarket {
  id: string;
  question: string;
  category: MarketCategory;
  qYes: number;
  qNo: number;
  b: number;
  volumeUsd: number;
  resolutionRule: string;
  traders: number;
}

export interface AttentionMarket {
  id: string;
  topic: string;
  ticker: string;
  category: MarketCategory;
  indexScore: number; // 0 to 100
  change24h: number;
  fundingRate8h: number; // %
  openInterestUsd: number;
  sparkline: number[];
  signalNote: string;
}

/**
 * LMSR Cost function: C(qYes, qNo) = b * ln(exp(qYes / b) + exp(qNo / b))
 * Uses log-sum-exp trick for numerical stability.
 */
export function lmsrCost(qYes: number, qNo: number, b: number): number {
  const a = qYes / b;
  const c = qNo / b;
  const m = Math.max(a, c);
  return b * (m + Math.log(Math.exp(a - m) + Math.exp(c - m)));
}

/**
 * Instantaneous marginal YES / NO prices in [0, 1].
 */
export function lmsrPrices(qYes: number, qNo: number, b: number): { yes: number; no: number } {
  const a = qYes / b;
  const c = qNo / b;
  const m = Math.max(a, c);
  const expYes = Math.exp(a - m);
  const expNo = Math.exp(c - m);
  const sum = expYes + expNo;
  return {
    yes: expYes / sum,
    no: expNo / sum,
  };
}

/**
 * Given a desired USD spend (budget > 0) on `side` ('YES' | 'NO'),
 * solve analytically for shares `deltaQ` such that C(q' ) - C(q) = budget.
 * Derivation:
 *   C_new = C_old + budget
 *   exp(C_new / b) = exp((q_side + deltaQ) / b) + exp(q_other / b)
 *   deltaQ = b * ln(exp(C_new / b) - exp(q_other / b)) - q_side
 */
export function solveSharesForBudget(
  qYes: number,
  qNo: number,
  b: number,
  side: 'YES' | 'NO',
  budgetUsd: number
): {
  shares: number;
  avgPrice: number;
  newYesPrice: number;
  newNoPrice: number;
  nextQYes: number;
  nextQNo: number;
} {
  if (budgetUsd <= 0) {
    const p = lmsrPrices(qYes, qNo, b);
    return {
      shares: 0,
      avgPrice: side === 'YES' ? p.yes : p.no,
      newYesPrice: p.yes,
      newNoPrice: p.no,
      nextQYes: qYes,
      nextQNo: qNo,
    };
  }

  const qSide = side === 'YES' ? qYes : qNo;
  const qOther = side === 'YES' ? qNo : qYes;
  const currentCost = lmsrCost(qYes, qNo, b);
  const targetCost = currentCost + budgetUsd;

  // Compute b * ln(exp(targetCost / b) - exp(qOther / b)) stably
  const x = targetCost / b;
  const y = qOther / b;
  // Since targetCost > currentCost > qOther, x > y is guaranteed
  const diffLog = x + Math.log(1 - Math.exp(y - x));
  const nextQSide = b * diffLog;
  const shares = Math.max(0, nextQSide - qSide);

  const nextQYes = side === 'YES' ? nextQSide : qYes;
  const nextQNo = side === 'NO' ? nextQSide : qNo;
  const nextPrices = lmsrPrices(nextQYes, nextQNo, b);

  return {
    shares,
    avgPrice: shares > 0 ? budgetUsd / shares : 0,
    newYesPrice: nextPrices.yes,
    newNoPrice: nextPrices.no,
    nextQYes,
    nextQNo,
  };
}

/**
 * Initialize qYes, qNo from desired starting YES probability p in (0.05, 0.95).
 */
export function initQFromProbability(probYes: number, b: number): { qYes: number; qNo: number } {
  const clamped = Math.min(0.95, Math.max(0.05, probYes));
  // ln(p / (1-p)) = (qYes - qNo) / b, set qNo = 0
  return {
    qYes: b * Math.log(clamped / (1 - clamped)),
    qNo: 0,
  };
}

export const INITIAL_BINARY_MARKETS: BinaryMarket[] = [
  {
    id: 'bin-sol-tvl',
    question: 'Will Solana DeFi TVL exceed $18B before the Firedancer Mainnet Validator milestone?',
    category: 'Crypto & DeFi',
    ...initQFromProbability(0.64, 900),
    b: 900,
    volumeUsd: 184250,
    resolutionRule: 'Resolves YES if DefiLlama Solana TVL 7-day TWAP exceeds $18.00B prior to Firedancer full mainnet cutover.',
    traders: 418,
  },
  {
    id: 'bin-ai-agents-tv',
    question: 'Will autonomous Solana AI Agents execute >15% of daily DEX spot volume within 180 days?',
    category: 'AI Agents',
    ...initQFromProbability(0.42, 750),
    b: 750,
    volumeUsd: 119400,
    resolutionRule: 'Verified via Dune & Jupiter program attribution index for registered autonomous agent signers.',
    traders: 293,
  },
  {
    id: 'bin-social-clips',
    question: 'Will creator-backed prediction clips surpass 50M monthly views across X & TikTok?',
    category: 'Social Trends',
    ...initQFromProbability(0.71, 650),
    b: 650,
    volumeUsd: 78900,
    resolutionRule: 'Measured by verified social analytics aggregator across top 500 market curator accounts.',
    traders: 215,
  },
  {
    id: 'bin-zk-compression',
    question: 'Will Solana ZK Compression adoption cut state rent costs by >90% across top 20 dApps?',
    category: 'Tech & Launches',
    ...initQFromProbability(0.78, 800),
    b: 800,
    volumeUsd: 142800,
    resolutionRule: 'Resolves YES based on Light Protocol & Helius mainnet state-compression telemetry.',
    traders: 356,
  },
  {
    id: 'bin-restaking-sol',
    question: 'Will Solana liquid restaking deposits cross 25M SOL before Epoch 950?',
    category: 'Crypto & DeFi',
    ...initQFromProbability(0.53, 850),
    b: 850,
    volumeUsd: 108600,
    resolutionRule: 'Tracks combined SOL TVL across leading Solana restaking AVS vaults.',
    traders: 267,
  },
];

export const INITIAL_ATTENTION_MARKETS: AttentionMarket[] = [
  {
    id: 'att-firedancer',
    topic: 'Solana Firedancer Core',
    ticker: 'ATT-FDN',
    category: 'Tech & Launches',
    indexScore: 84.6,
    change24h: 6.4,
    fundingRate8h: 0.018,
    openInterestUsd: 312400,
    sparkline: [68, 70, 69, 73, 76, 75, 79, 82, 81, 84.6],
    signalNote: 'High GitHub commit velocity + validator testnet chatter surge.',
  },
  {
    id: 'att-ai-swarm',
    topic: 'Autonomous Trading Swarms',
    ticker: 'ATT-SWARM',
    category: 'AI Agents',
    indexScore: 76.2,
    change24h: 11.8,
    fundingRate8h: 0.024,
    openInterestUsd: 268900,
    sparkline: [52, 55, 58, 61, 60, 65, 68, 72, 74, 76.2],
    signalNote: 'Breakout developer mindshare in on-chain agent inference loops.',
  },
  {
    id: 'att-depin-compute',
    topic: 'Solana DePIN GPU Networks',
    ticker: 'ATT-DEPIN',
    category: 'Crypto & DeFi',
    indexScore: 63.4,
    change24h: -2.1,
    fundingRate8h: -0.006,
    openInterestUsd: 174200,
    sparkline: [67, 68, 66, 65, 66, 64, 65, 64, 62, 63.4],
    signalNote: 'Steady hardware onboarding; short-term narrative rotation into AI agents.',
  },
  {
    id: 'att-social-viral',
    topic: 'Short-Form On-Chain Media',
    ticker: 'ATT-VIRAL',
    category: 'Social Trends',
    indexScore: 58.9,
    change24h: 4.3,
    fundingRate8h: 0.009,
    openInterestUsd: 128500,
    sparkline: [49, 51, 50, 53, 54, 52, 55, 57, 56, 58.9],
    signalNote: 'Rising engagement velocity across crypto creator feeds and spaces.',
  },
];
