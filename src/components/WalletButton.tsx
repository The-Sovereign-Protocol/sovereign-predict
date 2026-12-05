'use client';

import { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Wallet } from 'lucide-react';
import { WalletChooser } from './WalletChooser';

const short = (value: string) => `${value.slice(0, 4)}…${value.slice(-4)}`;

/**
 * Replaces wallet-adapter's generic button: on phones a bare "Select Wallet"
 * used to bounce people to phantom.app in the browser instead of opening the
 * installed app. This opens our own chooser with real universal links.
 */
export function WalletButton() {
  const { connected, connecting, publicKey, wallet } = useWallet();
  const [open, setOpen] = useState(false);

  const isDemo = wallet?.adapter.name === 'Hackathon Wallet';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={connected && publicKey ? `Wallet ${publicKey.toBase58()}` : 'Connect a wallet'}
        className="inline-flex h-9 max-w-[128px] items-center gap-1.5 rounded-xl border border-[#00F0FF]/45 bg-gradient-to-br from-[#00F0FF]/15 to-[#B829EA]/20 px-2.5 text-[11px] font-semibold text-white transition hover:border-[#00F0FF] active:scale-95"
      >
        {connected && publicKey ? (
          <>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${isDemo ? 'bg-[#00F0FF]' : 'bg-[#14F195]'}`} />
            <span className="truncate font-mono text-[11px]">{short(publicKey.toBase58())}</span>
          </>
        ) : (
          <>
            {connecting ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border border-white/40 border-t-white" />
            ) : (
              <Wallet className="h-3.5 w-3.5" />
            )}
            <span className="whitespace-nowrap">{connecting ? 'Connecting' : 'Connect'}</span>
          </>
        )}
      </button>

      <WalletChooser open={open} onClose={() => setOpen(false)} />
    </>
  );
}
