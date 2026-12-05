export const TREASURY_WALLET = 'FiS6qMJDStCdmYFA1cAJLyJzyktkknDNLx62sAfNgLLT';
export const CROWDFUND_TARGET_SOL = 1000;
export const SOVEREIGN_PREDICT_URL =
  process.env.NEXT_PUBLIC_SITE_URL || 'https://sovereign-predict.vercel.app';
export const SOVEREIGN_SCREENER_URL = 'https://sovereign-screener.vercel.app';
export const SOLANA_MEMO_PROGRAM_ID = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';

export interface CrowdfundMilestone {
  tier: string;
  label: string;
  goalSol: number;
  progressMarkerPct: number;
  accent: string;
  enDesc: string;
  bmDesc: string;
}

export const CROWDFUND_MILESTONES: CrowdfundMilestone[] = [
  {
    tier: 'Tier 1',
    label: 'Genesis Goal',
    goalSol: 250,
    progressMarkerPct: 25,
    accent: '#00F0FF',
    enDesc: 'Mainnet-Beta launch with initial seed liquidity & curated community markets.',
    bmDesc: 'Pelancaran Mainnet Beta dengan kecairan awal (seed liquidity) & pasaran komuniti terpilih.',
  },
  {
    tier: 'Tier 2',
    label: 'Liquidity Expansion',
    goalSol: 500,
    progressMarkerPct: 50,
    accent: '#B829EA',
    enDesc: 'Deeper seed liquidity pools & full Solana Blinks integration on X (Twitter).',
    bmDesc: 'Perluasan kolam kecairan (deeper seed pools) & integrasi penuh Solana Blinks di X (Twitter).',
  },
  {
    tier: 'Tier 3',
    label: 'Full Audit & Permissionless',
    goalSol: 1000,
    progressMarkerPct: 100,
    accent: '#14F195',
    enDesc: 'Complete third-party smart contract security audit & permissionless market creation.',
    bmDesc: 'Audit keselamatan kontrak pintar pihak ketiga sepenuhnya & pembukaan penciptaan pasaran tanpa kebenaran (permissionless).',
  },
];

export interface BackerRewardTier {
  id: string;
  title: string;
  rangeLabel: string;
  minSol: number;
  maxSol: number | null;
  presetSol: number;
  accent: string;
  badge: string;
  enPerks: string[];
  bmPerks: string[];
}

export const BACKER_REWARD_TIERS: BackerRewardTier[] = [
  {
    id: 'early-scout',
    title: 'Early Scout',
    rangeLabel: '0.5 – 4.9 SOL',
    minSol: 0.5,
    maxSol: 4.9999,
    presetSol: 0.5,
    accent: '#00F0FF',
    badge: '1.5x Multiplier',
    enPerks: [
      '0% Trading Fees (3 months)',
      '1.5x Future Points Multiplier',
      'On-Chain Genesis Backer Badge',
    ],
    bmPerks: [
      '0% Yuran Dagangan (3 bulan)',
      '1.5x Points Multiplier untuk masa hadapan',
      'Lencana Genesis',
    ],
  },
  {
    id: 'market-architect',
    title: 'Market Architect',
    rangeLabel: '5 – 24.9 SOL',
    minSol: 5,
    maxSol: 24.9999,
    presetSol: 5,
    accent: '#B829EA',
    badge: '2.5x Multiplier',
    enPerks: [
      '0% Trading Fees (12 months)',
      '2.5x Future Points Multiplier',
      'Early Market Creation Rights',
      'VIP Access to Sovereign Screener',
    ],
    bmPerks: [
      '0% Yuran Dagangan (12 bulan)',
      '2.5x Points Multiplier',
      'Hak Cipta Pasaran Awal',
      'Akses VIP Sovereign Screener',
    ],
  },
  {
    id: 'founding-backer',
    title: 'Sovereign Founding Backer',
    rangeLabel: '25+ SOL',
    minSol: 25,
    maxSol: null,
    presetSol: 25,
    accent: '#14F195',
    badge: '4x + SOL Rev Share',
    enPerks: [
      '0% Lifetime Trading Fees',
      '4x Future Points Multiplier',
      'Protocol Fee Revenue Share (SOL)',
      'Direct Founder Advisory Slot',
    ],
    bmPerks: [
      '0% Yuran Seumur Hidup',
      '4x Points Multiplier',
      'Perkongsian Hasil Yuran Protokol (SOL Revenue Share)',
      'Slot Perundingan Terus',
    ],
  },
];

export type ClusterMode = 'mainnet-beta' | 'devnet';

