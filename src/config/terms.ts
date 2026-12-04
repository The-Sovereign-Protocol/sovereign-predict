export type TermTheme = 'fire' | 'wave';

export type TermKey =
  | 'harvest'
  | 'ember_guard'
  | 'cooldown'
  | 'afterburn'
  | 'principal_pull'
  | 'burnout'
  | 'shock'
  | 'shock_test'
  | 'mindshare_score'
  | 'organic_cobuy'
  | 'cabal_cluster'
  | 'alpha_confluence'
  | 'gate'
  | 'pillar'
  | 'lag'
  | 'og_pass';

export interface TermDefinition {
  key: TermKey;
  fireLabel: string;
  waveLabel: string;
  /** Plain-English translation shown next to the native fire term. */
  plain: string;
  definition: string;
  whereUsed: string;
  example: string;
}

export const TERMS_REGISTRY: Record<TermKey, TermDefinition> = {
  harvest: {
    key: 'harvest',
    fireLabel: 'Harvest',
    waveLabel: 'Crest Lock',
    plain: 'Take Profit',
    definition: 'Auto-closes your position when the Mindshare Score reaches your target gain (clamped at 100).',
    whereUsed: 'Exit Plan → Target Gain',
    example: 'Entry 84.6 + 8 pts = Harvest at 92.6 (or clamped to 100 max).',
  },
  ember_guard: {
    key: 'ember_guard',
    fireLabel: 'Ember Guard',
    waveLabel: 'Anchor Floor',
    plain: 'Stop Loss',
    definition: 'Auto-closes your position if the Mindshare Score falls a set number of points against your entry.',
    whereUsed: 'Exit Plan → Downside Protection',
    example: 'Entry 76.0 with Ember Guard -4.0 pts triggers close at 72.0.',
  },
  cooldown: {
    key: 'cooldown',
    fireLabel: 'Cooldown',
    waveLabel: 'Drift Shield',
    plain: 'Break-Even Lock',
    definition: 'After a set gain (+Y pts), Ember Guard automatically moves to your entry price plus fee buffer so the trade cannot end in a loss.',
    whereUsed: 'Exit Plan → Risk-Free Trigger',
    example: 'Once score rises +3.0 pts, Ember Guard moves from 72.0 up to 76.2.',
  },
  afterburn: {
    key: 'afterburn',
    fireLabel: 'Afterburn',
    waveLabel: 'Wake Trail',
    plain: 'Trailing Stop',
    definition: 'A dynamic guard that follows the peak score and closes if the score drops N points from that peak; auto-tightens above score 80.',
    whereUsed: 'Exit Plan → Peak Lock',
    example: 'Peak hits 88.0 with 3.0 pt trail (tightened to 1.8 pts >80) → closes at 86.2.',
  },
  principal_pull: {
    key: 'principal_pull',
    fireLabel: 'Principal Pull',
    waveLabel: 'Tide Skim',
    plain: 'Take Out Half At 2x',
    definition: 'Automatically closes 50% of the position once PnL reaches 2x collateral so your initial stake is recovered.',
    whereUsed: 'Exit Plan → 2x Scale Rule',
    example: '$100 collateral hits +$200 PnL → $100 collateral pulled, 50% rides risk-free.',
  },
  burnout: {
    key: 'burnout',
    fireLabel: 'Burnout',
    waveLabel: 'Washout',
    plain: 'Liquidation Level',
    definition: 'The Mindshare Score level where a leveraged position runs out of margin and is force-closed.',
    whereUsed: 'Order Box → Live Risk Strip & Smart Alerts',
    example: '3x Long from 70.0 has Burnout near 46.7; Near Burnout alert fires within 20%.',
  },
  shock: {
    key: 'shock',
    fireLabel: 'Shock',
    waveLabel: 'Swell',
    plain: 'Sudden Oracle Jump',
    definition: 'A sudden oracle score jump (default 3.5 pts) between updates that can skip past a tight guard.',
    whereUsed: 'Exit Plan Warnings & Shock Test',
    example: 'Ember Guard set to 2.0 pts (< 3.5 pt Shock) warns it may gap before filling.',
  },
  shock_test: {
    key: 'shock_test',
    fireLabel: 'Shock Test',
    waveLabel: 'Swell Sim',
    plain: 'What-If Simulator',
    definition: 'Pre-trade simulation of -3.5, +3.5, and -7.0 oracle shocks against your Exit Plan before opening.',
    whereUsed: 'Order Box → Pre-Trade Simulator (OG Pass)',
    example: 'Verify whether -7.0 Shock gaps past Ember Guard or triggers Burnout.',
  },
  mindshare_score: {
    key: 'mindshare_score',
    fireLabel: 'Mindshare Score',
    waveLabel: 'Signal Index',
    plain: 'Attention Index (0–100)',
    definition: '0–100 index measuring real-time attention from X chatter, GitHub commits, on-chain flows, and search velocity.',
    whereUsed: 'Attention Perps & Screener',
    example: 'Score 84.6 means top-decile narrative momentum across social and on-chain feeds.',
  },
  organic_cobuy: {
    key: 'organic_cobuy',
    fireLabel: 'Organic Co-Buy',
    waveLabel: 'Natural Tide',
    plain: 'Real Buyers (Not Bots)',
    definition: '3 or more independent smart wallets entering the same token within 60 seconds from distinct funders.',
    whereUsed: 'Smart-Money Radar & Alpha Confluence',
    example: '4 aged wallets from unrelated funders buy $SOVAI inside 42s (Cabal Score 14/100).',
  },
  cabal_cluster: {
    key: 'cabal_cluster',
    fireLabel: 'Cabal Cluster',
    waveLabel: 'Riptide Ring',
    plain: 'Suspicious Linked Wallets',
    definition: 'Linked wallets entering together from a shared non-CEX funder, identical slot/bundle, or uniform buy sizes.',
    whereUsed: 'Smart-Money Radar & Auto-Guard',
    example: 'Cabal Score 86/100 (same parent funder + same slot) auto-arms Ember Guard.',
  },
  alpha_confluence: {
    key: 'alpha_confluence',
    fireLabel: 'Alpha Confluence',
    waveLabel: 'Full Surge',
    plain: 'Highest-Conviction Setup',
    definition: 'Highest-conviction signal: token passes every hard Gate, scores high across 5 Pillars, and shows an Organic Co-Buy.',
    whereUsed: 'Screener Top Tier & Priority Alerts (OG Pass)',
    example: '5/5 Gates passed + Pillar Score 86 + Organic Co-Buy = Alpha Confluence.',
  },
  gate: {
    key: 'gate',
    fireLabel: 'Gate',
    waveLabel: 'Hull Check',
    plain: 'Safety Check',
    definition: 'A non-negotiable on-chain safety rule; failing any Gate rejects the token with a red badge.',
    whereUsed: 'Pump.fun Screener → Hard Safety Checks',
    example: 'Dev <= 2%, Bundlers <= 10%, Top-10 <= 22% (excl. curve/LP), Buyers >= 24, B/S >= 1.5x.',
  },
  pillar: {
    key: 'pillar',
    fireLabel: 'Pillar',
    waveLabel: 'Current',
    plain: 'Quality Factor',
    definition: 'One of 5 weighted 0–100 scoring components used to rank tokens that pass safety checks.',
    whereUsed: 'Pump.fun Screener → 5-Pillar Drawer',
    example: 'Curve Sweet Spot, Buyer Velocity, Decentralization, Liquidity Health, Narrative.',
  },
  lag: {
    key: 'lag',
    fireLabel: 'Lag',
    waveLabel: 'Drift Delay',
    plain: 'Copy Delay',
    definition: 'Realistic execution delay after a tracked alpha wallet buys, plus how much the price moved during that window.',
    whereUsed: 'Tracked Alpha Wallets Table',
    example: '11s copy delay (+4.2% move) tells you if edge still exists after detection.',
  },
  og_pass: {
    key: 'og_pass',
    fireLabel: 'OG Pass',
    waveLabel: 'Helm Pass',
    plain: 'Pro Access Pass',
    definition: 'Metaplex Core utility access pass for early backers (>= 5 SOL Genesis) unlocking Shock Test, Alpha Confluence, and priority alerts.',
    whereUsed: 'Header Access Badge & Premium Modules',
    example: 'Signed wallet + collection check unlocks OG utility modules with zero profit claims.',
  },
};

export const ALL_TERM_KEYS = Object.keys(TERMS_REGISTRY) as TermKey[];

export const DEFAULT_SHOCK_PTS = 3.5;

export function getPlainLabel(key: TermKey): string {
  return TERMS_REGISTRY[key].plain;
}

export function getTermLabel(key: TermKey, theme: TermTheme = 'fire'): string {
  const entry = TERMS_REGISTRY[key];
  return theme === 'wave' ? entry.waveLabel : entry.fireLabel;
}

export function getTerm(key: TermKey, theme: TermTheme = 'fire') {
  const entry = TERMS_REGISTRY[key];
  return {
    ...entry,
    label: theme === 'wave' ? entry.waveLabel : entry.fireLabel,
  };
}
