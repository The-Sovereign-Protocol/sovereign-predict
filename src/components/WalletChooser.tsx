'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, ShieldCheck, Smartphone, X } from 'lucide-react';
import { HACKATHON_WALLET_NAME } from '@/lib/hackathonWalletAdapter';
import { REOWN_WALLET_NAME } from '@/lib/reownWalletAdapter';
import { isReownConfigured } from '@/lib/reownAppKit';

interface WalletChooserProps {
  open: boolean;
  onClose: () => void;
}

type WalletId =
  | 'hackathon'
  | 'reown'
  | 'mwa'
  | 'phantom'
  | 'solflare'
  | 'trust'
  | 'tokenpocket';

interface WalletOption {
  id: WalletId;
  label: string;
  hint: string;
  adapterName?: string;
  glyph: string;
  installUrl?: string;
  /** Universal link per the wallet's own docs. */
  deeplink?: (appUrl: string) => string;
}

/**
 * Phantom moved its universal links to phantom.com (phantom.app now lands on the
 * marketing page — that was the "it opens the Phantom website" bug).
 * https://docs.phantom.com/phantom-deeplinks/other-methods/browse
 */
const phantomBrowse = (appUrl: string) =>
  `https://phantom.com/ul/browse/${encodeURIComponent(appUrl)}?ref=${encodeURIComponent(appUrl)}`;

const OPTIONS: WalletOption[] = [
  {
    id: 'hackathon',
    label: 'Hackathon Wallet',
    hint: 'No extension · Devnet demo key · signs on this device',
    adapterName: HACKATHON_WALLET_NAME,
    glyph: '⚡',
  },
  {
    id: 'reown',
    label: 'WalletConnect',
    hint: 'Phantom, Solflare, Backpack, 600+ wallets — scan or tap to open',
    adapterName: REOWN_WALLET_NAME,
    glyph: '🔗',
  },
  {
    id: 'mwa',
    label: 'Wallet app on this phone',
    hint: 'Phantom / Solflare via Solana Mobile Wallet Adapter',
    adapterName: 'Mobile Wallet Adapter',
    glyph: '📲',
  },
  {
    id: 'phantom',
    label: 'Phantom',
    hint: 'Opens inside Phantom, signed in',
    adapterName: 'Phantom',
    glyph: '👻',
    installUrl: 'https://phantom.app/download',
    deeplink: phantomBrowse,
  },
  {
    id: 'solflare',
    label: 'Solflare',
    hint: 'Opens inside Solflare, signed in',
    adapterName: 'Solflare',
    glyph: '🔥',
    installUrl: 'https://solflare.com/download',
    deeplink: (appUrl) =>
      `https://solflare.com/ul/v1/browse/${encodeURIComponent(appUrl)}?ref=${encodeURIComponent(appUrl)}`,
  },
  {
    id: 'trust',
    label: 'Trust Wallet',
    hint: 'Solana support built in',
    adapterName: 'Trust',
    glyph: '🛡️',
    installUrl: 'https://trustwallet.com/download',
    deeplink: (appUrl) =>
      `https://link.trustwallet.com/open_url?coin_id=501&url=${encodeURIComponent(appUrl)}`,
  },
  {
    id: 'tokenpocket',
    label: 'TokenPocket',
    hint: 'Solana support built in',
    adapterName: 'TokenPocket',
    glyph: '💎',
    installUrl: 'https://www.tokenpocket.pro/en/download/app',
  },
];

const short = (value: string) => `${value.slice(0, 4)}…${value.slice(-4)}`;

