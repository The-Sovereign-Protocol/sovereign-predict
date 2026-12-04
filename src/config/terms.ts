export type TermTheme = 'fire' | 'wave';

export type TermKey =
  | 'live'
  | 'derived'
  | 'simulation_mode'
  | 'paper_position'
  | 'gate'
  | 'pillar'
  | 'alpha_confluence'
  | 'curve_position'
  | 'pm_amm'
  | 'l_eff'
  | 'haircut'
  | 'fair_odds'
  | 'mandate_guard'
  | 'resolution_proof'
  | 'devnet_burner';

export interface TermDefinition {
  key: TermKey;
  fireLabel: string;
  waveLabel: string;
  definition: string;
  whereUsed: string;
  example: string;
}

/**
 * Glossary reflects only behavior currently shipped in the UI.
 * Removed local LMSR, attention perps, smart-money radar, and OG Pass claims
 * are intentionally absent rather than documented as if they were live.
 */
export const TERMS_REGISTRY: Record<TermKey, TermDefinition> = {
  live: {
    key: 'live',
    fireLabel: 'LIVE',
    waveLabel: 'Live',
    definition:
      'A value returned by the cited external source during the latest successful fetch, or read directly from a Solana account.',
    whereUsed: 'Feed badges on the screener, Polymarket, and on-chain market surfaces',
    example: 'DexScreener 5m buys/sells, Gamma YES price, or Devnet pool reserves.',
  },
  derived: {
    key: 'derived',
    fireLabel: 'DERIVED',
    waveLabel: 'Derived',
    definition:
      'A deterministic calculation whose inputs are all current live values. It is labeled derived and is not an independent quote or oracle.',
    whereUsed: 'Screener score, bonding-curve progress, round-trip haircut',
    example:
      'Curve progress divides live market cap by a graduation estimate using live SOL/USD. It shows “—” if SOL/USD is unavailable.',
  },
  simulation_mode: {
    key: 'simulation_mode',
    fireLabel: 'Simulation Mode (paper trading)',
    waveLabel: 'Paper trading',
    definition:
      'An off-by-default local mode where fills and positions are simulated from current live quotes. Market data remains live and no transaction is sent.',
    whereUsed: 'Header toggle and persistent purple banner',
    example:
      'Paper YES fills at the current Gamma YES quote; closing requires a newer live mark.',
  },
  paper_position: {
    key: 'paper_position',
    fireLabel: 'Paper Position (SIM)',
    waveLabel: 'Paper position',
    definition:
      'A simulated position stored only in this browser localStorage. It never appears in the Reality Ledger and has no transaction hash.',
    whereUsed: 'Simulation portfolio table',
    example:
      'Entry, live mark, and PnL are shown with a SIM tag. Closing uses the current live quote.',
  },
  gate: {
    key: 'gate',
    fireLabel: 'Gate',
    waveLabel: 'Gate',
    definition:
      'A deterministic pass/fail/insufficient-data check over live fields. No holder, dev-wallet, or bundler gate is claimed without a live source.',
    whereUsed: 'Pump.fun screener strategy evaluation',
    example: 'Live liquidity floor, minimum 5m trade count, and live buy/sell transaction ratio.',
  },
  pillar: {
    key: 'pillar',
    fireLabel: 'Pillar',
    waveLabel: 'Pillar',
    definition:
      'One weighted scoring component. Current pillars use curve position, buy velocity, volume/liquidity health, and returned social links.',
    whereUsed: 'Derived screener score',
    example: 'The selected strategy changes weights; it does not change the underlying live inputs.',
  },
  alpha_confluence: {
    key: 'alpha_confluence',
    fireLabel: 'Alpha Confluence',
    waveLabel: 'Alpha Confluence',
    definition:
      'A derived label for a token that passes all current live gates, scores at least 72, and has at least one returned social link.',
    whereUsed: 'Screener verdict',
    example: 'It is a ranking label, not a safety guarantee or a claim of organic wallets.',
  },
  curve_position: {
    key: 'curve_position',
    fireLabel: 'Curve Position',
    waveLabel: 'Curve position',
    definition:
      'Derived progress toward an approximate 85 SOL Pump.fun graduation threshold, using live market cap and live SOL/USD.',
    whereUsed: 'Pump.fun screener curve column',
    example: 'No SOL/USD quote means the UI renders “—” instead of substituting a fixed SOL price.',
  },
  pm_amm: {
    key: 'pm_amm',
    fireLabel: '$PREDICT pm-AMM',
    waveLabel: 'pm-AMM',
    definition:
      'The Devnet prediction-market program whose market accounts, reserves, swaps, LP positions, and groups are read through the SDK.',
    whereUsed: '$PREDICT On-Chain tab and Reality Ledger',
    example: 'A transaction signature links to Solscan Devnet only after a real submission returns it.',
  },
  l_eff: {
    key: 'l_eff',
    fireLabel: 'L_eff',
    waveLabel: 'Effective liquidity',
    definition:
      'Effective pm-AMM liquidity after applying the program time-decay model to the live market reserves.',
    whereUsed: 'Haircut, LP telemetry, harvester',
    example: 'It is computed from the selected on-chain market and current time, never from a demo reserve.',
  },
  haircut: {
    key: 'haircut',
    fireLabel: 'Round-Trip Haircut',
    waveLabel: 'Round-trip cost',
    definition:
      'A derived estimate of value lost buying and immediately selling a size against the selected live on-chain pool.',
    whereUsed: 'Binary Pools + Fair-Odds Guard',
    example: '$10 / $50 / $250 rows show curve impact and fees at current reserves.',
  },
  fair_odds: {
    key: 'fair_odds',
    fireLabel: 'Fair-Odds Guard',
    waveLabel: 'Reference check',
    definition:
      'A comparison of live pool-implied probability with a user-supplied reference probability. It does not assert executable arbitrage.',
    whereUsed: 'Binary Pools + Fair-Odds Guard',
    example: 'A Gamma reference can initialize the comparison, but the user must verify venue execution separately.',
  },
  mandate_guard: {
    key: 'mandate_guard',
    fireLabel: 'Mandate Guard',
    waveLabel: 'Mandate preflight',
    definition:
      'A deterministic client-side preflight for spend caps, pool TVL, expiry, and haircut. It is not an on-chain delegation policy.',
    whereUsed: 'On-chain order panel',
    example: 'Changing trade parameters revokes a one-time approved exception.',
  },
  resolution_proof: {
    key: 'resolution_proof',
    fireLabel: 'Resolution Proof',
    waveLabel: 'Evidence packet',
    definition:
      'A SHA-256 evidence packet over the live market PDA, slot, pool-implied YES probability, and observation. Only the resolver can settle on-chain.',
    whereUsed: 'Reality Ledger and Evidence Resolver',
    example: 'The recent-proof list is in-memory; the digest is not itself posted on-chain.',
  },
  devnet_burner: {
    key: 'devnet_burner',
    fireLabel: 'Devnet Burner',
    waveLabel: 'Local Devnet wallet',
    definition:
      'A real locally generated Solana keypair stored in this browser so judges can sign Devnet transactions without installing a wallet. It must never hold real funds.',
    whereUsed: '$PREDICT On-Chain signer controls',
    example: 'The faucet supplies Devnet SOL and test mUSDC. Balances are read from RPC.',
  },
};

export const ALL_TERM_KEYS = Object.keys(TERMS_REGISTRY) as TermKey[];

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