export const RPC_ENDPOINTS: Record<ClusterMode, string[]> = {
  'mainnet-beta': [
    'https://solana-rpc.publicnode.com',
    'https://api.mainnet-beta.solana.com',
    'https://rpc.ankr.com/solana',
  ],
  devnet: [
    'https://api.devnet.solana.com',
    'https://solana-devnet-rpc.publicnode.com',
  ],
};

export const USE_OF_FUNDS = [
  {
    label: 'Core Smart Contracts & Audits',
    percent: 45,
    color: '#00F0FF',
    detail: 'Anchor LMSR & Attention Perp programs, formal verification, and external dual security audits.',
  },
  {
    label: 'Oracle & Indexing Infra',
    percent: 25,
    color: '#B829EA',
    detail: 'Pyth/Switchboard price feeds, attention telemetry pipelines, and low-latency RPC indexing.',
  },
  {
    label: 'Initial Market Liquidity',
    percent: 20,
    color: '#14F195',
    detail: 'Protocol-seeded LMSR depth and opening liquidity incentives across flagship Solana markets.',
  },
  {
    label: 'Operations & Growth',
    percent: 10,
    color: '#F59E0B',
    detail: 'Developer grants, AI Agent SDK hackathons, and ecosystem partnership onboarding.',
  },
] as const;

export const ROADMAP_PHASES = [
  {
    phase: 'Phase 01',
    status: 'Active Milestone',
    accent: '#14F195',
    title: 'Dual-Engine MVP & Devnet Core',
    summary: 'Ship interactive LMSR Binary & 0–100 Attention Index terminal, wallet onboarding, and community crowdfund portal.',
    deliverables: [
      'Interactive LMSR pricing & slip-free simulation terminal',
      '0–100 Attention Mindshare Index model & synthetic sparklines',
      'Solana Wallet Adapter (Phantom, Solflare, Backpack) integration',
      '1,000 SOL transparent on-chain treasury crowdfund',
    ],
  },
  {
    phase: 'Phase 02',
    status: 'Next Milestone',
    accent: '#00F0FF',
    title: 'Anchor Programs, Oracles & Dual Audits',
    summary: 'Deploy audited Anchor settlement contracts with cryptographic oracle resolution and deterministic AMM curves.',
    deliverables: [
      'On-chain LMSR Binary Vaults & Attention Perp clearinghouse',
      'Pyth & Switchboard decentralized resolution feeds',
      'Independent dual security audits & public bug bounty',
      'Zero-MEV batch auction matcher for thin markets',
    ],
  },
  {
    phase: 'Phase 03',
    status: 'Upcoming Milestone',
    accent: '#B829EA',
    title: 'Mainnet-Beta & Permissionless Markets',
    summary: 'Unlock permissionless market creation, LP fee sharing, and native USDC/SOL collateral routing on Solana Mainnet.',
    deliverables: [
      'Mainnet-Beta launch with protocol-seeded liquidity pools',
      'Creator fee-rebate engine for high-volume market curators',
      'On-chain reputation & dispute-escalation council',
      'Mobile-first rapid position & notification terminal',
    ],
  },
  {
    phase: 'Phase 04',
    status: 'Horizon Milestone',
    accent: '#F59E0B',
    title: 'Cross-Margin Vaults & Autonomous Agent SDK',
    summary: 'Empower autonomous AI trading agents and institutional desks with unified cross-margin prediction & attention liquidity.',
    deliverables: [
      'TypeScript & Rust Autonomous Agent Trading SDK',
      'Unified cross-margin collateral across Binary & Attention books',
      'Composable index baskets & structured yield vaults',
      'Progressive transition to Sovereign Predict DAO governance',
    ],
  },
] as const;

export const PROTOCOL_DOCS = [
  {
    id: 'pitch-deck',
    title: 'Sovereign Predict Pitch Deck (v2)',
    badge: 'PDF · Overview',
    href: '/docs/Sovereign_Predict_Pitch_Deck-v2.pdf',
    description:
      'Executive overview covering dual-engine market architecture, Solana speed advantage, tokenless crowdfund mechanics, and go-to-market flywheel.',
    highlights: ['Dual-Engine Thesis', 'Solana Sub-Second UX', 'Use of Funds & Milestones'],
  },
  {
    id: 'whitepaper',
    title: 'Sovereign Predict Whitepaper (v2)',
    badge: 'PDF · Technical Spec',
    href: '/docs/Sovereign_Predict_Whitepaper_v2.pdf',
    description:
      'Deep mathematical specification of the Logarithmic Market Scoring Rule (LMSR), Attention Index oracle normalization, funding mechanics, and Anchor account design.',
    highlights: ['LMSR Cost Functions', '0–100 Attention Index Formula', 'Risk & Oracle Settlement'],
  },
] as const;
