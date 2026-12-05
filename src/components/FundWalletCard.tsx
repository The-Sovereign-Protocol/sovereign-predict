'use client';

import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { Check, Copy, Droplets, ExternalLink, RefreshCw } from 'lucide-react';
import { useToast } from './ToastProvider';

/** Devnet mUSDC used by the $PREDICT pm-AMM pools. */
const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch('/api/rpc?cluster=devnet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { result?: unknown };
  return json.result ?? null;
}

async function fetchDevnetMusdc(address: string): Promise<number | null> {
  try {
    const ata = getAssociatedTokenAddressSync(MUSDC_MINT, new PublicKey(address)).toBase58();
    const result = (await rpc('getTokenAccountBalance', [ata, { commitment: 'confirmed' }])) as
      | { value?: { uiAmount?: number } }
      | null;
    if (!result?.value) return 0;
    return typeof result.value.uiAmount === 'number' ? result.value.uiAmount : 0;
  } catch {
    return null;
  }
}

async function fetchDevnetSol(address: string): Promise<number | null> {
  try {
    const res = await fetch('/api/rpc?cluster=devnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getBalance',
        params: [address, { commitment: 'confirmed' }],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: { value?: number };
      error?: unknown;
    };
    const lamports = json.result?.value;
    if (typeof lamports !== 'number') return null;
    return lamports / 1_000_000_000;
  } catch {
    return null;
  }
}

/**
 * The wallet a judge/you will actually trade from, with a QR so it can be
 * topped up from a phone without copy-pasting a base58 address.
 *
 * Shows the connected wallet when there is one; otherwise the prefilled
 * Hackathon wallet from `/api/demo/wallet`.
 */
export function FundWalletCard() {
  const { publicKey, connected, wallet } = useWallet();
  const [fallback, setFallback] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sol, setSol] = useState<number | null>(null);
  const [musdc, setMusdc] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const toast = useToast();

  const address = publicKey?.toBase58() ?? fallback;

  useEffect(() => {
    if (connected && publicKey) return;
    let cancelled = false;
    fetch('/api/demo/wallet', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: { publicKey?: string | null; secretKey?: string }) => {
        if (cancelled) return;
        if (data.publicKey) setFallback(data.publicKey);
        else if (data.secretKey) setFallback(null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connected, publicKey]);

  useEffect(() => {
    if (!address) {
      setQr(null);
      return;
    }
    let cancelled = false;
    import('qrcode')
      .then((mod) =>
        mod.toDataURL(`solana:${address}`, {
          margin: 1,
          width: 220,
          color: { dark: '#07070D', light: '#FFFFFF' },
        })
      )
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  const refresh = useCallback(async () => {
    if (!address) return;
    setRefreshing(true);
    const [nextSol, nextMusdc] = await Promise.all([
      fetchDevnetSol(address),
      fetchDevnetMusdc(address),
    ]);
    setSol(nextSol);
    setMusdc(nextMusdc);
    setRefreshing(false);
  }, [address]);

  const claimMusdc = useCallback(async () => {
    if (!address) return;
    setClaiming(true);
    const pending = toast.pending('Requesting devnet mUSDC…', 'pm-AMM faucet');
    try {
      const res = await fetch('/api/pm-amm/faucet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet: address }),
      });
      const data = (await res.json()) as { ok?: boolean; amount?: number; error?: string };
      if (data.ok) {
        toast.settle(
          pending,
          'success',
          `${data.amount ?? 1000} mUSDC credited`,
          'Spendable in the pm-AMM ticket right away.'
        );
      } else {
        toast.settle(
          pending,
          'error',
          'mUSDC faucet refused',
          (data.error ?? `HTTP ${res.status}`).slice(0, 110)
        );
      }
      await refresh();
    } catch (err) {
      toast.settle(
        pending,
        'error',
        'mUSDC faucet unreachable',
        err instanceof Error ? err.message.slice(0, 110) : 'Network error'
      );
    } finally {
      setClaiming(false);
    }
  }, [address, refresh, toast]);

  useEffect(() => {
    if (!address) return;
    setSol(null);
    setMusdc(null);
    void refresh();
    const timer = setInterval(() => void refresh(), 45_000);
    return () => clearInterval(timer);
  }, [address, refresh]);

  if (!address) return null;

  const short = `${address.slice(0, 4)}…${address.slice(-4)}`;
  const source = connected
    ? `${wallet?.adapter.name ?? 'Wallet'} · connected`
    : 'Hackathon Wallet · prefilled';

  return (
    <div className="glass-card rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white">Fund this wallet</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
            {source} — scan the QR to top it up with Devnet SOL.
          </p>
        </div>
        <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-amber-300">
          Devnet only
        </span>
      </div>

      <div className="mt-3 flex items-start gap-3">
        {qr ? (
          <img
            src={qr}
            alt={`QR code for ${address}`}
            className="h-[104px] w-[104px] shrink-0 rounded-xl border border-white/15 bg-white p-1"
          />
        ) : (
          <div className="h-[104px] w-[104px] shrink-0 animate-pulse rounded-xl border border-white/10 bg-white/5" />
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <div className="rounded-xl border border-white/10 bg-black/30 px-2.5 py-2">
            <span className="block font-mono text-[9px] uppercase tracking-wide text-slate-500">
              Address
            </span>
            <span className="sp-break block font-mono text-[11px] text-white">{address}</span>
            <span className="mt-0.5 block font-mono text-[9px] text-slate-500">{short}</span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-[11px]">
            <span className="text-slate-400">Devnet SOL</span>
            <span className="flex items-center gap-1.5 font-bold text-white">
              {sol === null ? '—' : sol.toFixed(4)}
              <button
                type="button"
                onClick={() => void refresh()}
                aria-label="Refresh balance"
                className="rounded p-0.5 text-slate-400 active:scale-95"
              >
                <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-[11px]">
            <span className="text-slate-400">mUSDC</span>
            <span className="font-bold text-white">
              {musdc === null ? '—' : musdc.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(address);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                } catch {
                  // clipboard blocked
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 font-mono text-[10px] font-bold text-white active:scale-95"
            >
              {copied ? <Check className="h-3 w-3 text-[#14F195]" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <a
              href={`https://faucet.solana.com/?address=${address}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-[#14F195]/40 bg-[#14F195]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#14F195] active:scale-95"
            >
              <Droplets className="h-3 w-3" /> Faucet
              <ExternalLink className="h-2.5 w-2.5 opacity-70" />
            </a>
            <button
              type="button"
              onClick={() => void claimMusdc()}
              disabled={claiming}
              className="inline-flex items-center gap-1 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#00F0FF] active:scale-95 disabled:opacity-50"
            >
              <Droplets className={`h-3 w-3 ${claiming ? 'animate-pulse' : ''}`} />
              {claiming ? 'Claiming…' : 'Claim 1k mUSDC'}
            </button>
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-[9.5px] leading-snug text-slate-500">
        Both the Hackathon Wallet and the pm-AMM arena use this same keypair, so one top-up covers
        every demo trade. Never send mainnet funds here — the key ships to the browser so judges can
        sign without an install.
      </p>
    </div>
  );
}
