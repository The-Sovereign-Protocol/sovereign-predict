'use client';

import { useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Check, Copy, ExternalLink, Loader2, ShieldCheck, Smartphone, X } from 'lucide-react';
import { HACKATHON_WALLET_NAME } from '@/lib/hackathonWalletAdapter';

interface WalletChooserProps {
  open: boolean;
  onClose: () => void;
}

type WalletId = 'hackathon' | 'phantom' | 'solflare' | 'trust' | 'tokenpocket';

interface WalletOption {
  id: WalletId;
  label: string;
  hint: string;
  adapterName?: string;
  glyph: string;
  installUrl?: string;
  deeplink?: (appUrl: string) => string;
}

const OPTIONS: WalletOption[] = [
  {
    id: 'hackathon',
    label: 'Hackathon Wallet',
    hint: 'No extension · prefilled Devnet demo key · signs on this device',
    adapterName: HACKATHON_WALLET_NAME,
    glyph: '⚡',
  },
  {
    id: 'phantom',
    label: 'Phantom',
    hint: 'Most common Solana wallet',
    adapterName: 'Phantom',
    glyph: '👻',
    installUrl: 'https://phantom.app/download',
    deeplink: (appUrl) =>
      `https://phantom.app/ul/browse/${encodeURIComponent(appUrl)}?ref=${encodeURIComponent(appUrl)}`,
  },
  {
    id: 'solflare',
    label: 'Solflare',
    hint: 'Mobile app + extension',
    adapterName: 'Solflare',
    glyph: '🔥',
    installUrl: 'https://solflare.com/download',
    deeplink: (appUrl) =>
      `https://solflare.com/ul/v1/browse/${encodeURIComponent(appUrl)}?ref=${encodeURIComponent(appUrl)}`,
  },
  {
    id: 'trust',
    label: 'Trust Wallet',
    hint: 'Supports Solana',
    adapterName: 'Trust',
    glyph: '🛡️',
    installUrl: 'https://trustwallet.com/download',
    deeplink: (appUrl) =>
      `https://link.trustwallet.com/open_url?coin_id=501&url=${encodeURIComponent(appUrl)}`,
  },
  {
    id: 'tokenpocket',
    label: 'TokenPocket',
    hint: 'Supports Solana',
    adapterName: 'TokenPocket',
    glyph: '💎',
    installUrl: 'https://www.tokenpocket.pro/en/download/app',
  },
];

const short = (value: string) => `${value.slice(0, 4)}…${value.slice(-4)}`;

export function WalletChooser({ open, onClose }: WalletChooserProps) {
  const { wallets, publicKey, connected, select, disconnect, wallet } = useWallet();
  const [busy, setBusy] = useState<WalletId | null>(null);
  const [copied, setCopied] = useState(false);

  const isMobile = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
  }, []);

  const readiness = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of wallets) map.set(entry.adapter.name, entry.readyState);
    return map;
  }, [wallets]);

  if (!open) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';

  const handleSelect = async (option: WalletOption) => {
    if (!option.adapterName) return;
    const state = readiness.get(option.adapterName);

    if (state === 'Installed' || option.id === 'hackathon') {
      setBusy(option.id);
      try {
        select(option.adapterName as never);
        // Give the adapter a beat to hydrate before dismissing the sheet.
        await new Promise((resolve) => setTimeout(resolve, 350));
        onClose();
      } finally {
        setBusy(null);
      }
      return;
    }

    // Phone + wallet not injected → open the real app through its universal link.
    if (isMobile && option.deeplink) {
      window.location.href = option.deeplink(appUrl);
      return;
    }

    if (option.installUrl) window.open(option.installUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Connect a wallet">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/75 backdrop-blur-sm" />

      <div className="sp-sheet relative w-full max-w-md rounded-t-3xl border border-white/10 bg-[#0B0A16] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">Connect a wallet</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              {isMobile
                ? 'Tap a wallet to open its app, or use the built-in one — no installs.'
                : 'Pick a browser wallet, or use the built-in Devnet wallet.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet chooser"
            className="rounded-lg border border-white/15 p-1.5 text-slate-300 active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {connected && publicKey && (
          <div className="mb-3 rounded-xl border border-[#14F195]/35 bg-[#14F195]/10 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#14F195]">
                  <Check className="h-3 w-3" /> {wallet?.adapter.name ?? 'Wallet'} connected
                </div>
                <div className="truncate font-mono text-[11px] text-slate-200">{publicKey.toBase58()}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(publicKey.toBase58());
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1400);
                    } catch {
                      // clipboard blocked
                    }
                  }}
                  className="rounded-lg border border-white/15 p-1.5 text-slate-200 active:scale-95"
                  aria-label="Copy wallet address"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#14F195]" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void disconnect();
                    onClose();
                  }}
                  className="rounded-lg border border-rose-400/30 px-2 py-1.5 text-[10px] font-semibold text-rose-200 active:scale-95"
                >
                  Disconnect
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          {OPTIONS.map((option) => {
            const state = option.adapterName ? readiness.get(option.adapterName) : undefined;
            const installed = state === 'Installed';
            const isActive = connected && wallet?.adapter.name === option.adapterName;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => void handleSelect(option)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.99] ${
                  option.id === 'hackathon'
                    ? 'border-[#00F0FF]/45 bg-[#00F0FF]/10'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                }`}
              >
                <span className="text-lg leading-none" aria-hidden="true">
                  {option.glyph}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-white">
                    {option.label}
                    {installed && (
                      <span className="rounded-full bg-[#14F195]/15 px-1.5 text-[9px] font-semibold text-[#14F195]">ready</span>
                    )}
                    {option.id === 'hackathon' && (
                      <span className="rounded-full bg-[#00F0FF]/15 px-1.5 text-[9px] font-semibold text-[#00F0FF]">demo</span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-slate-400">{option.hint}</span>
                </span>
                <span className="shrink-0 text-slate-400">
                  {busy === option.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isActive ? (
                    <Check className="h-4 w-4 text-[#14F195]" />
                  ) : isMobile && !installed && option.deeplink ? (
                    <Smartphone className="h-4 w-4" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] p-2 text-[10px] leading-snug text-slate-400">
          <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-[#14F195]" />
          Devnet only. The Hackathon Wallet holds test SOL to click through the full flow — never send real funds to it.
        </p>
      </div>
    </div>
  );
}

export { short as shortenAddress };
