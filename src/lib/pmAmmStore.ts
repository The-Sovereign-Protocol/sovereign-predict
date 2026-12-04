/**
 * Shared pm-AMM store
 *
 * Keeps the on-chain arena, the unified order ticket, the opportunity radar and
 * the portfolio dashboard in sync without prop drilling or a global state lib.
 * - Ledger of Devnet actions (persisted, so the portfolio survives a reload)
 * - Latest decoded pool snapshot (in-memory for the current session)
 * - Currently selected pool PDA
 */

import type { DecodedMarketState } from './pmAmmHelpers';

const LEDGER_KEY = 'tsp-pmamm-ledger-v1';
const LEDGER_EVENT = 'sp:pmamm-ledger';
const POOLS_EVENT = 'sp:pmamm-pools';

export type PmAmmLedgerKind = 'swap' | 'lp' | 'create' | 'claim' | 'sim';

export interface PmAmmLedgerEntry {
  id: string;
  ts: string;
  kind: PmAmmLedgerKind;
  label: string;
  detail?: string;
  sig?: string;
  marketName?: string;
  /** Market account address (PDA) for create/swap rows, so the row is checkable. */
  marketPda?: string;
  /** On-chain market number, shown as `ID #123`. */
  marketId?: number;
  notionalUsd?: number;
  simulated?: boolean;
}

export function loadPmAmmLedger(): PmAmmLedgerEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LEDGER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PmAmmLedgerEntry[];
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function appendPmAmmLedger(
  entry: Omit<PmAmmLedgerEntry, 'id' | 'ts'> & { ts?: string }
): PmAmmLedgerEntry | null {
  if (typeof window === 'undefined') return null;
  const full: PmAmmLedgerEntry = {
    ...entry,
    id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: entry.ts ?? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
  try {
    const next = [full, ...loadPmAmmLedger()].slice(0, 40);
    localStorage.setItem(LEDGER_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(LEDGER_EVENT));
  } catch {
    // storage full / private mode — the UI still updates from local state
  }
  return full;
}

export function subscribePmAmmLedger(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onLocal = () => cb();
  const onStorage = (e: StorageEvent) => {
    if (e.key === LEDGER_KEY) cb();
  };
  window.addEventListener(LEDGER_EVENT, onLocal);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(LEDGER_EVENT, onLocal);
    window.removeEventListener('storage', onStorage);
  };
}

/* ------------------------------------------------------------------ *
 * Pool snapshot
 * ------------------------------------------------------------------ */

let poolSnapshot: DecodedMarketState[] = [];
let selectedPoolPda: string | null = null;
let poolsFetchedAt = 0;
let inflight: Promise<DecodedMarketState[]> | null = null;

export function publishPmAmmPools(pools: DecodedMarketState[]): void {
  poolSnapshot = pools;
  poolsFetchedAt = Date.now();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POOLS_EVENT));
  }
}

export function loadPmAmmPools(): DecodedMarketState[] {
  return poolSnapshot;
}

export function pmAmmPoolsFetchedAt(): number {
  return poolsFetchedAt;
}

export function publishSelectedPool(pda: string | null): void {
  selectedPoolPda = pda;
}

export function loadSelectedPool(): string | null {
  return selectedPoolPda;
}

export function resolvePmAmmPool(): DecodedMarketState | null {
  if (poolSnapshot.length === 0) return null;
  if (selectedPoolPda) {
    const selected = poolSnapshot.find((p) => p.publicKey === selectedPoolPda);
    if (selected) return selected;
  }
  return (
    poolSnapshot.find((p) => !p.resolved && !p.isExpired && p.poolValueUsdc > 0) ??
    poolSnapshot[0] ??
    null
  );
}

export function subscribePmAmmPools(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(POOLS_EVENT, cb);
  return () => window.removeEventListener(POOLS_EVENT, cb);
}

async function fetchDevnetPools(): Promise<DecodedMarketState[]> {
  if (typeof window === 'undefined') return [];
  // Dynamic imports keep the heavy Solana SDK out of the streaming radar chunk
  const [{ Connection }, { PmAmmClient }, helpers] = await Promise.all([
    import('@solana/web3.js'),
    import('@pm-amm/sdk'),
    import('./pmAmmHelpers'),
  ]);
  const connection = new Connection(`${window.location.origin}/api/rpc?cluster=devnet`, 'confirmed');
  const readOnly = PmAmmClient.readOnly(
    connection,
    helpers.PM_AMM_PROGRAM_ID,
    helpers.PM_AMM_DEVNET_MUSDC_MINT
  );
  const list = await readOnly.fetchAllMarkets(helpers.PM_AMM_MARKET_DATA_SIZE);
  const nowSecs = Math.floor(Date.now() / 1000);
  return list.map((item) =>
    helpers.decodeMarketAccount(item.publicKey, item.account, nowSecs)
  );
}

/** Cached read-only pool scan (12s TTL) used by the opportunity radar. */
export async function fetchPmAmmPools(force = false): Promise<DecodedMarketState[]> {
  if (typeof window === 'undefined') return [];
  if (!force && poolSnapshot.length > 0 && Date.now() - poolsFetchedAt < 12_000) {
    return poolSnapshot;
  }
  if (inflight) return inflight;

  inflight = Promise.race([
    fetchDevnetPools(),
    new Promise<DecodedMarketState[]>((resolve) => setTimeout(() => resolve([]), 9000)),
  ])
    .then((pools) => {
      if (pools.length > 0) publishPmAmmPools(pools);
      return pools;
    })
    .catch(() => [])
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
