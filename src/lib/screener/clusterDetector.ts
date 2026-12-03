export interface ClusterBuyerEvent {
  wallet: string;
  label?: string;
  parentFunder: string;
  isCexFunder: boolean; // Binance / Coinbase / OKX / Bybit / Kraken hot wallets don't count as sybil!
  fundingDeltaSeconds: number; // how close in time the funders funded these wallets
  fundingAmountMatchRatio: number; // 0..1 similarity in SOL funded
  sameSlotOrJitoBundle: boolean;
  walletAgeHours: number;
  walletTxCount: number;
  buySol: number;
  simultaneousExitsCount: number;
  slot: number;
  timestampSec: number;
}

export type ClusterVerdict = 'Organic Co-Buy' | 'Mixed Co-Buy' | 'Cabal Cluster';

export interface ScoredCoBuyCluster {
  id: string;
  symbol: string;
  mint: string;
  windowSeconds: number;
  walletCount: number;
  totalSolIn: number;
  avgEntryMcUsd: number;
  cabalScore: number; // 0-100 (never boolean!)
  verdict: ClusterVerdict;
  whyFired: string[];
  wallets: string[];
  signals: {
    nonCexSharedFunderPct: number;
    sameSlotBundlePct: number;
    freshWalletPct: number;
    uniformBuySizePct: number;
    simultaneousExitFlag: boolean;
  };
  source: 'SIM' | 'HELIUS_WEBHOOK';
}

export const KNOWN_CEX_HOT_WALLETS = new Set([
  '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9', // Binance
  'GJRs4FwHtemZ5ZE9x3FNvJ8TMwitKTh21yxdRPqn7npE', // Coinbase
  'AC5RDfQFmDS1deWZos921JfqscXdByf8BKHs5ACWjtW2', // Bybit
  '5VCwKtCXgCJ6kit5FybXjvriW3xELsFDhYrPSqtJNmcD', // OKX
]);

export function scoreCoBuyCluster(params: {
  id: string;
  symbol: string;
  mint: string;
  avgEntryMcUsd: number;
  events: ClusterBuyerEvent[];
  source?: 'SIM' | 'HELIUS_WEBHOOK';
}): ScoredCoBuyCluster {
  const { id, symbol, mint, avgEntryMcUsd, events, source = 'SIM' } = params;
  const count = events.length;
  const timestamps = events.map((e) => e.timestampSec);
  const windowSeconds = Math.max(1, Math.max(...timestamps) - Math.min(...timestamps));
  const totalSolIn = Number(events.reduce((s, e) => s + e.buySol, 0).toFixed(2));

  // 1. Same parent funder (explicitly EXCLUDING CEX hot wallets per Module 3.2!)
  const nonCexFunders = events
    .filter((e) => !e.isCexFunder && !KNOWN_CEX_HOT_WALLETS.has(e.parentFunder))
    .map((e) => e.parentFunder);
  const funderCounts = new Map<string, number>();
  nonCexFunders.forEach((f) => funderCounts.set(f, (funderCounts.get(f) ?? 0) + 1));
  const maxSameNonCexFunder = Math.max(0, ...Array.from(funderCounts.values()));
  const nonCexSharedFunderPct = count > 0 ? Math.round((maxSameNonCexFunder / count) * 100) : 0;

  // 2. Similar funding time & amount
  const avgFundTimeTight =
    events.filter((e) => !e.isCexFunder && e.fundingDeltaSeconds <= 180).length / Math.max(1, count);
  const avgFundAmtMatch =
    events.reduce((s, e) => s + (e.isCexFunder ? 0 : e.fundingAmountMatchRatio), 0) /
    Math.max(1, count);

  // 3. Same slot / Jito bundle
  const bundleCount = events.filter((e) => e.sameSlotOrJitoBundle).length;
  const sameSlotBundlePct = Math.round((bundleCount / Math.max(1, count)) * 100);

  // 4. Fresh wallet (<24h and < 15 txs)
  const freshCount = events.filter((e) => e.walletAgeHours < 24 && e.walletTxCount < 15).length;
  const freshWalletPct = Math.round((freshCount / Math.max(1, count)) * 100);

  // 5. Near-identical buy sizes (coefficient of variation)
  const avgBuy = totalSolIn / Math.max(1, count);
  const variance =
    events.reduce((s, e) => s + Math.pow(e.buySol - avgBuy, 2), 0) / Math.max(1, count);
  const cv = avgBuy > 0 ? Math.sqrt(variance) / avgBuy : 1;
  const uniformBuySizePct = Math.round(Math.max(0, Math.min(100, (1 - Math.min(1, cv * 1.8)) * 100)));

  // 6. Simultaneous exits
  const maxSimExits = Math.max(0, ...events.map((e) => e.simultaneousExitsCount));
  const simultaneousExitFlag = maxSimExits >= 2;

  const rawScore =
    (nonCexSharedFunderPct >= 50 ? 28 : nonCexSharedFunderPct * 0.35) +
    avgFundTimeTight * 14 +
    avgFundAmtMatch * 12 +
    sameSlotBundlePct * 0.24 +
    freshWalletPct * 0.16 +
    uniformBuySizePct * 0.14 +
    (simultaneousExitFlag ? 12 : 0);

  const cabalScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const verdict: ClusterVerdict =
    cabalScore >= 65 ? 'Cabal Cluster' : cabalScore >= 38 ? 'Mixed Co-Buy' : 'Organic Co-Buy';

  const whyFired: string[] = [];
  whyFired.push(`${count} tracked wallets entered $${symbol} within ${windowSeconds}s (${totalSolIn} SOL)`);
  if (nonCexSharedFunderPct >= 50) {
    whyFired.push(`${nonCexSharedFunderPct}% share same non-CEX parent funder`);
  } else {
    whyFired.push(`Distinct funders / CEX-excluded diversity (${nonCexSharedFunderPct}% non-CEX overlap)`);
  }
  if (sameSlotBundlePct >= 50) whyFired.push(`${sameSlotBundlePct}% landed in same slot / Jito bundle`);
  if (freshWalletPct >= 50) whyFired.push(`${freshWalletPct}% are fresh wallets (<24h, low tx count)`);
  if (uniformBuySizePct >= 75) whyFired.push(`Near-identical buy sizes (${uniformBuySizePct}% uniformity)`);
  if (simultaneousExitFlag) whyFired.push(`Prior simultaneous exits observed (${maxSimExits} wallets)`);

  return {
    id,
    symbol,
    mint,
    windowSeconds,
    walletCount: count,
    totalSolIn,
    avgEntryMcUsd,
    cabalScore,
    verdict,
    whyFired,
    wallets: events.map((e) => e.wallet),
    signals: {
      nonCexSharedFunderPct,
      sameSlotBundlePct,
      freshWalletPct,
      uniformBuySizePct,
      simultaneousExitFlag,
    },
    source,
  };
}

