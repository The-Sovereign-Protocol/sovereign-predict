'use client';

import { AlertTriangle, Droplets, Fuel, FlaskConical, Radio } from 'lucide-react';

export type TradeMode =
  | { kind: 'paper' }
  | { kind: 'devnet'; address: string }
  | { kind: 'burner'; address: string }
  | { kind: 'wallet'; address: string }
  | { kind: 'blocked'; address: string; reason: 'gas' | 'musdc' };

export interface TradeModeInput {
  paperMode: boolean;
  signerMode: 'burner' | 'adapter';
  /** Where the local keypair came from — `server-key` is the prefilled Hackathon wallet. */
  signerSource: 'server-key' | 'local-key' | 'fresh' | null;
  address: string | null;
  sol: number;
  mUsdc: number;
}

export function deriveTradeMode({
  paperMode,
  signerMode,
  signerSource,
  address,
  sol,
  mUsdc,
}: TradeModeInput): TradeMode {
  if (paperMode) return { kind: 'paper' };
  if (!address) return { kind: 'burner', address: '—' };
  if (signerMode === 'adapter') {
    if (sol < 0.002) return { kind: 'blocked', address, reason: 'gas' };
    if (mUsdc <= 0) return { kind: 'blocked', address, reason: 'musdc' };
    return { kind: 'wallet', address };
  }
  if (signerSource !== 'server-key') return { kind: 'burner', address };
  if (sol < 0.002) return { kind: 'blocked', address, reason: 'gas' };
  if (mUsdc <= 0) return { kind: 'blocked', address, reason: 'musdc' };
  return { kind: 'devnet', address };
}

const short = (a: string) => (a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

/**
 * One always-visible pill that says exactly which mode the next trade will run
 * in. "Burner", "paper" and "devnet" all looked identical before, which is how
 * a trade could silently land off-chain.
 */
export function TradeModeBadge({ mode, className = '' }: { mode: TradeMode; className?: string }) {
  const base =
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider';

  if (mode.kind === 'paper') {
    return (
      <span
        className={`${base} border-[#00F0FF]/50 bg-[#00F0FF]/10 text-[#00F0FF] ${className}`}
        title="Paper mode: swaps are simulated in the browser, nothing is signed."
      >
        <FlaskConical className="h-3 w-3" /> Paper mode · simulated
      </span>
    );
  }

  if (mode.kind === 'devnet') {
    return (
      <span
        className={`${base} border-[#14F195]/50 bg-[#14F195]/10 text-[#14F195] ${className}`}
        title={`On-chain devnet swaps signed by the Hackathon wallet ${mode.address}`}
      >
        <Radio className="h-3 w-3" /> Devnet · {short(mode.address)}
      </span>
    );
  }

  if (mode.kind === 'wallet') {
    return (
      <span
        className={`${base} border-[#14F195]/50 bg-[#14F195]/10 text-[#14F195] ${className}`}
        title={`On-chain devnet swaps signed by your connected wallet ${mode.address}`}
      >
        <Radio className="h-3 w-3" /> Devnet · wallet {short(mode.address)}
      </span>
    );
  }

  if (mode.kind === 'burner') {
    return (
      <span
        className={`${base} border-amber-400/50 bg-amber-400/10 text-amber-300 ${className}`}
        title="Local throwaway keypair — not the funded Hackathon wallet. Claim mUSDC to this address or switch to the Hackathon wallet."
      >
        <AlertTriangle className="h-3 w-3" /> Burner mode · {short(mode.address)}
      </span>
    );
  }

  const isGas = mode.reason === 'gas';
  return (
    <span
      className={`${base} border-rose-400/50 bg-rose-500/10 text-rose-200 ${className}`}
      title={
        isGas
          ? `Devnet wallet ${mode.address} has no SOL to pay the network fee.`
          : `Devnet wallet ${mode.address} holds 0 mUSDC — the pool token.`
      }
    >
      {isGas ? <Fuel className="h-3 w-3" /> : <Droplets className="h-3 w-3" />}
      {isGas ? 'No SOL · on-chain blocked' : 'No mUSDC · on-chain blocked'}
    </span>
  );
}

export const HACKATHON_WALLET = 'GwqqhwGbLfJSZkaYdGhLtqWKaYEfqs6BFQZrGLmP5qW3';
