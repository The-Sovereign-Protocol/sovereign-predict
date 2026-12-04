import type { Connection } from '@solana/web3.js';

/**
 * A signature hidden inside a thrown error.
 *
 * web3.js's confirm helper throws
 *   "Transaction was not confirmed in 30.00 seconds. It is unknown if it
 *    succeeded or failed. Check signature <SIG> using the Solana Explorer…"
 * which is *not* a failure — it is an unanswered question. Treating it as one
 * lost the trade record even when the swap had already landed on-chain.
 */
const SIGNATURE_IN_ERROR = /signature\s+([1-9A-HJ-NP-Za-km-z]{64,100})/i;

export function extractSignatureFromError(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const named = message.match(SIGNATURE_IN_ERROR);
  if (named) return named[1];
  const generic = message.match(/\b[1-9A-HJ-NP-Za-km-z]{80,90}\b/);
  return generic ? generic[0] : null;
}

export type TxOutcome = 'success' | 'failed' | 'unknown';

export interface TxOutcomeResult {
  outcome: TxOutcome;
  error?: string;
}

/**
 * Ask the cluster what really happened to a signature. Used when the client-side
 * confirmation timed out, so the UI can stop guessing.
 */
export async function confirmSignatureOutcome(
  connection: Connection,
  signature: string,
  { timeoutMs = 45_000, pollMs = 2_500 }: { timeoutMs?: number; pollMs?: number } = {}
): Promise<TxOutcomeResult> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: true,
      });
      const status = res?.value?.[0];
      if (status) {
        if (status.err) return { outcome: 'failed', error: JSON.stringify(status.err) };
        if (
          status.confirmationStatus === 'confirmed' ||
          status.confirmationStatus === 'finalized' ||
          status.confirmations === null
        ) {
          return { outcome: 'success' };
        }
      }
    } catch {
      // RPC hiccup — keep polling until the deadline
    }
    if (Date.now() >= deadline) return { outcome: 'unknown' };
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/**
 * Only call something a gas problem when it actually is one. The old test was
 * /SOL/i, which matched the word "Solana" inside an explorer hint and titled a
 * timeout popup "Not enough SOL to pay the devnet fee".
 */
export function isGasIssue(message: string): boolean {
  return /airdrop|insufficient lamports|not enough sol|no devnet sol|gas top-up|fee payer/i.test(
    message
  );
}

export function isMusdcIssue(message: string): boolean {
  return /musdc|no token|token account|insufficient funds.*token/i.test(message);
}
