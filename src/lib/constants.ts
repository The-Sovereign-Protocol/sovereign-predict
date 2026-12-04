export const SOVEREIGN_PREDICT_URL = 'https://sovereign-predict.vercel.app';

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