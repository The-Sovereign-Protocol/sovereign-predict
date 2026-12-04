import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { AnchorProvider } from '@anchor-lang/core';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import bs58 from 'bs58';
import { PmAmmClient } from '@pm-amm/sdk';
import { PM_AMM_DEVNET_MUSDC_MINT, PM_AMM_PROGRAM_ID } from './pmAmmHelpers';
import { loadDemoKeypair } from './demoWallet';

const BURNER_STORAGE_KEY = 'tsp-pmamm-devnet-burner-v1';

export interface BurnerBalances {
  sol: number;
  mUsdc: number;
}

export function getOrCreateBurnerKeypair(): Keypair {
  if (typeof window === 'undefined') {
    return Keypair.generate();
  }
  try {
    const saved = localStorage.getItem(BURNER_STORAGE_KEY);
    if (saved) {
      const secret = bs58.decode(saved);
      if (secret.length === 64) {
        return Keypair.fromSecretKey(secret);
      }
    }
  } catch {
    // regenerate if corrupt
  }
  const kp = Keypair.generate();
  try {
    localStorage.setItem(BURNER_STORAGE_KEY, bs58.encode(kp.secretKey));
  } catch {
    // ignore storage limits
  }
  return kp;
}

/**
 * The keypair that actually signs devnet trades.
 *
 * `getOrCreateBurnerKeypair` only knows localStorage, so a browser that never
 * opened the chooser invented a *different* random key here — the wallet shown
 * in Portfolio (the prefilled Hackathon wallet) was not the wallet trading.
 * This resolves through the shared demo-wallet loader instead, which prefers
 * `DEMO_WALLET_SECRET_KEY` from the server and persists it for the sync calls.
 */
export async function resolveTradingKeypair(): Promise<Keypair> {
  const { keypair } = await resolveTradingSigner();
  return keypair;
}

export interface TradingSigner {
  keypair: Keypair;
  /** `server-key` = the prefilled Hackathon wallet. `local-key`/`fresh` = a throwaway burner. */
  source: 'server-key' | 'local-key' | 'fresh';
}

/** Same resolution as `resolveTradingKeypair`, but tells the UI where the key came from. */
export async function resolveTradingSigner(): Promise<TradingSigner> {
  try {
    const { keypair, source } = await loadDemoKeypair();
    if (typeof window !== 'undefined') {
      try {
        const encoded = bs58.encode(keypair.secretKey);
        const previous = window.localStorage.getItem(BURNER_STORAGE_KEY);
        if (previous && previous !== encoded) {
          window.localStorage.setItem('sp-burner-legacy-v1', previous);
        }
        window.localStorage.setItem(BURNER_STORAGE_KEY, encoded);
      } catch {
        // storage blocked — the returned keypair is still correct for this call
      }
    }
    return { keypair, source };
  } catch {
    return { keypair: getOrCreateBurnerKeypair(), source: 'local-key' };
  }
}

export function resetBurnerKeypair(): Keypair {
  const kp = Keypair.generate();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(BURNER_STORAGE_KEY, bs58.encode(kp.secretKey));
    } catch {
      // ignore
    }
  }
  return kp;
}

export function createKeypairClient(connection: Connection, keypair: Keypair): PmAmmClient {
  const walletAdapter = {
    publicKey: keypair.publicKey,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => {
      if (tx instanceof VersionedTransaction) {
        tx.sign([keypair]);
      } else {
        tx.partialSign(keypair);
      }
      return tx;
    },
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> => {
      for (const tx of txs) {
        if (tx instanceof VersionedTransaction) {
          tx.sign([keypair]);
        } else {
          tx.partialSign(keypair);
        }
      }
      return txs;
    },
  };

  const provider = new AnchorProvider(connection, walletAdapter as unknown as ConstructorParameters<typeof AnchorProvider>[1], {
    commitment: 'confirmed',
    preflightCommitment: 'confirmed',
  });

  return PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
}

export async function fetchBurnerBalances(
  connection: Connection,
  owner: PublicKey
): Promise<BurnerBalances> {
  const ata = getAssociatedTokenAddressSync(PM_AMM_DEVNET_MUSDC_MINT, owner);
  const [lamports, tokenResp] = await Promise.all([
    connection.getBalance(owner, 'confirmed').catch(() => 0),
    connection.getTokenAccountBalance(ata, 'confirmed').catch(() => null),
  ]);
  const mUsdc = tokenResp?.value?.uiAmount ?? 0;
  return {
    sol: lamports / LAMPORTS_PER_SOL,
    mUsdc,
  };
}

/**
 * Zero-dead-end gas top-up: if the ephemeral burner has no Devnet SOL we try a
 * direct RPC airdrop (proxied through /api/rpc) before ever asking the judge to
 * leave the app for an external faucet.
 */
export async function ensureDevnetSol(
  connection: Connection,
  owner: PublicKey,
  minSol = 0.004
): Promise<{ ok: boolean; sol: number; attempted: boolean; error?: string }> {
  const readSol = async () =>
    (await connection.getBalance(owner, 'confirmed').catch(() => 0)) / LAMPORTS_PER_SOL;

  const before = await readSol();
  if (before >= minSol) return { ok: true, sol: before, attempted: false };

  try {
    const signature = await connection.requestAirdrop(
      owner,
      Math.round(Math.max(0.02, minSol * 4) * LAMPORTS_PER_SOL)
    );
    await Promise.race([
      connection.confirmTransaction(signature, 'confirmed'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('airdrop timeout')), 7000)),
    ]);
    const after = await readSol();
    return {
      ok: after >= minSol,
      sol: after,
      attempted: true,
      error: after >= minSol ? undefined : 'Airdrop confirmed but balance has not landed yet',
    };
  } catch (err) {
    return {
      ok: false,
      sol: before,
      attempted: true,
      error: err instanceof Error ? err.message : 'Devnet airdrop rejected',
    };
  }
}

export async function requestDevnetFaucet(walletPubkey: string): Promise<{
  ok: boolean;
  amount?: number;
  sol?: number;
  signature?: string;
  error?: string;
}> {
  const res = await fetch('/api/pm-amm/faucet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet: walletPubkey }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    amount?: number;
    sol?: number;
    signature?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && data.ok !== false),
    amount: data.amount,
    sol: data.sol,
    signature: data.signature,
    error: data.error,
  };
}
