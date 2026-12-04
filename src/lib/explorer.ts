/** Explorer deep links, so every "confirmed" claim in the UI is checkable. */

export type TxCluster = 'devnet' | 'mainnet-beta';

export function solscanTx(signature: string, cluster: TxCluster = 'devnet'): string {
  const query = cluster === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/tx/${encodeURIComponent(signature)}${query}`;
}

export function solscanAccount(address: string, cluster: TxCluster = 'devnet'): string {
  const query = cluster === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/account/${encodeURIComponent(address)}${query}`;
}

/** `5Kd3…9xQp` — enough to eyeball, not enough to wrap. */
export function shortSignature(signature: string): string {
  if (signature.length <= 12) return signature;
  return `${signature.slice(0, 6)}…${signature.slice(-6)}`;
}
