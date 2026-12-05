/** Shared position / record shapes used by the ticket, portfolio and alerts. */

export interface BinaryPosition {
  id: string;
  marketId: string;
  question: string;
  side: 'YES' | 'NO';
  shares: number;
  avgPrice: number;
  costUsd: number;
  openedAt: string;
  status: 'OPEN' | 'CLOSED';
  realizedPnlUsd?: number;
  closeReason?: string;
}

export interface TradeRecordEntry {
  id: string;
  timestamp: string;
  engine: 'Mindshare Perp' | 'Binary LMSR' | 'pm-AMM Devnet';
  asset: string;
  action: string;
  amountUsd: number;
  fillLabel: string;
  pnlUsd?: number;
  /** Present only for trades that actually landed on-chain. */
  signature?: string;
  cluster?: 'devnet' | 'mainnet-beta';
}