export const INITIAL_CLUSTER_EVENTS: Array<{
  id: string;
  symbol: string;
  mint: string;
  avgEntryMcUsd: number;
  events: ClusterBuyerEvent[];
}> = [
  {
    id: 'cl-sovai',
    symbol: 'SOVAI',
    mint: '7xSovAi9mPq2K8vB3nL4rT6yW9cZ1dF5gH2jK8mN4pump',
    avgEntryMcUsd: 42800,
    events: [
      {
        wallet: '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1',
        parentFunder: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9',
        isCexFunder: true, // CEX hot wallet — excluded from sybil penalty!
        fundingDeltaSeconds: 8400,
        fundingAmountMatchRatio: 0.12,
        sameSlotOrJitoBundle: false,
        walletAgeHours: 1420,
        walletTxCount: 640,
        buySol: 3.8,
        simultaneousExitsCount: 0,
        slot: 312490112,
        timestampSec: 1000,
      },
      {
        wallet: 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH',
        parentFunder: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9',
        isCexFunder: true,
        fundingDeltaSeconds: 12900,
        fundingAmountMatchRatio: 0.18,
        sameSlotOrJitoBundle: false,
        walletAgeHours: 2900,
        walletTxCount: 1120,
        buySol: 6.4,
        simultaneousExitsCount: 0,
        slot: 312490128,
        timestampSec: 1018,
      },
      {
        wallet: '9vB2tK7nM4xR8wQ1pL6cZ3fH5jY8dG2sA7eN4mP9kW1xV',
        parentFunder: 'DistinctPrivWallet99111',
        isCexFunder: false,
        fundingDeltaSeconds: 52000,
        fundingAmountMatchRatio: 0.08,
        sameSlotOrJitoBundle: false,
        walletAgeHours: 910,
        walletTxCount: 388,
        buySol: 2.1,
        simultaneousExitsCount: 0,
        slot: 312490160,
        timestampSec: 1041,
      },
    ],
  },
  {
    id: 'cl-rugcat',
    symbol: 'RUGCAT',
    mint: '4mRugCat9pL2vQ8xN3wZ7yB5cK1dF6gH9jR2tV4pump',
    avgEntryMcUsd: 19200,
    events: [
      {
        wallet: 'Cab11x9kP2mV8zQ4rN7wL6tB1sC5yH9jD4fG2aE8uK1',
        parentFunder: 'SybilFunder99xZk81mNqP4rV2',
        isCexFunder: false,
        fundingDeltaSeconds: 42,
        fundingAmountMatchRatio: 0.96,
        sameSlotOrJitoBundle: true,
        walletAgeHours: 3.5,
        walletTxCount: 4,
        buySol: 2.5,
        simultaneousExitsCount: 3,
        slot: 312490500,
        timestampSec: 2000,
      },
      {
        wallet: 'Cab22y8mQ3nW9aR5sO8xM7uC2tD6zI0kE5gH3bF9vL2',
        parentFunder: 'SybilFunder99xZk81mNqP4rV2',
        isCexFunder: false,
        fundingDeltaSeconds: 46,
        fundingAmountMatchRatio: 0.95,
        sameSlotOrJitoBundle: true,
        walletAgeHours: 3.4,
        walletTxCount: 3,
        buySol: 2.52,
        simultaneousExitsCount: 3,
        slot: 312490500,
        timestampSec: 2001,
      },
      {
        wallet: 'Cab33z7nR4oX0bS6tP9yN8vD3uE7aJ1lF6hI4cG0wM3',
        parentFunder: 'SybilFunder99xZk81mNqP4rV2',
        isCexFunder: false,
        fundingDeltaSeconds: 49,
        fundingAmountMatchRatio: 0.97,
        sameSlotOrJitoBundle: true,
        walletAgeHours: 3.2,
        walletTxCount: 2,
        buySol: 2.48,
        simultaneousExitsCount: 3,
        slot: 312490501,
        timestampSec: 2004,
      },
    ],
  },
];

export const DEFAULT_SCORED_CLUSTERS: ScoredCoBuyCluster[] = INITIAL_CLUSTER_EVENTS.map((c) =>
  scoreCoBuyCluster(c)
);
