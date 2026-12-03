export type OgTier = 'NONE' | 'SCOUT' | 'GENESIS_OG';

export interface OgPassStatus {
  wallet: string | null;
  tier: OgTier;
  cumulativeSol: number;
  metaplexCoreAssetId: string | null;
  signedVerified: boolean;
  previewUnlocked: boolean; // Hackathon judge preview toggle
  unlockedFeatures: string[];
  complianceCopy: string;
}

export const GENESIS_OG_MIN_SOL = 5.0;
export const SCOUT_MIN_SOL = 1.0;

export const OG_UTILITY_FEATURES = [
  'Shock Test Pre-Trade Simulator',
  'Alpha Confluence Priority Signal',
  'Instant Telegram Smart Alert Push',
  'Full Order Book Depth Ladder',
];

export const OG_COMPLIANCE_NOTE =
  'Access pass / utility only. Grants access to analytical tools inside Sovereign Protocol; no promise of profit, revenue share, or token distribution.';

export function hasOgAccess(status: OgPassStatus): boolean {
  return (
    status.previewUnlocked ||
    (status.signedVerified && (status.tier === 'GENESIS_OG' || status.metaplexCoreAssetId !== null))
  );
}

export function buildOgSignChallenge(wallet: string): string {
  return `Sovereign Protocol OG Pass Utility Check\nWallet: ${wallet}\nPurpose: Verify access pass ownership (no transaction or transfer).\nTimestamp: ${new Date().toISOString().slice(0, 13)}`;
}
