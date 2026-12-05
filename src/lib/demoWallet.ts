'use client';

import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

/**
 * Shared with `pmAmmBurner.ts` on purpose: the Hackathon Wallet and the pm-AMM
 * arena burner must be the *same* keypair, otherwise a judge funds one wallet
 * and trades from the other.
 */
const STORAGE_KEY = 'tsp-pmamm-devnet-burner-v1';
const CACHE_KEY = 'sp-hackathon-wallet-secret-v1';

export interface DemoWalletInfo {
  enabled: boolean;
  publicKey: string | null;
  source: 'server-key' | 'local-key' | 'fresh';
}

function decodeSecret(raw: string): Keypair | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    // Accept base58 (Phantom "show private key") or a JSON byte array.
    if (value.startsWith('[')) {
      const arr = JSON.parse(value) as number[];
      if (Array.isArray(arr) && arr.length === 64) return Keypair.fromSecretKey(Uint8Array.from(arr));
      return null;
    }
    const bytes = bs58.decode(value);
    if (bytes.length === 64) return Keypair.fromSecretKey(bytes);
    return null;
  } catch {
    return null;
  }
}

function readStored(): Keypair | null {
  if (typeof window === 'undefined') return null;
  for (const key of [STORAGE_KEY, CACHE_KEY]) {
    try {
      const saved = window.localStorage.getItem(key);
      if (!saved) continue;
      const kp = decodeSecret(saved);
      if (kp) return kp;
    } catch {
      // ignore corrupt entry
    }
  }
  return null;
}

function persist(kp: Keypair) {
  if (typeof window === 'undefined') return;
  const encoded = bs58.encode(kp.secretKey);
  for (const key of [STORAGE_KEY, CACHE_KEY]) {
    try {
      window.localStorage.setItem(key, encoded);
    } catch {
      // storage full / private mode — the session still works
    }
  }
}

/** Import a user-supplied devnet key (base58 or JSON array). */
export function importDemoKeypair(raw: string): Keypair | null {
  const kp = decodeSecret(raw);
  if (!kp) return null;
  persist(kp);
  return kp;
}

export function forgetDemoWallet() {
  if (typeof window === 'undefined') return;
  for (const key of [STORAGE_KEY, CACHE_KEY]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}

/**
 * Resolution order:
 *  1. `DEMO_WALLET_SECRET_KEY` on the server (the prefilled, funded hacking wallet)
 *  2. a keypair this browser already used
 *  3. a brand-new one (the app can still top it up from the Devnet faucet)
 */
const JUDGE_TOKEN_KEY = 'sp-judge-token';
/** Remembers whether the cached keypair came from the server, so a locked
 * browser cannot keep signing with a Hackathon key it was given earlier. */
const SOURCE_KEY = 'sp-demo-source-v1';

/** Reads ?judge=… once, remembers it for the tab, and forwards it to the API. */
function judgeToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('judge');
    if (fromUrl) window.sessionStorage.setItem(JUDGE_TOKEN_KEY, fromUrl);
    return fromUrl ?? window.sessionStorage.getItem(JUDGE_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

/** True when the server refuses to hand out the demo key without a password. */
export async function demoWalletLocked(): Promise<boolean> {
  try {
    const res = await fetch('/api/demo/wallet', { cache: 'no-store' });
    return res.status === 403;
  } catch {
    return false;
  }
}

/**
 * Judge/hackathon passphrase. The check happens on the server, so the pass is
 * required to obtain the signing key at all — it is not a client-side curtain.
 */
export async function unlockDemoWallet(password: string): Promise<boolean> {
  const pw = password.trim();
  if (!pw) return false;
  try {
    const res = await fetch(`/api/demo/wallet?t=${encodeURIComponent(pw)}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { enabled?: boolean; secretKey?: string };
    if (!data.enabled || !data.secretKey) return false;
    const kp = decodeSecret(data.secretKey);
    if (!kp) return false;
    try {
      window.sessionStorage.setItem(JUDGE_TOKEN_KEY, pw);
    } catch {
      // private mode — the caller falls back to a local burner
    }
    persist(kp);
    try {
      window.localStorage.setItem(SOURCE_KEY, 'server');
    } catch {
      // ignore
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadDemoKeypair(): Promise<{ keypair: Keypair; source: DemoWalletInfo['source'] }> {
  try {
    const token = judgeToken();
    const res = await fetch(`/api/demo/wallet${token ? `?t=${encodeURIComponent(token)}` : ''}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { enabled?: boolean; secretKey?: string };
      if (data.enabled && data.secretKey) {
        const kp = decodeSecret(data.secretKey);
        if (kp) {
          persist(kp);
          try {
            window.localStorage.setItem(SOURCE_KEY, 'server');
          } catch {
            // ignore
          }
          return { keypair: kp, source: 'server-key' };
        }
      }
    }
  } catch {
    // offline / route disabled — fall through to local key
  }

  // Reached when the server refused (locked) or was unreachable. If the cached
  // key is the server's Hackathon key, drop it: without the passphrase it must
  // not keep signing, and it must not be left sitting in localStorage.
  let cachedFromServer = false;
  try {
    cachedFromServer = window.localStorage.getItem(SOURCE_KEY) === 'server';
  } catch {
    cachedFromServer = false;
  }
  if (cachedFromServer) {
    forgetDemoWallet();
    try {
      window.localStorage.removeItem(SOURCE_KEY);
    } catch {
      // ignore
    }
    const fresh = Keypair.generate();
    persist(fresh);
    return { keypair: fresh, source: 'fresh' };
  }

  const stored = readStored();
  if (stored) return { keypair: stored, source: 'local-key' };

  const fresh = Keypair.generate();
  persist(fresh);
  return { keypair: fresh, source: 'fresh' };
}

/** Peek at the identity without generating one (used for labels/badges). */
export function peekDemoPublicKey(): string | null {
  return readStored()?.publicKey.toBase58() ?? null;
}
