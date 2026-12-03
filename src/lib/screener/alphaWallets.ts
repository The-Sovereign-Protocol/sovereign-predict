export interface TrackedAlphaWallet {
  address: string;
  label: string;
  tier: 'ALPHA' | 'WHALE' | 'SNIPER';
  entryMcUsd: number;
  realizedPnlSol: number;
  tradeCount: number;
  medianHoldMinutes: number;
  // Module 4.2: Copy Lag & price move during delay
  lagSeconds: number;
  priceMoveInLagPct: number;
  recentTokens: string[];
  recentAction: 'BUY' | 'ADD' | 'EXIT';
  minutesAgo: number;
  source?: 'DEFAULT' | 'HELIUS_LIVE';
}

export interface WalletOverlapPair {
  walletA: string;
  labelA: string;
  walletB: string;
  labelB: string;
  sharedTokens: string[];
  overlapPct: number;
  likelySameOwner: boolean;
}

export const LOW_SAMPLE_TRADE_THRESHOLD = 20;

export const DEFAULT_TRACKED_WALLETS: TrackedAlphaWallet[] = [
  {
    address: '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1',
    label: 'KOTH Early Hunter #1',
    tier: 'ALPHA',
    entryMcUsd: 24500,
    realizedPnlSol: 412.5,
    tradeCount: 84,
    medianHoldMinutes: 38,
    lagSeconds: 9,
    priceMoveInLagPct: 3.4,
    recentTokens: ['SOVAI', 'ZKBOT', 'SOLCAT', 'BLINKX', 'NEON'],
    recentAction: 'BUY',
    minutesAgo: 2,
  },
  {
    address: 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH',
    label: 'Raydium Grad Whale',
    tier: 'WHALE',
    entryMcUsd: 78000,
    realizedPnlSol: 890.0,
    tradeCount: 52,
    medianHoldMinutes: 145,
    lagSeconds: 14,
    priceMoveInLagPct: 2.1,
    recentTokens: ['SOVAI', 'SOLARI', 'PREDICT', 'BLINKX'],
    recentAction: 'ADD',
    minutesAgo: 5,
  },
  {
    address: '9vB2tK7nM4xR8wQ1pL6cZ3fH5jY8dG2sA7eN4mP9kW1xV',
    label: 'SEA Narrative Tracker',
    tier: 'ALPHA',
    entryMcUsd: 19500,
    realizedPnlSol: 318.2,
    tradeCount: 63,
    medianHoldMinutes: 54,
    lagSeconds: 11,
    priceMoveInLagPct: 4.1,
    recentTokens: ['SOVAI', 'KOPISOL', 'ZKBOT', 'MINDX'],
    recentAction: 'BUY',
    minutesAgo: 4,
  },
  {
    address: '3x9kP2mV8zQ4rN7wL6tB1sC5yH9jD4fG2aE8uK1nM7pQ3',
    label: 'KOTH Hunter Mirror',
    tier: 'SNIPER',
    entryMcUsd: 25100,
    realizedPnlSol: 94.8,
    tradeCount: 14, // < 20 trades -> triggers "Low sample" badge (Module 4.1)
    medianHoldMinutes: 35,
    lagSeconds: 26,
    priceMoveInLagPct: 11.8, // high price move in lag -> edge mostly gone!
    recentTokens: ['SOVAI', 'ZKBOT', 'SOLCAT', 'BLINKX'], // 4/4 overlap with KOTH Early Hunter #1!
    recentAction: 'BUY',
    minutesAgo: 1,
  },
];

export function isLowSampleWallet(w: TrackedAlphaWallet): boolean {
  return w.tradeCount < LOW_SAMPLE_TRADE_THRESHOLD;
}

/**
 * Module 4.3: Co-buy overlap matrix flagging pairs >= 65% overlap as "Likely same owner".
 */
export function computeWalletOverlapMatrix(wallets: TrackedAlphaWallet[]): WalletOverlapPair[] {
  const pairs: WalletOverlapPair[] = [];
  for (let i = 0; i < wallets.length; i++) {
    for (let j = i + 1; j < wallets.length; j++) {
      const a = wallets[i];
      const b = wallets[j];
      const setA = new Set(a.recentTokens);
      const setB = new Set(b.recentTokens);
      const shared = Array.from(setA).filter((t) => setB.has(t));
      const unionSize = new Set([...a.recentTokens, ...b.recentTokens]).size;
      const minSize = Math.max(1, Math.min(setA.size, setB.size));
      // Use containment/Jaccard blend so mirror sub-wallets are caught immediately
      const containment = shared.length / minSize;
      const jaccard = shared.length / Math.max(1, unionSize);
      const overlapPct = Math.round(((containment * 0.65 + jaccard * 0.35) * 100));

      pairs.push({
        walletA: a.address,
        labelA: a.label,
        walletB: b.address,
        labelB: b.label,
        sharedTokens: shared,
        overlapPct,
        likelySameOwner: overlapPct >= 65,
      });
    }
  }
  return pairs.sort((a, b) => b.overlapPct - a.overlapPct);
}