export function WalletChooser({ open, onClose }: WalletChooserProps) {
  const { wallets, publicKey, connected, connecting, select, connect, disconnect, wallet } = useWallet();
  const [busy, setBusy] = useState<WalletId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectedRef = useRef(false);
  const walletRef = useRef(wallet);
  // True only after the user taps a wallet in THIS sheet. Without it, opening
  // the sheet while already connected closed it again 250 ms later.
  const attemptedRef = useRef(false);
  const connectingRef = useRef(false);

  useEffect(() => {
    connectedRef.current = connected;
    connectingRef.current = connecting;
    walletRef.current = wallet;
  }, [connected, connecting, wallet]);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // Escape closes the sheet like every other dialog in the app.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isMobile = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
  }, []);

  const readiness = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of wallets) map.set(entry.adapter.name, entry.readyState);
    return map;
  }, [wallets]);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  // Close only once the provider actually reports a connection.
  useEffect(() => {
    if (connected && open && attemptedRef.current) {
      clearTimer();
      setBusy(null);
      setError(null);
      attemptedRef.current = false;
      const t = setTimeout(onClose, 300);
      return () => clearTimeout(t);
    }
  }, [connected, open, onClose, clearTimer]);

  useEffect(() => {
    if (!open) {
      clearTimer();
      setBusy(null);
      setError(null);
      attemptedRef.current = false;
    }
  }, [open, clearTimer]);

  if (!open) return null;

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';

  const handleSelect = (option: WalletOption) => {
    const state = option.adapterName ? readiness.get(option.adapterName) : undefined;
    const canConnectInPage =
      option.id === 'hackathon' || option.id === 'mwa' || state === 'Installed' || state === 'Loadable';

    setError(null);
    attemptedRef.current = true;

    // WalletConnect owns its own modal (QR + wallet list + deep links), so the
    // sheet gets out of the way and AppKit takes over the screen.
    if (option.id === 'reown' && option.adapterName) {
      select(option.adapterName as never);
      setTimeout(onClose, 350);
      // wallet-adapter only reads the freshly selected wallet on the next
      // render; nudge the connection if nothing happened after a beat.
      setTimeout(() => {
        if (
          walletRef.current?.adapter.name === REOWN_WALLET_NAME &&
          !connectedRef.current &&
          !connectingRef.current
        ) {
          void connect().catch(() => undefined);
        }
      }, 1200);
      return;
    }

    if (canConnectInPage && option.adapterName) {
      setBusy(option.id);
      select(option.adapterName as never);
      // wallet-adapter only auto-connects on some paths; if the provider has not
      // started after a beat, drive the (now selected) adapter ourselves.
      setTimeout(() => {
        if (!connectedRef.current && !connectingRef.current && option.adapterName === 'Hackathon Wallet') {
          void connect().catch(() => undefined);
        } else if (!connectedRef.current && !connectingRef.current && option.adapterName === 'Mobile Wallet Adapter') {
          void connect().catch(() => undefined);
        }
      }, 1200);
      clearTimer();
      timeoutRef.current = setTimeout(() => {
        setBusy(null);
        setError(
          option.id === 'hackathon'
            ? 'The demo wallet did not open. Reload the page and try again.'
            : `${option.label} did not respond. Use “Open in ${option.label}” below, or the Hackathon Wallet.`
        );
      }, 9000);
      return;
    }

    // Injected provider missing on a phone → open the wallet's own app.
    if (isMobile && option.deeplink) {
      window.location.href = option.deeplink(appUrl);
      return;
    }

    if (option.installUrl) {
      window.open(option.installUrl, '_blank', 'noopener,noreferrer');
      setError(
        isMobile
          ? `${option.label} is not installed. Install it, then open this page inside the ${option.label} browser.`
          : `${option.label} extension not detected. Install it, then reload this page.`
      );
    }
  };

  // Only surface a wallet we can actually reach: injected here, or a verified
  // universal link. TokenPocket/Trust deeplinks are unreliable (Trust returns
  // "deeplink failed"), so they appear only when the app injects its provider.
  const visible = OPTIONS.filter((o) => {
    // WalletConnect needs a Reown project id at build time.
    if (o.id === 'reown') return isReownConfigured();
    if (o.id === 'mwa') return readiness.has('Mobile Wallet Adapter');
    if (o.id === 'trust' || o.id === 'tokenpocket') return readiness.has(o.adapterName ?? '');
    return true;
  });

  if (!mounted) return null;

  const sheet = (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Connect a wallet"
    >
      <div
        role="presentation"
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />

      <div className="sp-sheet relative max-h-[88vh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-white/10 bg-[#0B0A16] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">Connect a wallet</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              {isMobile
                ? 'Hackathon Wallet works instantly. Other wallets open their app.'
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

        {error && (
          <div className="mb-3 flex items-start gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 p-2.5 text-[10.5px] leading-snug text-amber-100">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          {visible.map((option) => {
            const state = option.adapterName ? readiness.get(option.adapterName) : undefined;
            const installed = state === 'Installed';
            const isActive = connected && wallet?.adapter.name === option.adapterName;
            return (
              <div
                key={option.id}
                className={`rounded-xl border ${
                  option.id === 'hackathon'
                    ? 'border-[#00F0FF]/45 bg-[#00F0FF]/10'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelect(option)}
                  disabled={busy !== null && busy !== option.id}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition active:scale-[0.99] disabled:opacity-50"
                >
                  <span className="text-lg leading-none" aria-hidden="true">
                    {option.glyph}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-white">
                      {option.label}
                      {installed && (
                        <span className="rounded-full bg-[#14F195]/15 px-1.5 text-[9px] font-semibold text-[#14F195]">
                          detected
                        </span>
                      )}
                      {option.id === 'hackathon' && (
                        <span className="rounded-full bg-[#00F0FF]/15 px-1.5 text-[9px] font-semibold text-[#00F0FF]">
                          demo
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-slate-400">{option.hint}</span>
                  </span>
                  <span className="shrink-0 text-slate-400">
                    {busy === option.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isActive ? (
                      <Check className="h-4 w-4 text-[#14F195]" />
                    ) : isMobile && !installed ? (
                      <Smartphone className="h-4 w-4" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>

                {/* Explicit escape hatch: the docs require a real user click on the universal link. */}
                {isMobile && option.deeplink && !installed && (
                  <a
                    href={option.deeplink(appUrl)}
                    className="block border-t border-white/5 px-3 py-1.5 text-right font-mono text-[10px] text-[#00F0FF]"
                  >
                    Open in {option.label} app →
                  </a>
                )}
              </div>
            );
          })}
        </div>

        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] p-2 text-[10px] leading-snug text-slate-400">
          <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-[#14F195]" />
          Devnet only. The Hackathon Wallet holds test SOL to click through the flow — never send real funds to it.
          <br />
          TokenPocket / Trust only inject a provider inside their own in-app browser — open this site from the wallet's
          DApp tab if you want to sign with one of them.
        </p>
      </div>
    </div>
  );

  return createPortal(sheet, document.body);
}

export { short as shortenAddress };
