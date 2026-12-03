'use client';

import { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { CheckCircle2, KeyRound, ShieldCheck, Unlock, X } from 'lucide-react';
import {
  OG_COMPLIANCE_NOTE,
  OG_UTILITY_FEATURES,
  OgPassStatus,
  buildOgSignChallenge,
  hasOgAccess,
} from '@/lib/ogPass';

interface OgPassModalProps {
  open: boolean;
  onClose: () => void;
  status: OgPassStatus;
  onUpdateStatus: (next: OgPassStatus) => void;
}

export function OgPassModal({ open, onClose, status, onUpdateStatus }: OgPassModalProps) {
  const { publicKey, signMessage } = useWallet();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!open) return null;

  const unlocked = hasOgAccess(status);

  const handleVerifyOnChain = async () => {
    if (!publicKey) {
      setMessage('Connect a Solana wallet first to verify OG Pass ownership.');
      return;
    }
    setChecking(true);
    setMessage(null);
    try {
      let signedVerified = status.signedVerified;
      if (signMessage) {
        const challenge = new TextEncoder().encode(buildOgSignChallenge(publicKey.toBase58()));
        await signMessage(challenge);
        signedVerified = true;
      }

      const res = await fetch(`/api/og-pass?wallet=${encodeURIComponent(publicKey.toBase58())}`);
      const data = (await res.json()) as {
        tier?: OgPassStatus['tier'];
        cumulativeSol?: number;
        metaplexCoreAssetId?: string | null;
      };

      const next: OgPassStatus = {
        ...status,
        wallet: publicKey.toBase58(),
        tier: data.tier ?? 'NONE',
        cumulativeSol: data.cumulativeSol ?? 0,
        metaplexCoreAssetId: data.metaplexCoreAssetId ?? null,
        signedVerified,
      };
      onUpdateStatus(next);
      setMessage(
        next.tier === 'GENESIS_OG' || next.metaplexCoreAssetId
          ? 'Verified: Sovereign OG Pass (Genesis Tier) active!'
          : `Checked ${publicKey.toBase58().slice(0, 6)}… (${next.cumulativeSol} SOL on record). Use Hackathon Judge Preview below to test gated tools.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Verification cancelled');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[#1E293B] bg-[#0B0F17] p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            <h3 className="font-mono text-sm font-bold text-white">Sovereign OG Pass · Access Utility</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#1E293B] p-1 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-[#1E293B] bg-[#0F1520] p-3.5 text-xs">
          <div className="mb-2 flex items-center justify-between font-mono">
            <span className="text-slate-400">Status</span>
            <span className={unlocked ? 'font-bold text-emerald-400' : 'font-bold text-amber-300'}>
              {status.previewUnlocked
                ? 'HACKATHON PREVIEW UNLOCKED'
                : unlocked
                  ? 'GENESIS OG VERIFIED'
                  : 'STANDARD ACCESS'}
            </span>
          </div>
          <div className="space-y-1.5">
            {OG_UTILITY_FEATURES.map((feat) => (
              <div key={feat} className="flex items-center gap-2 text-slate-200">
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${unlocked ? 'text-emerald-400' : 'text-slate-600'}`}
                />
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="mb-4 rounded-lg border border-slate-800 bg-[#080B11] p-2.5 text-[11px] leading-relaxed text-slate-400">
          {OG_COMPLIANCE_NOTE}
        </p>

        {message && (
          <div className="mb-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-2.5 font-mono text-[11px] text-cyan-200">
            {message}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            disabled={checking}
            onClick={handleVerifyOnChain}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 font-mono text-xs font-bold text-black transition hover:bg-amber-300 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {checking ? 'Verifying Signature + Metaplex Core…' : 'Sign & Verify OG Pass On-Chain'}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateStatus({
                ...status,
                previewUnlocked: !status.previewUnlocked,
              })
            }
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 font-mono text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20"
          >
            <Unlock className="h-3.5 w-3.5" />
            {status.previewUnlocked ? 'Disable Judge Preview Unlock' : 'Judge Demo: Preview Unlock OG Tools'}
          </button>
        </div>
      </div>
    </div>
  );
}
