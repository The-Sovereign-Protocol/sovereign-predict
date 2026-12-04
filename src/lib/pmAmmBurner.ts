import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { AnchorProvider } from '@anchor-lang/core';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import bs58 from 'bs58';
import { PmAmmClient } from '@pm-amm/sdk';
import { PM_AMM_DEVNET_MUSDC_MINT, PM_AMM_PROGRAM_ID } from './pmAmmHelpers';

const BURNER_STORAGE_KEY = 'tsp-pmamm-devnet-burner-v1';

export interface BurnerBalances {
  sol: number | null;
  mUsdc: number | null;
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
    connection.getBalance(owner, 'confirmed'),
    connection.getTokenAccountBalance(ata, 'confirmed').catch(() => null),
  ]);
  return {
    sol: lamports / LAMPORTS_PER_SOL,
    mUsdc: tokenResp?.value?.uiAmount ?? 0,
  };
}

export async function requestDevnetFaucet(
  walletPubkey: string,
  role: 'player' | 'builder' = 'player'
): Promise<{
  ok: boolean;
  amount?: number;
  sol?: number;
  signature?: string;
  error?: string;
}> {
  const res = await fetch('/api/pm-amm/faucet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet: walletPubkey, role }),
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
