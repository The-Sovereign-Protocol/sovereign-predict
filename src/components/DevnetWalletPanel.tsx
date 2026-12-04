'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import bs58 from 'bs58';
import { ArrowUpRight, Check, Copy, KeyRound, Loader2, RefreshCw, Send, Wallet } from 'lucide-react';
import { resolveTradingSigner } from '@/lib/pmAmmBurner';
import { solscanAccount, solscanTx } from '@/lib/explorer';
import { confirmSignatureOutcome } from '@/lib/txStatus';
import { useToast } from './ToastProvider';

const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');

interface Asset {
  mint: string | 'SOL';
  symbol: string;
  amount: number;
  decimals: number;
  usdTag?: string;
}

function labelForMint(mint: string): string {
  if (mint === MUSDC_MINT.toBase58()) return 'mUSDC';
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

export function DevnetWalletPanel() {
  const toast = useToast();
  const [keypair, setKeypair] = useState<Keypair | null>(null);
  const [source, setSource] = useState<'server-key' | 'local-key' | 'fresh' | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(false);
  const [revealSecret, setRevealSecret] = useState(false);
  const [revealAcknowledged, setRevealAcknowledged] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const [sendMint, setSendMint] = useState<string>('SOL');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);

  const connection = useMemo(
    () =>
      new Connection(
        typeof window !== 'undefined'
          ? `${window.location.origin}/api/rpc?cluster=devnet`
          : 'https://api.devnet.solana.com',
        'confirmed'
      ),
    []
  );

  useEffect(() => {
    let cancelled = false;
    resolveTradingSigner()
      .then(({ keypair: kp, source: src }) => {
        if (cancelled) return;
        setKeypair(kp);
        setSource(src);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!keypair) return;
    setLoading(true);
    try {
      const [lamports, tokenAccounts] = await Promise.all([
        connection.getBalance(keypair.publicKey, 'confirmed').catch(() => 0),
        connection
          .getParsedTokenAccountsByOwner(keypair.publicKey, { programId: TOKEN_PROGRAM }, 'confirmed')
          .catch(() => ({ value: [] as { account: { data: unknown } }[] })),
      ]);

      const next: Asset[] = [
        {
          mint: 'SOL',
          symbol: 'SOL',
          amount: lamports / 1_000_000_000,
          decimals: 9,
          usdTag: 'gas',
        },
      ];

      for (const entry of tokenAccounts.value) {
        const parsed = (
          entry.account.data as {
            parsed?: { info?: { mint?: string; tokenAmount?: { uiAmount?: number; decimals?: number } } };
          }
        ).parsed?.info;
        const mint = parsed?.mint;
        const ui = parsed?.tokenAmount?.uiAmount ?? 0;
        if (!mint || ui <= 0) continue;
        next.push({
          mint,
          symbol: labelForMint(mint),
          amount: ui,
          decimals: parsed?.tokenAmount?.decimals ?? 6,
        });
      }
      setAssets(next);
    } finally {
      setLoading(false);
    }
  }, [connection, keypair]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 45_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const copy = useCallback(
    async (value: string, tag: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopied(tag);
        window.setTimeout(() => setCopied(null), 1600);
      } catch {
        toast.error('Copy blocked', 'Long-press the text to copy it manually.');
      }
    },
    [toast]
  );

  const handleSend = useCallback(async () => {
    if (!keypair) return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter an amount', 'The amount must be greater than zero.');
      return;
    }
    let dest: PublicKey;
    try {
      dest = new PublicKey(recipient.trim());
    } catch {
      toast.error('Invalid address', 'Paste a valid Solana base58 address.');
      return;
    }

    setSending(true);
    const pending = toast.pending('Signing transfer…', 'Devnet only');
    try {
      const tx = new Transaction();
      if (sendMint === 'SOL') {
        const lamports = Math.round(amt * 1_000_000_000);
        tx.add(SystemProgram.transfer({ fromPubkey: keypair.publicKey, toPubkey: dest, lamports }));
      } else {
        const mint = new PublicKey(sendMint);
        const decimals = assets.find((a) => a.mint === sendMint)?.decimals ?? 6;
        const fromAta = getAssociatedTokenAddressSync(mint, keypair.publicKey);
        const toAta = getAssociatedTokenAddressSync(mint, dest);
        tx.add(createAssociatedTokenAccountIdempotentInstruction(keypair.publicKey, toAta, dest, mint));
        tx.add(
          createTransferInstruction(fromAta, toAta, keypair.publicKey, Math.round(amt * 10 ** decimals))
        );
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      tx.recentBlockhash = blockhash;
      tx.feePayer = keypair.publicKey;
      tx.sign(keypair);

      const signature = await connection.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
        maxRetries: 3,
      });

      // Never trust a bare confirm() timeout — ask the chain what happened.
      const settled = await confirmSignatureOutcome(connection, signature, { timeoutMs: 30_000 });
      if (settled.outcome === 'failed') {
        toast.settle(pending, 'error', 'Transfer rejected', settled.error?.slice(0, 110));
      } else {
        toast.settle(
          pending,
          settled.outcome === 'success' ? 'success' : 'info',
          settled.outcome === 'success' ? `Sent ${amt} ${sendMint === 'SOL' ? 'SOL' : 'mUSDC'}` : 'Submitted to devnet',
          `Block height ${lastValidBlockHeight} · verify on Solscan`,
          { href: solscanTx(signature, 'devnet'), label: 'View transfer' }
        );
        setAmount('');
        setRecipient('');
      }
      await refresh();
    } catch (err) {
      toast.settle(
        pending,
        'error',
        'Transfer failed',
        err instanceof Error ? err.message.slice(0, 110) : 'Unknown error'
      );
    } finally {
      setSending(false);
    }
  }, [amount, assets, connection, keypair, recipient, refresh, sendMint, toast]);

  const address = keypair?.publicKey.toBase58() ?? '';
  const solBalance = assets.find((a) => a.mint === 'SOL')?.amount ?? 0;
  const secretB58 = revealSecret && keypair ? bs58.encode(keypair.secretKey) : null;

  return (
    <div className="glass-card rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/10">
            <Wallet className="h-4 w-4 text-[#00F0FF]" />
          </span>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Devnet wallet
            </p>
            <p className="text-xs font-bold text-white">
              {source === 'server-key' ? 'Hackathon wallet' : source ? 'Local burner' : 'Resolving…'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 font-mono text-[10px] text-slate-300 active:scale-95"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {address && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5">
          <code className="truncate font-mono text-[10px] text-cyan-300">{address}</code>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copy(address, 'addr')}
              aria-label="Copy address"
              className="rounded p-1 text-slate-400 active:scale-95"
            >
              {copied === 'addr' ? <Check className="h-3 w-3 text-[#14F195]" /> : <Copy className="h-3 w-3" />}
            </button>
            <a
              href={solscanAccount(address, 'devnet')}
              target="_blank"
              rel="noreferrer"
              aria-label="Open on Solscan"
              className="rounded p-1 text-slate-400 active:scale-95"
            >
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      <p className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-2 py-1.5 text-[10px] leading-snug text-amber-200/90">
        This is a shared devnet demo wallet: the key ships to the browser so judges can trade with
        zero setup, which means anyone with this page open can sign for it. Devnet only — never send
        mainnet SOL or real assets here.
      </p>

      {/* Current assets */}
      <p className="mt-3 font-mono text-[10px] uppercase tracking-wider text-slate-500">
        Current assets
      </p>
      <div className="mt-1 space-y-1">
        {assets.length === 0 && (
          <p className="rounded-xl border border-dashed border-white/10 px-2.5 py-2 font-mono text-[10px] text-slate-500">
            {loading ? 'Reading devnet…' : 'No balances yet.'}
          </p>
        )}
        {assets.map((asset) => (
          <div
            key={asset.mint}
            className="flex items-center justify-between rounded-xl border border-white/10 bg-black/25 px-2.5 py-1.5 font-mono text-[11px]"
          >
            <span className="flex items-center gap-1.5 text-slate-300">
              {asset.symbol}
              {asset.usdTag && (
                <span className="rounded bg-white/5 px-1 text-[9px] text-slate-500">{asset.usdTag}</span>
              )}
            </span>
            <span className="font-bold text-white">
              {asset.amount.toLocaleString('en-US', { maximumFractionDigits: 4 })}
            </span>
          </div>
        ))}
      </div>

      {/* Send */}
      <div className="mt-4 rounded-xl border border-white/10 bg-[#0F1520] p-3">
        <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
          <Send className="h-3 w-3" /> Send on devnet
        </p>
        <div className="mt-2 grid grid-cols-[minmax(0,1fr)_88px] gap-2">
          <select
            value={sendMint}
            onChange={(e) => setSendMint(e.target.value)}
            className="rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 font-mono text-[11px] text-white"
          >
            {assets.map((asset) => (
              <option key={asset.mint} value={asset.mint}>
                {asset.symbol}
              </option>
            ))}
            {assets.length === 0 && <option value="SOL">SOL</option>}
          </select>
          <input
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-right font-mono text-[11px] text-white"
          />
        </div>
        <input
          placeholder="Recipient address"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          className="mt-2 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 font-mono text-[11px] text-white"
        />
        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={sending || !recipient || !amount}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-3 py-2 font-mono text-[11px] font-bold text-[#070512] disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
          {sending ? 'Sending…' : `Send ${sendMint === 'SOL' ? 'SOL' : labelForMint(sendMint)}`}
        </button>
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Signed locally by this keypair. Devnet only — never send mainnet funds here.
        </p>
      </div>

      {/* Key export */}
      <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">
            <KeyRound className="h-3 w-3" /> Backup key
          </p>
          <button
            type="button"
            onClick={() => {
              if (revealSecret) {
                setRevealSecret(false);
                return;
              }
              if (!revealAcknowledged) {
                toast.info(
                  'Confirm first',
                  'Tick the box below: this key can move the devnet funds and anyone using this site can sign with it.'
                );
                return;
              }
              setRevealSecret(true);
            }}
            className="rounded-lg border border-amber-400/40 px-2 py-1 font-mono text-[10px] font-bold text-amber-200 active:scale-95"
          >
            {revealSecret ? 'Hide' : 'Reveal'}
          </button>
        </div>
        {revealSecret ? (
          <>
            <code className="mt-2 block break-all rounded-lg bg-black/50 p-2 font-mono text-[10px] leading-relaxed text-amber-100">
              {secretB58 ?? 'Unavailable'}
            </code>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => secretB58 && void copy(secretB58, 'secret')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 px-2 py-1 font-mono text-[10px] text-amber-100 active:scale-95"
              >
                {copied === 'secret' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy
              </button>

            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-amber-200/80">
              This wallet is a raw 64-byte keypair, not a seed phrase — there is no recovery-word
              list to write down. Import it into Phantom as a private key (base58) to hold it in a
              real wallet, and use a burn-only key for anything public.
            </p>
          </>
        ) : (
          <>
            <label className="mt-2 flex items-start gap-2 font-mono text-[10px] leading-snug text-amber-200/90">
              <input
                type="checkbox"
                checked={revealAcknowledged}
                onChange={(e) => setRevealAcknowledged(e.target.checked)}
                className="mt-0.5 h-3 w-3 shrink-0 accent-amber-400"
              />
              <span>
                I understand this key can move the {solBalance.toFixed(3)} SOL and any mUSDC in this
                wallet, and that it is a public devnet demo key.
              </span>
            </label>
            <p className="mt-1 text-[10px] leading-snug text-amber-200/70">
              Never funded on mainnet. There is no seed phrase — this is a raw keypair.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
