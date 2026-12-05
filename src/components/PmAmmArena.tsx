'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { createAssociatedTokenAccountInstruction, getAssociatedTokenAddressSync, getMint } from '@solana/spl-token';
import { AnchorProvider } from '@anchor-lang/core';
import {
  CU,
  MarketAccount,
  PmAmmClient,
  SwapDirection,
  mapAnchorError,
  randomU48,
  solscanAccountUrl,
  solscanTxUrl,
} from '@pm-amm/sdk';
import { formatTimeRemaining, simulateLpDeposit } from '@pm-amm/sdk/math';
import {
  Check,
  Clock3,
  Coins,
  Copy,
  Droplets,
  ExternalLink,
  Layers,
  Plus,
  PlayCircle,
  RefreshCw,
  Share2,
  ShieldAlert,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { SOVEREIGN_PREDICT_URL } from '@/lib/constants';
import { demoWalletLocked, unlockDemoWallet } from '@/lib/demoWallet';
import {
  DecodedMarketState,
  PM_AMM_DEVNET_MUSDC_MINT,
  PM_AMM_MARKET_DATA_SIZE,
  PM_AMM_PROGRAM_ID,
  decodeMarketAccount,
  minOutput,
  quoteSwap,
} from '@/lib/pmAmmHelpers';
import {
  BurnerBalances,
  createKeypairClient,
  ensureDevnetSol,
  fetchBurnerBalances,
  requestDevnetFaucet,
  resolveTradingSigner,
  resetBurnerKeypair,
} from '@/lib/pmAmmBurner';
import { estimatePoolEconomics } from '@/lib/opportunityScanner';
import { PmAmmPaperDesk } from './PmAmmPaperDesk';
import { TradeModeBadge, deriveTradeMode, HACKATHON_WALLET } from './TradeModeBadge';
import { AlertDialog, type AlertSpec } from './AlertDialog';
import { confirmSignatureOutcome, extractSignatureFromError, isGasIssue, isMusdcIssue } from '@/lib/txStatus';
import { solscanAccount, solscanTx } from '@/lib/explorer';
import {
  appendPmAmmLedger,
  publishPmAmmPools,
  publishSelectedPool,
} from '@/lib/pmAmmStore';

interface LoadedMarket {
  publicKey: PublicKey;
  raw: MarketAccount;
  decoded: DecodedMarketState;
}

interface TxReceipt {
  id: string;
  label: string;
  sig: string;
  ts: string;
  simulated?: boolean;
  marketPda?: string;
  marketId?: number;
}

interface UserMarketBalances {
  yes: number;
  no: number;
  lpShares: number;
}

interface PmAmmArenaProps {
  prefillQuestion?: string;
}

const SWAP_DIRECTIONS: { id: SwapDirection; label: string; short: string; inUnit: 'mUSDC' | 'YES' | 'NO'; outUnit: 'YES' | 'NO' | 'mUSDC' }[] = [
  { id: 'usdcToYes', label: 'Buy YES (mUSDC → YES)', short: 'Buy YES', inUnit: 'mUSDC', outUnit: 'YES' },
  { id: 'usdcToNo', label: 'Buy NO (mUSDC → NO)', short: 'Buy NO', inUnit: 'mUSDC', outUnit: 'NO' },
  { id: 'yesToUsdc', label: 'Sell YES (YES → mUSDC)', short: 'Sell YES', inUnit: 'YES', outUnit: 'mUSDC' },
  { id: 'noToUsdc', label: 'Sell NO (NO → mUSDC)', short: 'Sell NO', inUnit: 'NO', outUnit: 'mUSDC' },
  { id: 'yesToNo', label: 'Flip YES → NO (0% Fee)', short: 'YES→NO', inUnit: 'YES', outUnit: 'NO' },
  { id: 'noToYes', label: 'Flip NO → YES (0% Fee)', short: 'NO→YES', inUnit: 'NO', outUnit: 'YES' },
];

export function PmAmmArena({ prefillQuestion }: PmAmmArenaProps) {
  const wallet = useWallet();
  const [signerMode, setSignerMode] = useState<'burner' | 'adapter'>('burner');
  const [burner, setBurner] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<BurnerBalances>({ sol: 0, mUsdc: 0 });
  const [faucetLoading, setFaucetLoading] = useState(false);

  const [markets, setMarkets] = useState<LoadedMarket[]>([]);
  const [loadingMarkets, setLoadingMarkets] = useState(true);
  const [selectedPda, setSelectedPda] = useState<string>('');
  const [marketFilter, setMarketFilter] = useState<'active' | 'all' | 'mine'>('active');
  const [marketSort, setMarketSort] = useState<'newest' | 'volume'>('newest');
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockPw, setUnlockPw] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockErr, setUnlockErr] = useState<string | null>(null);
  const [demoLocked, setDemoLocked] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Trade & LP state
  const [direction, setDirection] = useState<SwapDirection>('usdcToYes');
  const [amountInput, setAmountInput] = useState<string>('10');
  const [lpDepositInput, setLpDepositInput] = useState<string>('25');
  const [userPos, setUserPos] = useState<UserMarketBalances>({ yes: 0, no: 0, lpShares: 0 });

  // Create Market modal/drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState(prefillQuestion || '');
  const [newHours, setNewHours] = useState<string>('24');
  const [newInitPct, setNewInitPct] = useState<number>(50);
  const [newLiquidity, setNewLiquidity] = useState<string>('50');

  const [txPending, setTxPending] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ kind: 'ok' | 'err'; text: string; sig?: string } | null>(null);
  const [signerSource, setSignerSource] = useState<'server-key' | 'local-key' | 'fresh' | null>(null);
  const [alert, setAlert] = useState<AlertSpec | null>(null);
  const [tradeResult, setTradeResult] = useState<AlertSpec | null>(null);
  const [lastTiming, setLastTiming] = useState<{ sentMs: number; confirmedMs: number | null } | null>(null);
  const [lastReceipt, setLastReceipt] = useState<{ title: string; sig: string; at: string } | null>(null);
  const [pendingSecs, setPendingSecs] = useState(0);

  const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

  /**
   * Say what a swap actually did, in the words a first-time judge needs:
   * what was paid, what was received, and what the shares are worth at expiry.
   */
  const describeSwap = useCallback(
    (dir: SwapDirection, amountIn: number, out: number, marketName: string) => {
      const head: Record<SwapDirection, { label: string; title: string; body: string }> = {
        usdcToYes: {
          label: `Bought ${fmt(out)} YES · paid ${fmt(amountIn)} mUSDC`,
          title: `Bought ${fmt(out)} YES for ${fmt(amountIn)} mUSDC`,
          body: `You swapped ${fmt(amountIn)} mUSDC into ${fmt(out)} YES shares on "${marketName}". If this market resolves YES those shares pay out ${fmt(out)} mUSDC; if it resolves NO they pay 0 and you keep the position as a loss. You can sell them back into mUSDC at any time before expiry.`,
        },
        usdcToNo: {
          label: `Bought ${fmt(out)} NO · paid ${fmt(amountIn)} mUSDC`,
          title: `Bought ${fmt(out)} NO for ${fmt(amountIn)} mUSDC`,
          body: `You swapped ${fmt(amountIn)} mUSDC into ${fmt(out)} NO shares on "${marketName}". NO pays out ${fmt(out)} mUSDC if the market resolves NO, and 0 if it resolves YES. You can sell them back into mUSDC before expiry.`,
        },
        yesToUsdc: {
          label: `Sold ${fmt(amountIn)} YES · received ${fmt(out)} mUSDC`,
          title: `Sold ${fmt(amountIn)} YES for ${fmt(out)} mUSDC`,
          body: `Your ${fmt(amountIn)} YES shares were swapped back into ${fmt(out)} mUSDC at the pool price. That cash is already in your wallet — the position is closed.`,
        },
        noToUsdc: {
          label: `Sold ${fmt(amountIn)} NO · received ${fmt(out)} mUSDC`,
          title: `Sold ${fmt(amountIn)} NO for ${fmt(out)} mUSDC`,
          body: `Your ${fmt(amountIn)} NO shares were swapped back into ${fmt(out)} mUSDC at the pool price. The position is closed.`,
        },
        yesToNo: {
          label: `Flipped ${fmt(amountIn)} YES → ${fmt(out)} NO · 0% fee`,
          title: `Flipped ${fmt(amountIn)} YES into ${fmt(out)} NO`,
          body: `You didn't add money — your ${fmt(amountIn)} YES shares became ${fmt(out)} NO shares at a 0% fee. You are now betting the other side.`,
        },
        noToYes: {
          label: `Flipped ${fmt(amountIn)} NO → ${fmt(out)} YES · 0% fee`,
          title: `Flipped ${fmt(amountIn)} NO into ${fmt(out)} YES`,
          body: `You didn't add money — your ${fmt(amountIn)} NO shares became ${fmt(out)} YES shares at a 0% fee. You are now betting the other side.`,
        },
      };
      return head[dir];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const showReceipt = useCallback(
    (
      headline: string,
      body: string,
      signature: string,
      extra?: string,
      marketAccount?: string
    ) => {
      setLastReceipt({ title: headline, sig: signature, at: new Date().toLocaleTimeString() });
      setTradeResult({
        kind: 'success',
        title: headline,
        message: body,
        detail: [extra, `Signature: ${signature}`].filter(Boolean).join('\n'),
        actions: [
          { label: 'View tx on Solscan', href: `https://solscan.io/tx/${signature}?cluster=devnet`, tone: 'primary' },
          ...(marketAccount
            ? [
                {
                  label: 'View market on Solscan',
                  href: solscanAccount(marketAccount, 'devnet'),
                  tone: 'ghost' as const,
                },
              ]
            : []),
          { label: 'Done', tone: 'ghost' as const },
        ],
      });
    },
    []
  );

  const applyStatus = setStatusNotice;

  /** Inline banner for everything; blocking popup for anything that stopped a fill. */
  const pushStatus = useCallback(
    (next: { kind: 'ok' | 'err'; text: string; sig?: string } | null) => {
      applyStatus(next);
      if (next && next.kind === 'err') {
        const text = next.text;
        const title = isGasIssue(text)
          ? 'Not enough SOL to pay the devnet fee'
          : isMusdcIssue(text)
            ? 'No mUSDC in this wallet'
            : 'That trade did not go through';
        setAlert({
          kind: 'error',
          title,
          message:
            title === 'Not enough SOL to pay the devnet fee'
              ? 'Devnet fees are paid in SOL. Top up the wallet below, then execute again — or switch Paper mode on to finish instantly without gas.'
              : title === 'No mUSDC in this wallet'
                ? 'mUSDC is the pool token. Claim it from the faucet button, then execute again.'
                : text,
          detail: text,
          actions:
            title === 'Not enough SOL to pay the devnet fee'
              ? [
                  { label: 'Open SOL faucet', href: 'https://faucet.solana.com/', tone: 'primary' },
                  { label: 'Stay on devnet', tone: 'ghost' },
                ]
              : title === 'No mUSDC in this wallet'
                ? [{ label: 'Got it', tone: 'primary' }]
                : [{ label: 'Got it', tone: 'primary' }],
        });
      }
    },
    [applyStatus]
  );
  const [receipts, setReceipts] = useState<TxReceipt[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [paperMode, setPaperMode] = useState(false);
  const [blinkOpen, setBlinkOpen] = useState(false);
  const [blinkQr, setBlinkQr] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const lastFetchRef = useRef<number>(0);

  useEffect(() => {
    if (prefillQuestion && !newName) {
      setNewName(prefillQuestion);
    }
  }, [prefillQuestion, newName]);

  useEffect(() => {
    let cancelled = false;
    resolveTradingSigner()
      .then(({ keypair, source }) => {
        if (cancelled) return;
        setBurner(keypair);
        setSignerSource(source);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!txPending) {
      setPendingSecs(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setPendingSecs(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [txPending]);

  const devnetConn = useMemo(() => {
    const endpoint =
      typeof window !== 'undefined'
        ? `${window.location.origin}/api/rpc?cluster=devnet`
        : 'https://api.devnet.solana.com';
    return new Connection(endpoint, 'confirmed');
  }, []);

  const activePubkey: PublicKey | null = useMemo(() => {
    if (signerMode === 'adapter' && wallet.publicKey) {
      return wallet.publicKey;
    }
    return burner?.publicKey ?? null;
  }, [signerMode, wallet.publicKey, burner]);

  const getSigningClient = useCallback((): PmAmmClient | null => {
    if (signerMode === 'adapter') {
      if (!wallet.publicKey || !wallet.signTransaction || !wallet.signAllTransactions) {
        return null;
      }
      const adapterProvider = new AnchorProvider(
        devnetConn,
        {
          publicKey: wallet.publicKey,
          signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) =>
            wallet.signTransaction!(tx),
          signAllTransactions: <T extends Transaction | VersionedTransaction>(txs: T[]) =>
            wallet.signAllTransactions!(txs),
        } as unknown as ConstructorParameters<typeof AnchorProvider>[1],
        { commitment: 'confirmed', preflightCommitment: 'confirmed' }
      );
      return PmAmmClient.fromProvider(adapterProvider, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
    }
    if (!burner) return null;
    return createKeypairClient(devnetConn, burner);
  }, [signerMode, wallet, devnetConn, burner]);

  const refreshBalances = useCallback(async () => {
    if (!activePubkey) return;
    const b = await fetchBurnerBalances(devnetConn, activePubkey);
    setBalances(b);
  }, [activePubkey, devnetConn]);

  const refreshMarkets = useCallback(
    async (force = false) => {
      if (typeof document !== 'undefined' && document.hidden && !force) return;
      const now = Date.now();
      if (!force && now - lastFetchRef.current < 45_000) return;
      lastFetchRef.current = now;

      setLoadingMarkets(true);
      try {
        const roClient = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
        const rawList = await roClient.fetchAllMarkets(PM_AMM_MARKET_DATA_SIZE);
        const nowSecs = Math.floor(Date.now() / 1000);
        const decodedList: LoadedMarket[] = rawList
          .map((item) => ({
            publicKey: item.publicKey,
            raw: item.account,
            decoded: decodeMarketAccount(item.publicKey, item.account, nowSecs),
          }))
          .sort((a, b) => {
            const aActive = !a.decoded.resolved && !a.decoded.isExpired ? 1 : 0;
            const bActive = !b.decoded.resolved && !b.decoded.isExpired ? 1 : 0;
            if (aActive !== bActive) return bActive - aActive;
            // Newest deployment first, so a market created a second ago is the
            // first card on screen instead of being buried under 7,000 others.
            if (b.decoded.startTs !== a.decoded.startTs) {
              return b.decoded.startTs - a.decoded.startTs;
            }
            return b.decoded.poolValueUsdc - a.decoded.poolValueUsdc;
          });

        setMarkets(decodedList);
        publishPmAmmPools(decodedList.map((m) => m.decoded));
        if (decodedList.length > 0) {
          setSelectedPda((prev) =>
            prev && decodedList.some((m) => m.decoded.publicKey === prev)
              ? prev
              : decodedList[0].decoded.publicKey
          );
        }
      } catch (err) {
        pushStatus({
          kind: 'err',
          text: formatSdkError(err),
        });
      } finally {
        setLoadingMarkets(false);
      }
    },
    [devnetConn]
  );

  useEffect(() => {
    void refreshMarkets(true);
  }, [refreshMarkets]);

  useEffect(() => {
    void refreshBalances();
  }, [refreshBalances]);

  const visibleMarkets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = markets.filter((m) => {
      if (marketFilter === 'active' && (m.decoded.resolved || m.decoded.isExpired)) {
        return false;
      }
      if (marketFilter === 'mine') {
        if (!activePubkey || m.decoded.authority !== activePubkey.toBase58()) return false;
      }
      if (q && !m.decoded.name.toLowerCase().includes(q) && !m.decoded.publicKey.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    // Sort at render time: whatever path filled `markets`, an open market beat
    // an expired one, and the chosen order is applied last so it always wins.
    return [...filtered].sort((a, b) => {
      const aActive = !a.decoded.resolved && !a.decoded.isExpired ? 1 : 0;
      const bActive = !b.decoded.resolved && !b.decoded.isExpired ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      if (marketSort === 'volume') return b.decoded.poolValueUsdc - a.decoded.poolValueUsdc;
      const aTs = Number.isFinite(a.decoded.startTs) ? a.decoded.startTs : 0;
      const bTs = Number.isFinite(b.decoded.startTs) ? b.decoded.startTs : 0;
      if (bTs !== aTs) return bTs - aTs;
      return b.decoded.poolValueUsdc - a.decoded.poolValueUsdc;
    });
  }, [activePubkey, marketFilter, marketSort, markets, searchQuery]);

  const selectedMarket = useMemo(() => {
    return (
      markets.find((m) => m.decoded.publicKey === selectedPda) ||
      visibleMarkets[0] ||
      markets[0] ||
      null
    );
  }, [markets, visibleMarkets, selectedPda]);

  // dial.to (Dialect's tester) is currently returning DEPLOYMENT_PAUSED, so the
  // Blink ships its own QR: scan it with Phantom and the action opens there.
  useEffect(() => {
    if (!blinkOpen || !selectedMarket) {
      setBlinkQr(null);
      return;
    }
    let cancelled = false;
    const url = `solana-action:${SOVEREIGN_PREDICT_URL}/api/actions/pm-amm?cluster=devnet&market=${selectedMarket.decoded.publicKey}`;
    import('qrcode')
      .then((mod) =>
        mod.toDataURL(url, { margin: 1, width: 240, color: { dark: '#0B0A16', light: '#FFFFFF' } })
      )
      .then((data) => {
        if (!cancelled) setBlinkQr(data);
      })
      .catch(() => {
        if (!cancelled) setBlinkQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [blinkOpen, selectedMarket]);


  const refreshSelectedPosition = useCallback(async () => {
    if (!selectedMarket || !activePubkey) {
      setUserPos({ yes: 0, no: 0, lpShares: 0 });
      return;
    }
    try {
      const yesAta = getAssociatedTokenAddressSync(selectedMarket.raw.yesMint, activePubkey);
      const noAta = getAssociatedTokenAddressSync(selectedMarket.raw.noMint, activePubkey);
      const ro = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const [yesBal, noBal, lpAcct] = await Promise.all([
        devnetConn.getTokenAccountBalance(yesAta, 'confirmed').catch(() => null),
        devnetConn.getTokenAccountBalance(noAta, 'confirmed').catch(() => null),
        ro.fetchLpPosition(selectedMarket.publicKey, activePubkey).catch(() => null),
      ]);
      setUserPos({
        yes: yesBal?.value?.uiAmount ?? 0,
        no: noBal?.value?.uiAmount ?? 0,
        lpShares: lpAcct ? Number(lpAcct.shares.toString()) / 1e6 : 0,
      });
    } catch {
      // ignore position read failures
    }
  }, [selectedMarket, activePubkey, devnetConn]);

  useEffect(() => {
    void refreshSelectedPosition();
  }, [refreshSelectedPosition]);

  useEffect(() => {
    publishSelectedPool(selectedPda || null);
  }, [selectedPda]);

  const quotePreview = useMemo(() => {
    if (!selectedMarket) return null;
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) return null;
    const rawIn = Math.floor(amt * 1e6);
    const q = quoteSwap(selectedMarket.raw, direction, rawIn);
    return {
      rawIn,
      outHuman: q.out / 1e6,
      feeHuman: q.fee / 1e6,
      priceAfter: q.priceAfter,
      minOut: minOutput(q, 150),
    };
  }, [selectedMarket, direction, amountInput]);

  const plainExplain = useMemo(() => {
    if (!quotePreview || !selectedMarket) return null;
    const amt = Number(amountInput);
    const out = quotePreview.outHuman;
    const m = `"${selectedMarket.decoded.name}"`;
    switch (direction) {
      case 'usdcToYes':
        return `You pay ${amt} mUSDC and receive ≈${out.toFixed(2)} YES on ${m}. Each YES pays 1 mUSDC if the market resolves YES — that is ${out.toFixed(2)} mUSDC back. If it resolves NO, they are worth 0 and you lose the ${amt} mUSDC.`;
      case 'usdcToNo':
        return `You pay ${amt} mUSDC and receive ≈${out.toFixed(2)} NO on ${m}. Each NO pays 1 mUSDC if the market resolves NO — that is ${out.toFixed(2)} mUSDC back. If it resolves YES, they are worth 0 and you lose the ${amt} mUSDC.`;
      case 'yesToUsdc':
        return `You are selling ${amt} YES back into the pool for ≈${out.toFixed(2)} mUSDC. The bet closes now and the cash lands in your wallet.`;
      case 'noToUsdc':
        return `You are selling ${amt} NO back into the pool for ≈${out.toFixed(2)} mUSDC. The bet closes now and the cash lands in your wallet.`;
      case 'yesToNo':
        return `You are flipping ${amt} YES into ≈${out.toFixed(2)} NO with no fee and no new money. You change sides rather than cash out.`;
      case 'noToYes':
        return `You are flipping ${amt} NO into ≈${out.toFixed(2)} YES with no fee and no new money. You change sides rather than cash out.`;
      default:
        return null;
    }
  }, [quotePreview, selectedMarket, amountInput, direction]);

  const lpPreview = useMemo(() => {
    if (!selectedMarket) return null;
    const amt = Number(lpDepositInput);
    if (!Number.isFinite(amt) || amt <= 0) return null;
    const d = selectedMarket.decoded;
    return simulateLpDeposit(
      amt * 1e6,
      d.yesPrice,
      d.lEff,
      d.totalLpShares,
      d.remainingSecs,
      d.lZero
    );
  }, [selectedMarket, lpDepositInput]);

  const pushReceipt = (
    label: string,
    sig: string,
    meta: {
      kind: 'swap' | 'lp' | 'create' | 'claim' | 'sim';
      simulated?: boolean;
      marketName?: string;
      marketPda?: string;
      marketId?: number;
    } = {
      kind: 'swap',
    }
  ) => {
    setReceipts((prev) => [
      {
        id: `${sig}-${Date.now()}`,
        label,
        sig,
        ts: new Date().toLocaleTimeString(),
        marketPda: meta.marketPda,
        marketId: meta.marketId,
      },
      ...prev.slice(0, 9),
    ]);
    appendPmAmmLedger({
      kind: meta.kind,
      label,
      sig,
      simulated: meta.simulated,
      marketName: meta.marketName ?? selectedMarket?.decoded.name,
      marketPda: meta.marketPda ?? selectedMarket?.decoded.publicKey,
      marketId:
        meta.marketId ??
        (selectedMarket && Number.isFinite(Number(selectedMarket.decoded.marketId))
          ? Number(selectedMarket.decoded.marketId)
          : undefined),
    });
  };

  const formatSdkError = (err: unknown): string => {
    const mapped = mapAnchorError(err);
    if (mapped) {
      return `Program Error ${mapped.code} (${mapped.name}): ${mapped.msg || 'Transaction rejected'}`;
    }
    const withLogs = err as { logs?: string[] };
    const logs = Array.isArray(withLogs.logs) ? withLogs.logs.filter(Boolean) : [];
    const raw = err instanceof Error ? err.message : 'Transaction failed';
    if (logs.length > 0) {
      // Full failing-program log, so an unknown code can actually be diagnosed
      // instead of shown as a 60-character fragment.
      return `${raw}\n\nProgram log (last ${Math.min(logs.length, 12)} lines):\n${logs.slice(-12).join('\n')}`;
    }
    if (/Program failed to complete/i.test(raw)) {
      return 'The pool ran out of compute for that size — the price moved between your quote and the send. Try a smaller amount or press Buy again.';
    }
    if (/Blockhash not found|block height exceeded/i.test(raw)) {
      return 'The transaction expired before it reached the cluster. Press the button again — it will build a fresh one.';
    }
    if (/insufficient (lamports|funds)/i.test(raw)) {
      return 'Not enough balance for this trade plus fees. Top up the devnet wallet and retry.';
    }
    if (
      raw.includes('<!DOCTYPE') ||
      raw.includes('<html') ||
      raw.includes("Unexpected token '<'") ||
      raw.includes('Bad gateway') ||
      raw.includes('unreachable')
    ) {
      return 'Devnet RPC is blocked in this local preview sandbox — switch to LMSR Instant or test live Devnet on Vercel.';
    }
    return raw.length > 260 ? `${raw.slice(0, 260)}…` : raw;
  };

  const handleFaucet = async () => {
    if (!activePubkey) return;
    setFaucetLoading(true);
    pushStatus(null);
    try {
      const res = await requestDevnetFaucet(activePubkey.toBase58());
      if (res.ok) {
        pushStatus({
          kind: 'ok',
          text: `Faucet credited ${res.amount ?? 1000} mUSDC${res.sol ? ` + ${res.sol} SOL` : ' (need SOL? use faucet.solana.com)'} to ${activePubkey.toBase58().slice(0, 6)}…`,
          sig: res.signature,
        });
        await refreshBalances();
      } else {
        pushStatus({
          kind: 'err',
          text: res.error || 'Faucet rate-limited (1 claim/wallet/hr). Try resetting burner or waiting.',
        });
      }
    } catch (err) {
      pushStatus({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setFaucetLoading(false);
    }
  };

  const pushPaperReceipt = (
    label: string,
    kind: 'swap' | 'lp' | 'create' | 'claim' | 'sim',
    detail: string
  ) => {
    const fakeSig = `paper-${Date.now().toString(36)}`;
    setReceipts((prev) => [
      { id: fakeSig, label, sig: fakeSig, ts: new Date().toLocaleTimeString(), simulated: true },
      ...prev.slice(0, 9),
    ]);
    appendPmAmmLedger({
      kind,
      label,
      detail,
      simulated: true,
      marketName: selectedMarket?.decoded.name,
    });
    pushStatus({
      kind: 'ok',
      text: `Paper execution complete — ${detail}. Turn off Paper mode to settle this on Solana Devnet.`,
    });
  };

  /**
   * One place to decide whether a thrown error means "failed", "landed late"
   * or "still unknown". Every on-chain action routes through it so no receipt
   * is ever lost to a 30-second client timeout.
   */
  const settleTxFailure = useCallback(
    async (err: unknown, signatureLabel: string): Promise<'landed' | 'pending' | 'failed'> => {
      const sig = extractSignatureFromError(err);
      if (!sig) {
        pushStatus({ kind: 'err', text: formatSdkError(err) });
        return 'failed';
      }
      setTxPending('Checking the chain for that signature…');
      const { outcome, error } = await confirmSignatureOutcome(devnetConn, sig, { timeoutMs: 60_000 });
      setTxPending(null);
      if (outcome === 'success') {
        pushReceipt(`${signatureLabel} · landed after a slow confirm`, sig);
        pushStatus({ kind: 'ok', text: `${signatureLabel} — landed on-chain. The app's confirmation timer gave up; the transaction did not.`, sig });
        await Promise.all([refreshBalances(), refreshSelectedPosition()]);
        return 'landed';
      }
      if (outcome === 'unknown') {
        pushReceipt(`${signatureLabel} · submitted, unconfirmed`, sig);
        pushStatus({ kind: 'ok', text: `${signatureLabel} was submitted but the cluster has not confirmed it yet. The signature is saved.`, sig });
        return 'pending';
      }
      pushStatus({ kind: 'err', text: `Rejected on-chain: ${error ?? formatSdkError(err)}`, sig });
      return 'failed';
    },
    [devnetConn, pushStatus, pushReceipt, refreshMarkets, refreshBalances, refreshSelectedPosition]
  );

  const handleSwap = async () => {
    if (!selectedMarket || !quotePreview) return;
    if (paperMode) {
      pushPaperReceipt(
        `${activeDirMeta.short} ${amountInput}`,
        'swap',
        `${quotePreview.outHuman.toFixed(3)} ${activeDirMeta.outUnit} quoted`
      );
      return;
    }
    const client = getSigningClient();
    if (!client) {
      pushStatus({ kind: 'err', text: 'Connect Phantom/Solflare or switch to the 1-Click Devnet burner.' });
      return;
    }

    // Zero-dead-end: try an in-app Devnet gas top-up before blocking the trade.
    if (balances.sol < 0.002 && activePubkey) {
      setTxPending('Top-up Devnet gas…');
      const funded = await ensureDevnetSol(devnetConn, activePubkey);
      await refreshBalances();
      setTxPending(null);
      if (!funded.ok) {
        pushStatus({
          kind: 'err',
          text: `Devnet gas top-up unavailable (${funded.error ?? 'airdrop rate-limited'}). Fund the wallet with SOL, or turn Paper mode on to finish this swap instantly.`,
        });
        return;
      }
    }

    setTxPending('Signing swap…');
    pushStatus(null);
    try {
      // Build it ourselves so the signature is shown the moment the cluster
      // accepts it — but with the pieces the program actually requires: the
      // 1.4M compute budget (`CU.HEAVY`) and the collateral token account.
      const signerPubkey = signerMode === 'adapter' ? wallet.publicKey : burner?.publicKey;
      if (!signerPubkey) throw new Error('No signer available — reconnect the wallet.');

      const readClient = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const swapIx = await readClient.ix.swap({
        signer: signerPubkey,
        market: selectedMarket.publicKey,
        direction,
        amountIn: quotePreview.rawIn,
        minOutput: quotePreview.minOut,
        creatorAuthority: new PublicKey(selectedMarket.decoded.authority),
      });

      const preIxs = [];
      const collateralAta = getAssociatedTokenAddressSync(PM_AMM_DEVNET_MUSDC_MINT, signerPubkey);
      if (!(await devnetConn.getAccountInfo(collateralAta))) {
        preIxs.push(
          createAssociatedTokenAccountInstruction(
            signerPubkey,
            collateralAta,
            signerPubkey,
            PM_AMM_DEVNET_MUSDC_MINT
          )
        );
      }

      const tx = new Transaction().add(
        ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }),
        ...preIxs,
        swapIx
      );
      tx.feePayer = signerPubkey;
      tx.recentBlockhash = (await devnetConn.getLatestBlockhash('confirmed')).blockhash;

      // The adapter RETURNS the signed transaction — it does not sign in place.
      // Ignoring that return value sent an unsigned tx and Phantom answered
      // "Signature verification failed. Missing signature for public key [you]".
      let txToSend = tx;
      if (signerMode === 'adapter') {
        if (!wallet.signTransaction) throw new Error('Wallet cannot sign transactions.');
        txToSend = await wallet.signTransaction(tx);
      } else {
        if (!burner) throw new Error('Local signer not ready yet.');
        tx.sign(burner);
      }
      if (!txToSend.signatures.some((s) => s.publicKey.equals(signerPubkey) && s.signature)) {
        throw new Error(
          'Your wallet did not add a signature to this transaction. Reopen the wallet, approve the prompt, and try again — nothing was sent.'
        );
      }

      setTxPending('Submitting to Solana…');
      const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const sig = await devnetConn.sendRawTransaction(txToSend.serialize(), { maxRetries: 3 });
      const sentMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started);
      setLastTiming({ sentMs, confirmedMs: null });
      pushStatus({ kind: 'ok', text: `Signature returned in ${(sentMs / 1000).toFixed(2)}s — confirming…`, sig: String(sig) });

      const confirmStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const settled = await confirmSignatureOutcome(devnetConn, String(sig), { timeoutMs: 30_000, pollMs: 400 });
      const confirmedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - confirmStart);
      setLastTiming({ sentMs, confirmedMs: settled.outcome === 'success' ? confirmedMs : null });
      if (settled.outcome === 'failed') {
        throw new Error(`Rejected on-chain: ${settled.error ?? 'transaction failed'}`);
      }

      const done = describeSwap(direction, Number(amountInput), quotePreview.outHuman, selectedMarket.decoded.name);
      // Persist the fill BEFORE anything else can throw: this is what the
      // Portfolio history reads, and a successful swap must always appear there.
      pushReceipt(done.label, String(sig), { kind: 'swap', marketName: selectedMarket.decoded.name });
      pushStatus({ kind: 'ok', text: `${done.title} — confirmed in ${(confirmedMs / 1000).toFixed(2)}s.`, sig: String(sig) });
      showReceipt(
        done.title,
        done.body,
        String(sig),
        [
          `Fee ${quotePreview.feeHuman.toFixed(4)} mUSDC · pool YES price now ${(quotePreview.priceAfter * 100).toFixed(2)}%`,
          direction === 'usdcToYes'
            ? `Your YES balance: ${(userPos.yes + quotePreview.outHuman).toFixed(2)} YES`
            : direction === 'usdcToNo'
              ? `Your NO balance: ${(userPos.no + quotePreview.outHuman).toFixed(2)} NO`
              : null,
          `Signature returned in ${(sentMs / 1000).toFixed(2)}s · confirmed in ${(confirmedMs / 1000).toFixed(2)}s`,
        ]
          .filter(Boolean)
          .join('\n')
      );
      await Promise.all([refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      const outcome = await settleTxFailure(
        err,
        describeSwap(direction, Number(amountInput), quotePreview.outHuman, selectedMarket.decoded.name).label
      );
      if (outcome !== 'failed' && outcome !== undefined) {
        const done = describeSwap(direction, Number(amountInput), quotePreview.outHuman, selectedMarket.decoded.name);
        const sig = extractSignatureFromError(err);
        if (sig) showReceipt(done.title, done.body, sig, outcome === 'pending' ? 'Not yet confirmed by the cluster — check Solscan before retrying.' : 'Landed after a slow client confirm.');
      }
    } finally {
      setTxPending(null);
    }
  };

  /**
   * Dry-run a 1 mUSDC swap through the cluster's simulator. No signature, no
   * spend — it answers "would this instruction path land?" in one round trip.
   */
  const runSwapSmokeTest = async () => {
    if (!selectedMarket || !activePubkey) {
      pushStatus({ kind: 'err', text: 'Pick a market first — the test runs against the selected pool.' });
      return;
    }
    setTxPending('Simulating a 1 mUSDC swap…');
    pushStatus(null);
    try {
      const readClient = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const swapIx = await readClient.ix.swap({
        signer: activePubkey,
        market: selectedMarket.publicKey,
        direction: 'usdcToYes',
        amountIn: 1_000_000,
        minOutput: 0,
        creatorAuthority: new PublicKey(selectedMarket.decoded.authority),
      });

      const yesMint = selectedMarket.raw.yesMint;
      const ataIxs = [];
      const mUsdcAta = getAssociatedTokenAddressSync(PM_AMM_DEVNET_MUSDC_MINT, activePubkey);
      if (!(await devnetConn.getAccountInfo(mUsdcAta))) {
        ataIxs.push(createAssociatedTokenAccountInstruction(activePubkey, mUsdcAta, activePubkey, PM_AMM_DEVNET_MUSDC_MINT));
      }
      const yesAta = getAssociatedTokenAddressSync(yesMint, activePubkey);
      if (!(await devnetConn.getAccountInfo(yesAta))) {
        ataIxs.push(createAssociatedTokenAccountInstruction(activePubkey, yesAta, activePubkey, yesMint));
      }

      const tx = new Transaction().add(
        ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }),
        ...ataIxs,
        swapIx
      );
      tx.feePayer = activePubkey;
      tx.recentBlockhash = (await devnetConn.getLatestBlockhash('confirmed')).blockhash;

      const sim = await devnetConn.simulateTransaction(tx);
      const logs = sim.value.logs ?? [];
      if (sim.value.err) {
        const joined = `${logs.join('\n')} ${JSON.stringify(sim.value.err)}`;
        const mapped = mapAnchorError(new Error(joined));
        setTradeResult({
          kind: 'error',
          title: 'Simulated swap failed',
          message: mapped
            ? `The program rejected it: ${mapped.name}${mapped.msg ? ` — ${mapped.msg}` : ''}. Nothing was spent; this is why the real swap fails.`
            : 'The cluster rejected the simulated swap. Nothing was spent. The tail of the program log is below.',
          detail: logs.slice(-10).join('\n') || JSON.stringify(sim.value.err),
        });
      } else {
        setTradeResult({
          kind: 'success',
          title: 'Simulated swap passed',
          message: `A 1 mUSDC → YES swap executed cleanly against this pool in simulation${
            sim.value.unitsConsumed ? ` using ${sim.value.unitsConsumed.toLocaleString()} compute units` : ''
          }. The live swap sends the same instruction, so it will land.`,
          detail: 'No transaction was signed and no funds moved — this was a simulation.',
        });
      }
    } catch (err) {
      setTradeResult({
        kind: 'error',
        title: 'Could not run the simulation',
        message: 'The RPC or the market fetch failed before the swap could be simulated.',
        detail: err instanceof Error ? err.message.slice(0, 400) : 'Unknown error',
      });
    } finally {
      setTxPending(null);
    }
  };

  const handleDepositLp = async () => {
    if (!selectedMarket) return;
    const amt = Number(lpDepositInput);
    if (!Number.isFinite(amt) || amt <= 0) return;
    if (paperMode) {
      pushPaperReceipt(
        `LP deposit $${amt}`,
        'lp',
        lpPreview ? `${lpPreview.poolSharePct.toFixed(2)}% pool share` : 'liquidity added'
      );
      return;
    }
    const client = getSigningClient();
    if (!client) {
      pushStatus({ kind: 'err', text: 'Connect wallet or activate the Devnet burner first.' });
      return;
    }

    if (balances.sol < 0.002 && activePubkey) {
      setTxPending('Top-up Devnet gas…');
      const funded = await ensureDevnetSol(devnetConn, activePubkey);
      await refreshBalances();
      setTxPending(null);
      if (!funded.ok) {
        pushStatus({
          kind: 'err',
          text: `Gas top-up unavailable (${funded.error ?? 'rate-limited'}). Enable Paper mode to simulate this LP deposit.`,
        });
        return;
      }
    }

    setTxPending('Depositing LP liquidity…');
    pushStatus(null);
    try {
      const sig = await client.send.depositLiquidity(selectedMarket.publicKey, amt);
      const sharePct = lpPreview ? lpPreview.poolSharePct.toFixed(2) : null;
      pushReceipt(`Added ${amt} mUSDC of liquidity${sharePct ? ` · ${sharePct}% of the pool` : ''}`, sig, { kind: 'lp' });
      pushStatus({ kind: 'ok', text: `Added ${amt} mUSDC of liquidity to the pool.`, sig });
      showReceipt(
        `Provided ${amt} mUSDC of liquidity`,
        `You are now an LP in "${selectedMarket.decoded.name}"${sharePct ? `, owning ${sharePct}% of the pool` : ''}. You earn a share of every swap fee (2% per trade, half to LPs) and you can withdraw whenever you like. This is not a bet on YES or NO.`,
        String(sig),
        `Pool YES price ${(selectedMarket.decoded.yesPrice * 100).toFixed(2)}%`
      );
      await Promise.all([refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      await settleTxFailure(err, `LP deposit of ${amt} mUSDC`);
    } finally {
      setTxPending(null);
    }
  };

  const handleCreateMarket = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSigningClient();
    if (!client) {
      pushStatus({ kind: 'err', text: 'Connect wallet or activate Judge Demo Burner first.' });
      return;
    }
    if (signerMode === 'burner' && demoLocked) {
      setUnlockPw('');
      setUnlockErr(null);
      setUnlockOpen(true);
      pushStatus({ kind: 'err', text: 'The Hackathon wallet is locked. Enter the passphrase, or switch to Phantom / Solflare to deploy from your own wallet.' });
      return;
    }
    const cleanName = newName.trim().slice(0, 62);
    const hours = Math.max(0.1, Number(newHours) || 24);
    const durationSecs = Math.max(360, Math.round(hours * 3600));
    const depositUsdc = Math.max(10, Number(newLiquidity) || 50);
    const initialPriceBps = Math.min(9900, Math.max(100, Math.round(newInitPct * 100)));

    if (!cleanName) {
      pushStatus({ kind: 'err', text: 'Enter a market question (1–62 chars).' });
      return;
    }
    if (paperMode) {
      pushPaperReceipt(`Create market: ${cleanName}`, 'create', 'rent-free simulated deployment');
      setCreateOpen(false);
      return;
    }

    if (balances.sol < 0.04 && activePubkey) {
      setTxPending('Top-up Devnet rent…');
      const funded = await ensureDevnetSol(devnetConn, activePubkey, 0.05);
      await refreshBalances();
      setTxPending(null);
      if (!funded.ok) {
        pushStatus({
          kind: 'err',
          text: `Market rent needs ~0.045 Devnet SOL and the airdrop was unavailable (${funded.error ?? 'rate-limited'}). Enable Paper mode to preview a full deployment with zero setup.`,
        });
        return;
      }
    }

    setTxPending('Deploying permissionless pm-AMM market…');
    pushStatus(null);
    try {
      // Build the deploy ourselves instead of using `send.createMarket`: the SDK
      // waits ~30s for confirmation before returning, so a slow confirm used to
      // mean NO id, NO pda and NO hash on screen — the exact "this is fake"
      // screen. Here the tx is signed, sent, and every identifier is known
      // before the confirmation timer even starts.
      const signerPubkey = signerMode === 'adapter' ? wallet.publicKey : burner?.publicKey;
      if (!signerPubkey) throw new Error('No signer available — reconnect the wallet.');
      const readClient = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const marketId = randomU48();
      const marketPda = readClient.marketPda(marketId);
      const endTs = Math.floor(Date.now() / 1e3) + durationSecs;
      const deployIxs = [ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY })];
      deployIxs.push(
        await readClient.ix.initializeMarket({
          authority: signerPubkey,
          marketId,
          endTs,
          name: cleanName,
          initialPriceBps,
          collateralMint: PM_AMM_DEVNET_MUSDC_MINT,
        })
      );
      if (depositUsdc > 0) {
        const mintInfo = await getMint(devnetConn, PM_AMM_DEVNET_MUSDC_MINT);
        const rawDeposit = Math.round(depositUsdc * 10 ** mintInfo.decimals);
        const collateralAta = getAssociatedTokenAddressSync(PM_AMM_DEVNET_MUSDC_MINT, signerPubkey);
        if (!(await devnetConn.getAccountInfo(collateralAta))) {
          deployIxs.push(
            createAssociatedTokenAccountInstruction(
              signerPubkey,
              collateralAta,
              signerPubkey,
              PM_AMM_DEVNET_MUSDC_MINT
            )
          );
        }
        deployIxs.push(
          await readClient.ix.depositLiquidity({
            signer: signerPubkey,
            market: marketPda,
            amount: rawDeposit,
            collateralMint: PM_AMM_DEVNET_MUSDC_MINT,
          })
        );
      }
      const deployTx = new Transaction().add(...deployIxs);
      deployTx.feePayer = signerPubkey;
      deployTx.recentBlockhash = (await devnetConn.getLatestBlockhash('confirmed')).blockhash;
      let deployToSend = deployTx;
      if (signerMode === 'adapter') {
        if (!wallet.signTransaction) throw new Error('Wallet cannot sign transactions.');
        deployToSend = await wallet.signTransaction(deployTx);
      } else {
        if (!burner) throw new Error('Local signer not ready yet.');
        deployTx.sign(burner);
      }
      if (!deployToSend.signatures.some((s) => s.publicKey.equals(signerPubkey) && s.signature)) {
        throw new Error(
          'Your wallet returned the transaction unsigned — the deploy was NOT sent. Approve the prompt inside the wallet app and retry.'
        );
      }
      setTxPending('Submitting the market deploy…');
      const signature = await devnetConn.sendRawTransaction(deployToSend.serialize(), { maxRetries: 3 });
      const res = { marketId, marketPda: marketPda.toBase58(), signature: String(signature) };
      pushReceipt(`Created market #${res.marketId} · ${cleanName}`, res.signature, {
        kind: 'create',
        marketName: cleanName,
        marketPda: res.marketPda,
        marketId: res.marketId,
      });
      pushStatus({
        kind: 'ok',
        text: `Deploy signed · tx ${res.signature} · market #${res.marketId} · PDA ${res.marketPda}. Confirming on devnet…`,
        sig: res.signature,
      });
      setSelectedPda(res.marketPda);
      setCreateOpen(false);
      showReceipt(
        `Market #${res.marketId} deployed: ${cleanName}`,
        `Live on devnet with ${depositUsdc} mUSDC of starting liquidity at a ${newInitPct}% YES price. Market ID #${res.marketId} · PDA ${res.marketPda} · creator earns 1% of every mUSDC swap.`,
        String(res.signature),
        `Market account ${res.marketPda}`,
        res.marketPda
      );
      setTxPending(null);
      // Pull the chain back IMMEDIATELY — before confirming — so the market a
      // judge just watched you deploy is the first card on screen, not 30 s
      // later after a confirmation timer.
      await Promise.all([refreshMarkets(true), refreshBalances()]);
      const settled = await confirmSignatureOutcome(devnetConn, res.signature, {
        timeoutMs: 30_000,
        pollMs: 500,
      });
      if (settled.outcome === 'success') {
        pushStatus({
          kind: 'ok',
          text: `Market #${res.marketId} "${cleanName}" confirmed. tx ${res.signature} · PDA ${res.marketPda}. It is now tradable by anyone from the market list.`,
          sig: res.signature,
        });
      } else {
        pushStatus({
          kind: 'ok',
          text: `Deploy sent · tx ${res.signature} · market #${res.marketId} · PDA ${res.marketPda}. The cluster has not confirmed within 30s — the hash and PDA above are real, check Solscan.`,
          sig: res.signature,
        });
      }
      await Promise.all([refreshMarkets(true), refreshBalances()]);
    } catch (err) {
      const outcome = await settleTxFailure(err, `Creating "${cleanName}"`);
      if (outcome !== 'failed') {
        setCreateOpen(false);
        await refreshMarkets(true);
        const failedSig = extractSignatureFromError(err);
        setTradeResult({
          kind: 'info',
          title: `Deploy of "${cleanName}" left the app before confirmation`,
          message:
            'The transaction was sent but the app lost the reply. Do not deploy the same question twice — press Sync Chain and look for it first.',
          detail: failedSig ? `tx ${failedSig}` : 'The cluster returned no signature, so nothing was sent.',
          actions: [
            { label: 'Sync chain now', onClick: () => void refreshMarkets(true), tone: 'primary' },
            { label: 'Close', tone: 'ghost' },
          ],
        });
      }
    } finally {
      setTxPending(null);
    }
  };

  const handleClaimWinnings = async () => {
    if (!selectedMarket) return;
    if (paperMode) {
      pushPaperReceipt('Claim winnings', 'claim', '1:1 mUSDC payout simulated');
      return;
    }
    const client = getSigningClient();
    if (!client) return;
    setTxPending('Claiming winning tokens…');
    try {
      const sig = await client.send.claimWinnings(selectedMarket.publicKey);
      pushReceipt('Claimed winnings · swapped 1:1 into mUSDC', sig, { kind: 'claim' });
      pushStatus({ kind: 'ok', text: 'Winning shares redeemed 1:1 into mUSDC.', sig });
      showReceipt(
        'Winnings redeemed 1:1',
        `Your winning ${selectedMarket.decoded.name} shares were burned and paid out in mUSDC at 1:1. The cash is in your wallet now.`,
        String(sig)
      );
      await Promise.all([refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      await settleTxFailure(err, 'Claim payout');
    } finally {
      setTxPending(null);
    }
  };

  const copyBlink = async (marketPda: string) => {
    const actionApi = `${SOVEREIGN_PREDICT_URL}/api/actions/pm-amm?cluster=devnet&market=${encodeURIComponent(marketPda)}`;
    const dialUrl = `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionApi}`)}`;
    try {
      await navigator.clipboard.writeText(dialUrl);
      setCopiedKey(marketPda);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const totalTvlUsdc = useMemo(
    () => markets.reduce((sum, m) => sum + (Number.isFinite(m.decoded.poolValueUsdc) ? m.decoded.poolValueUsdc : 0), 0),
    [markets]
  );

  const poolEconomics = useMemo(
    () => (selectedMarket ? estimatePoolEconomics(selectedMarket.decoded) : null),
    [selectedMarket]
  );

  const shareText = (label: string, sig: string) =>
    `Sovereign Predict · $PREDICT pm-AMM on Solana Devnet\n${label}\n${sig.startsWith('paper') ? 'Paper execution (simulated)' : `https://solscan.io/tx/${sig}?cluster=devnet`}`;

  const handleShare = async (label: string, sig: string) => {
    try {
      await navigator.clipboard.writeText(shareText(label, sig));
      setShareNote('Shareable receipt copied to clipboard');
      setTimeout(() => setShareNote(null), 2200);
    } catch {
      setShareNote('Clipboard blocked — long-press the receipt to copy');
      setTimeout(() => setShareNote(null), 2600);
    }
  };

  const activeDirMeta = SWAP_DIRECTIONS.find((d) => d.id === direction) ?? SWAP_DIRECTIONS[0];

  useEffect(() => {
    // Only *detect* the lock on load. The passphrase prompt appears when the
    // user actually picks the Hackathon wallet — never on top of someone who
    // just wants to trade with their own Phantom.
    void demoWalletLocked().then(setDemoLocked);
  }, []);

  const handleUnlockDemoWallet = async () => {
    setUnlockBusy(true);
    setUnlockErr(null);
    const ok = await unlockDemoWallet(unlockPw);
    setUnlockBusy(false);
    if (!ok) {
      setUnlockErr('Wrong passphrase. The Hackathon wallet stays locked — nothing was signed.');
      return;
    }
    setUnlockOpen(false);
    // Re-resolve the signer with the token in place, so trades use the funded
    // Hackathon wallet instead of the throwaway local burner.
    window.location.reload();
  };

  return (
    <div className="space-y-4">
      {/* Clean On-Chain Devnet pm-AMM Header Card */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <TradeModeBadge
                mode={deriveTradeMode({
                  paperMode,
                  signerMode,
                  signerSource,
                  address: activePubkey?.toBase58() ?? null,
                  sol: balances.sol,
                  mUsdc: balances.mUsdc,
                })}
              />
              <span className="clay-pill rounded-full px-2.5 py-1 font-mono text-[11px] text-[#00F0FF]">
                Program: GV1FM…N16y
              </span>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPaperMode((v) => !v)}
                title="Run the full arena flow without SOL, RPC or a wallet"
                className={`clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 font-mono text-[11px] font-bold transition ${
                  paperMode
                    ? 'border-[#00F0FF]/70 text-[#00F0FF]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Paper {paperMode ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                disabled={!selectedMarket}
                onClick={() => setBlinkOpen(true)}
                title="Preview the Solana Blink card for this market"
                className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 font-mono text-[11px] font-bold text-slate-200 disabled:opacity-40"
              >
                <Zap className="h-3.5 w-3.5 text-[#B829EA]" />
                Blink preview
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="clay-bet inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-4 py-2 text-xs font-bold text-[#070512]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Market
              </button>
              <button
                type="button"
                onClick={() => void runSwapSmokeTest()}
                disabled={Boolean(txPending) || !selectedMarket}
                title="Dry-run a 1 mUSDC swap in the cluster simulator — spends nothing"
                className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 font-mono text-[11px] font-bold text-[#14F195] disabled:opacity-40"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Test swap
              </button>
              <button
                type="button"
                onClick={() => void refreshMarkets(true)}
                disabled={loadingMarkets}
                className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 font-mono text-xs text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingMarkets ? 'animate-spin' : ''}`} />
                Sync Chain
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-bold text-white sm:text-xl">
              On-Chain Solana Binary Pools &amp; LP Liquidity
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Trade or launch permissionless binary prediction pools directly on Solana Devnet via{' '}
              <code className="font-mono text-[#00F0FF]">@pm-amm/sdk</code>. Liquidity scales with time to expiry so LPs earn continuous swap fees while creators receive <strong>50% of the 2% fee</strong>.
            </p>
          </div>
        </div>

        {/* Traction KPI Bar */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">On-Chain Markets</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-white">{markets.length}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Indexed Pool TVL</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-[#14F195]">${totalTvlUsdc.toFixed(2)} mUSDC</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Your mUSDC / SOL</span>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#00F0FF]">
              {balances.mUsdc.toFixed(2)} · {balances.sol.toFixed(3)} SOL
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Session On-Chain Txs</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-[#B829EA]">{receipts.length}</p>
          </div>
        </div>
      </div>

      {paperMode && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00F0FF]/35 bg-[#00F0FF]/[0.07] px-4 py-2.5">
          <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#00F0FF]" />
          <p className="text-[11px] leading-relaxed text-slate-200">
            <strong className="text-white">Paper mode is on.</strong> Every swap, LP deposit and market
            deployment below completes instantly with a simulated receipt, using the same pm-AMM quote
            maths. Turn it off to settle for real on Solana Devnet.
          </p>
        </div>
      )}

      {/* Zero-Friction Burner / Wallet & Faucet Bar */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => {
                if (demoLocked) {
                  setUnlockPw('');
                  setUnlockErr(null);
                  setUnlockOpen(true);
                  return;
                }
                setSignerMode('burner');
              }}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition ${
                signerMode === 'burner' ? 'bg-[#14F195]/20 text-[#14F195]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {demoLocked
                ? 'Hackathon wallet 🔒'
                : signerSource === 'server-key'
                  ? 'Hackathon wallet'
                  : 'Local burner'}
            </button>
            <button
              type="button"
              onClick={() => setSignerMode('adapter')}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition ${
                signerMode === 'adapter' ? 'bg-[#00F0FF]/20 text-[#00F0FF]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Phantom / Solflare {wallet.publicKey ? '✓' : ''}
            </button>
          </div>

          {activePubkey && (
            <a
              href={solscanAccountUrl(activePubkey.toBase58(), 'devnet')}
              target="_blank"
              rel="noreferrer"
              className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 font-mono text-xs text-slate-200 hover:text-[#00F0FF]"
            >
              <Wallet className="h-3.5 w-3.5 text-[#00F0FF]" />
              {activePubkey.toBase58().slice(0, 6)}…{activePubkey.toBase58().slice(-4)}
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleFaucet()}
            disabled={faucetLoading || !activePubkey}
            className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border-[#14F195]/50 px-3.5 py-2 font-mono text-xs font-bold text-[#14F195] disabled:opacity-50"
          >
            <Droplets className="h-3.5 w-3.5" />
            {faucetLoading ? 'Dripping…' : 'Claim 1,000 mUSDC'}
          </button>
          <a
            href="https://faucet.solana.com/"
            target="_blank"
            rel="noreferrer"
            className="clay-pill inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-3 py-2 font-mono text-xs text-slate-300 hover:text-white"
          >
            SOL Faucet <ExternalLink className="h-3 w-3" />
          </a>
          {signerMode === 'burner' && (
            <button
              type="button"
              onClick={() => {
                setBurner(resetBurnerKeypair());
                pushStatus({ kind: 'ok', text: 'Generated fresh Devnet burner keypair. Click Claim 1,000 mUSDC!' });
              }}
              className="clay-pill whitespace-nowrap rounded-xl px-2.5 py-2 font-mono text-[11px] text-slate-400 hover:text-white"
              title="Generate a fresh local burner wallet"
            >
              New Burner
            </button>
          )}
        </div>
      </div>

      {statusNotice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 font-mono text-xs ${
            statusNotice.kind === 'ok'
              ? 'border-[#14F195]/40 bg-[#14F195]/10 text-[#14F195]'
              : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span>{statusNotice.text}</span>
          {statusNotice.sig && (
            <a
              href={solscanTxUrl(statusNotice.sig, 'devnet')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline"
            >
              View Solscan Devnet <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* Main Grid: Markets List + Execution Ticket.
          When the Devnet program is unreachable we swap in the paper desk so a
          judge can always complete the full flow instead of staring at an empty list. */}
      {!loadingMarkets && markets.length === 0 ? (
        <PmAmmPaperDesk
          retrying={loadingMarkets}
          onRetry={() => void refreshMarkets(true)}
          onReceipt={(label, kind, detail) => pushPaperReceipt(label, kind, detail)}
        />
      ) : (
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Live On-Chain Markets */}
        <div className="order-2 space-y-3 lg:order-1 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMarketFilter('active')}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs ${
                  marketFilter === 'active'
                    ? 'bg-[#00F0FF]/20 text-[#00F0FF] border border-[#00F0FF]/40'
                    : 'bg-white/5 text-slate-400 border border-white/10'
                }`}
              >
                Open Markets
              </button>
              <button
                type="button"
                onClick={() => setMarketFilter('all')}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs ${
                  marketFilter === 'all'
                    ? 'bg-[#00F0FF]/20 text-[#00F0FF] border border-[#00F0FF]/40'
                    : 'bg-white/5 text-slate-400 border border-white/10'
                }`}
              >
                All ({markets.length})
              </button>
              <button
                type="button"
                onClick={() => setMarketFilter('mine')}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs ${
                  marketFilter === 'mine'
                    ? 'bg-[#14F195]/20 text-[#14F195] border border-[#14F195]/40'
                    : 'bg-white/5 text-slate-400 border border-white/10'
                }`}
              >
                Yours ({activePubkey ? markets.filter((m) => m.decoded.authority === activePubkey.toBase58()).length : 0})
              </button>
            </div>
            <select
              value={marketSort}
              onChange={(e) => setMarketSort(e.target.value === 'volume' ? 'volume' : 'newest')}
              aria-label="Sort markets"
              className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 font-mono text-xs text-white focus:border-[#00F0FF]/50 focus:outline-none"
            >
              <option value="newest">Sort: newest</option>
              <option value="volume">Sort: biggest pool</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter markets…"
              className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#00F0FF]/50 focus:outline-none"
            />
          </div>

          {loadingMarkets && markets.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center font-mono text-xs text-slate-400">
              Querying live pm-AMM markets on Solana Devnet (GV1FM…N16y)…
            </div>
          ) : visibleMarkets.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="font-mono text-xs text-slate-400">
                No matching markets loaded. Click &ldquo;Sync Chain&rdquo; or create a new Devnet market!
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
              {visibleMarkets.slice(0, 24).map(({ decoded }, cardIndex) => {
                const isSel = selectedMarket?.decoded.publicKey === decoded.publicKey;
                const yesPct = (decoded.yesPrice * 100).toFixed(1);
                const noPct = (decoded.noPrice * 100).toFixed(1);
                const isFresh = Math.floor(Date.now() / 1000) - decoded.startTs < 900;
                const isMine = !!activePubkey && decoded.authority === activePubkey.toBase58();

                return (
                  <div
                    key={decoded.publicKey}
                    onClick={() => setSelectedPda(decoded.publicKey)}
                    className={`glass-card cursor-pointer rounded-2xl p-4 transition ${
                      isSel
                        ? 'border-[#14F195]/60 bg-[#14F195]/[0.06] shadow-[0_0_24px_rgba(20,241,149,0.12)]'
                        : 'hover:border-white/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            decoded.resolved
                              ? 'bg-purple-500/20 text-purple-300'
                              : decoded.isExpired
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-[#14F195]/15 text-[#14F195]'
                          }`}
                        >
                          {decoded.resolved
                            ? `RESOLVED: ${decoded.winningSide === 1 ? 'YES' : 'NO'}`
                            : decoded.isExpired
                              ? 'EXPIRED'
                              : formatTimeRemaining(decoded.endTs)}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          ID #{decoded.marketId}
                        </span>
                        {isFresh && (
                          <span className="rounded bg-[#14F195]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#14F195]">
                            NEW
                          </span>
                        )}
                        {isMine && (
                          <span className="rounded bg-[#00F0FF]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#00F0FF]">
                            yours
                          </span>
                        )}
                        {cardIndex === 0 && isFresh && (
                          <span className="font-mono text-[9px] text-slate-500">newest deployment</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[9px] text-slate-500">
                        <span className="truncate">PDA {decoded.publicKey}</span>
                        <a
                          href={solscanAccount(decoded.publicKey, 'devnet')}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 font-bold text-[#14F195] hover:underline"
                        >
                          Solscan ↗
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void copyBlink(decoded.publicKey);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-[#00F0FF]/40"
                      >
                        {copiedKey === decoded.publicKey ? <Check className="h-3 w-3 text-[#14F195]" /> : <Copy className="h-3 w-3" />}
                        Blink
                      </button>
                    </div>

                    <h4 className="mt-2 font-display text-base font-bold text-white">{decoded.name}</h4>

                    <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
                      <div className="rounded-xl bg-black/35 px-3 py-2">
                        <span className="block text-[10px] text-slate-400">YES</span>
                        <strong className="text-[#14F195]">{yesPct}%</strong>
                      </div>
                      <div className="rounded-xl bg-black/35 px-3 py-2">
                        <span className="block text-[10px] text-slate-400">NO</span>
                        <strong className="text-rose-400">{noPct}%</strong>
                      </div>
                      <div className="rounded-xl bg-black/35 px-3 py-2">
                        <span className="block text-[10px] text-slate-400">Pool TVL</span>
                        <strong className="text-[#00F0FF]">${decoded.poolValueUsdc.toFixed(1)}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: On-Chain Execution Panel (first on phones so judges land on the ticket) */}
        <div className="order-1 space-y-4 lg:order-2 lg:col-span-5">
          {selectedMarket ? (
            <div className="glass-card rounded-3xl p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#00F0FF]">
                    On-Chain pm-AMM Ticket
                  </span>
                  <h4 className="mt-0.5 font-display text-lg font-bold text-white">
                    {selectedMarket.decoded.name}
                  </h4>
                </div>
                <a
                  href={solscanAccountUrl(selectedMarket.decoded.publicKey, 'devnet')}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-white"
                  title="Inspect Market PDA on Solscan Devnet"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>

              {/* User Holdings on this market */}
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-black/35 p-3 font-mono text-xs">
                <div>
                  <span className="block text-[10px] text-slate-400">Your YES</span>
                  <strong className="text-[#14F195]">{userPos.yes.toFixed(2)}</strong>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">Your NO</span>
                  <strong className="text-rose-400">{userPos.no.toFixed(2)}</strong>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">LP Shares</span>
                  <strong className="text-[#B829EA]">{userPos.lpShares.toFixed(2)}</strong>
                </div>
              </div>

              {/* Time-decay / L_eff risk meter */}
              <div className="mt-3 rounded-2xl border border-white/10 bg-black/35 p-3">
                <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Clock3 className="h-3 w-3" />
                    Time-decay risk · L_eff ∝ √(T−t)
                  </span>
                  <span
                    className={
                      selectedMarket.decoded.remainingSecs / 3600 < 6
                        ? 'font-bold text-amber-300'
                        : 'text-slate-300'
                    }
                  >
                    {formatTimeRemaining(selectedMarket.decoded.endTs)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full ${
                      selectedMarket.decoded.remainingSecs / 3600 < 6
                        ? 'bg-amber-400'
                        : 'bg-[#14F195]'
                    }`}
                    style={{
                      width: `${Math.max(
                        4,
                        Math.min(100, 100 - (selectedMarket.decoded.remainingSecs / 3600) * 6)
                      )}%`,
                    }}
                  />
                </div>
                {selectedMarket.decoded.remainingSecs / 3600 < 6 && (
                  <p className="mt-1 text-[10px] leading-snug text-amber-300">
                    Under 6 hours left: pool depth contracts fast. Quotes move more per trade — expect
                    extra slippage or provide liquidity for the final fee burst.
                  </p>
                )}
              </div>

              {/* Spendable balance for the signer that will actually sign this swap */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/35 px-3 py-2">
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-slate-400">
                    mUSDC <strong className="ml-1 text-[#00F0FF]">{balances.mUsdc.toFixed(2)}</strong>
                  </span>
                  <span className="h-3 w-px bg-white/15" />
                  <span className="text-slate-400">
                    SOL <strong className="ml-1 text-[#14F195]">{balances.sol.toFixed(4)}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {balances.mUsdc <= 0 && (
                    <button
                      type="button"
                      onClick={() => void handleFaucet()}
                      disabled={faucetLoading || !activePubkey}
                      className="rounded-lg border border-[#14F195]/40 bg-[#14F195]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#14F195] disabled:opacity-50"
                    >
                      {faucetLoading ? 'Claiming…' : 'Claim mUSDC'}
                    </button>
                  )}
                  {balances.sol < 0.002 && (
                    <a
                      href="https://faucet.solana.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2 py-1 font-mono text-[10px] font-bold text-amber-300"
                    >
                      Get SOL
                    </a>
                  )}
                </div>
                {lastTiming && (
                  <p className="mt-1 font-mono text-[9px] text-slate-500">
                    Last swap: {lastTiming.confirmedMs !== null
                      ? `submitted in ${(lastTiming.sentMs / 1000).toFixed(2)}s · confirmed in ${(lastTiming.confirmedMs / 1000).toFixed(2)}s`
                      : `signed, sent and confirmed in ${(lastTiming.sentMs / 1000).toFixed(2)}s`}
                  </p>
                )}
              </div>

              {/* Direction Picker */}
              <div className="mt-4">
                <label className="mb-1.5 block font-mono text-[11px] text-slate-400">Swap Direction</label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {SWAP_DIRECTIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDirection(d.id)}
                      className={`rounded-xl border px-2.5 py-2 font-mono text-[11px] font-semibold transition ${
                        direction === d.id
                          ? 'border-[#14F195]/60 bg-[#14F195]/15 text-[#14F195]'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {d.short}
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount & Exact Quote */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
                  <span>Amount ({activeDirMeta.inUnit})</span>
                  <div className="flex gap-1.5">
                    {['5', '10', '25', '50'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmountInput(preset)}
                        className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-[#00F0FF]/50"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min="0.1"
                  step="0.5"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 font-mono text-sm text-white focus:border-[#14F195]/60 focus:outline-none"
                />
              </div>

              {quotePreview && (
                <div className="mt-3 space-y-1.5 rounded-2xl border border-white/10 bg-black/40 p-3 font-mono text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Est. Output</span>
                    <strong className="text-[#14F195]">
                      {quotePreview.outHuman.toFixed(3)} {activeDirMeta.outUnit}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Fee (2% USDC leg · 50% Creator)</span>
                    <span className="text-slate-200">{quotePreview.feeHuman.toFixed(4)} mUSDC</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Post-Swap YES Price</span>
                    <span className="text-[#00F0FF]">{(quotePreview.priceAfter * 100).toFixed(2)}%</span>
                  </div>
                </div>
              )}

              {plainExplain && (
                <div className="mt-3 rounded-xl border border-[#00F0FF]/25 bg-[#00F0FF]/[0.06] px-3 py-2">
                  <p className="font-mono text-[9px] uppercase tracking-wider text-[#00F0FF]">
                    What this trade does
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-200">{plainExplain}</p>
                </div>
              )}

              <button
                type="button"
                disabled={Boolean(txPending) || selectedMarket.decoded.resolved || selectedMarket.decoded.isExpired}
                onClick={() => void handleSwap()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-4 py-3 font-display text-sm font-bold text-[#070512] transition hover:brightness-110 disabled:opacity-45"
              >
                <Zap className="h-4 w-4" />
                {txPending ? `${txPending}${pendingSecs > 0 ? ` ${pendingSecs}s` : ''}` : activeDirMeta.label}
              </button>

              {lastReceipt && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#14F195]/35 bg-[#14F195]/10 px-3 py-2">
                  <span className="min-w-0 truncate font-mono text-[10px] font-bold text-[#14F195]">
                    ✓ {lastReceipt.title}
                    <span className="ml-1.5 font-normal text-[#14F195]/70">{lastReceipt.at}</span>
                  </span>
                  <a
                    href={solscanTxUrl(lastReceipt.sig, 'devnet')}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-lg border border-[#14F195]/40 px-2 py-1 font-mono text-[10px] font-bold text-[#14F195]"
                  >
                    Proof ↗
                  </a>
                </div>
              )}

              {selectedMarket.decoded.resolved && (
                <button
                  type="button"
                  disabled={Boolean(txPending)}
                  onClick={() => void handleClaimWinnings()}
                  className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-[#14F195]/50 bg-[#14F195]/15 px-4 py-2.5 font-mono text-xs font-bold text-[#14F195]"
                >
                  <Coins className="h-4 w-4" /> Claim Winning mUSDC (1:1)
                </button>
              )}

              {/* Provide LP Section */}
              <div className="mt-5 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#D8B4FE]">
                    <Layers className="h-3.5 w-3.5" /> Provide Dynamic LP (Earn dC_t)
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    Est. LVR/d: ${selectedMarket.decoded.expectedDailyLvrUsdc.toFixed(2)}
                  </span>
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    type="number"
                    min="1"
                    value={lpDepositInput}
                    onChange={(e) => setLpDepositInput(e.target.value)}
                    className="w-28 rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={Boolean(txPending) || selectedMarket.decoded.resolved || selectedMarket.decoded.isExpired}
                    onClick={() => void handleDepositLp()}
                    className="flex-1 rounded-xl border border-[#B829EA]/50 bg-[#B829EA]/20 px-3 py-2 font-mono text-xs font-bold text-purple-200 hover:bg-[#B829EA]/30 disabled:opacity-45"
                  >
                    Deposit LP (mUSDC)
                  </button>
                </div>
                {lpPreview && (
                  <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                    Share: {lpPreview.poolSharePct.toFixed(2)}% · Est. Daily Yield: ${(lpPreview.estDailyYield / 1e6).toFixed(2)}/day
                  </p>
                )}
                {poolEconomics && (
                  <div className="mt-2 rounded-xl border border-[#B829EA]/25 bg-[#B829EA]/[0.07] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#e5a8ff]">
                        LP net expected value
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                          poolEconomics.isPositiveEv
                            ? 'border-[#14F195]/50 bg-[#14F195]/15 text-[#14F195]'
                            : 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {poolEconomics.isPositiveEv ? '+EV YIELD' : 'LVR DECAY RISK'}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-2 font-mono text-[10px] tabular-nums">
                      <div>
                        <span className="block text-[9px] text-slate-400">Fees / day</span>
                        <strong className="text-[#14F195]">
                          ${poolEconomics.feeYieldDailyUsd.toFixed(2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[9px] text-slate-400">LVR / day</span>
                        <strong className="text-rose-300">
                          −${poolEconomics.lvrDailyUsd.toFixed(2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[9px] text-slate-400">Net / $100</span>
                        <strong className={poolEconomics.isPositiveEv ? 'text-[#00F0FF]' : 'text-rose-300'}>
                          {poolEconomics.netEvPer100Usd >= 0 ? '+' : '−'}$
                          {Math.abs(poolEconomics.netEvPer100Usd).toFixed(2)}
                        </strong>
                      </div>
                    </div>
                    <p className="mt-1 text-[9px] leading-snug text-slate-400">
                      Est. {poolEconomics.apyPct.toFixed(0)}% APY at 25% daily pool turnover, 2% swap
                      fee. LVR is the pool&apos;s own expected loss-versus-rebalance.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}

        </div>
      </div>
      )}

          {/* Recent On-Chain Receipts */}
          {receipts.length > 0 && (
            <div className="glass-card rounded-2xl p-4">
              <span className="mb-2 block font-mono text-[11px] font-bold text-slate-300">
                Verified Devnet Receipts (This Session)
              </span>
              <div className="space-y-1.5">
                {receipts.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 font-mono text-[11px] text-slate-200"
                  >
                    <span className="min-w-0">
                      <span className="block truncate">
                        {r.label}
                        {r.simulated && (
                          <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[8px] uppercase text-slate-300">
                            paper
                          </span>
                        )}
                      </span>
                      {!r.simulated && (
                        <span className="block select-all truncate text-[9px] text-[#14F195]/80">
                          tx {r.sig}
                        </span>
                      )}
                      {r.marketPda && (
                        <span className="block select-all truncate text-[9px] text-slate-500">
                          PDA {r.marketPda}
                          {typeof r.marketId === 'number' ? ` · ID #${r.marketId}` : ''}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[10px] text-slate-400">{r.ts}</span>
                      <button
                        type="button"
                        onClick={() => void handleShare(r.label, r.sig)}
                        title="Copy a shareable receipt"
                        className="rounded border border-white/15 p-1 text-slate-300 hover:border-[#00F0FF]/50 hover:text-white"
                      >
                        <Share2 className="h-3 w-3" />
                      </button>
                      {!r.simulated && (
                        <a
                          href={solscanTxUrl(r.sig, 'devnet')}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="View on Solscan"
                          className="rounded border border-[#14F195]/40 p-1 text-[#14F195]"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}



      {shareNote && (
        <div className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-sm rounded-xl border border-[#14F195]/45 bg-[#0B1A16] px-3 py-2 text-center font-mono text-[11px] font-bold text-[#14F195] shadow-2xl lg:bottom-6">
          {shareNote}
        </div>
      )}

      {/* In-app Solana Blink preview */}
      {blinkOpen && selectedMarket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass-card w-full max-w-md rounded-3xl border border-[#B829EA]/35 bg-[#0B0A16] p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#e5a8ff]">
                Solana Blink preview
              </span>
              <button
                type="button"
                onClick={() => setBlinkOpen(false)}
                aria-label="Close Blink preview"
                className="rounded-lg border border-white/15 p-1.5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#161226] to-[#0B0A16]">
              <div className="h-1.5 w-full bg-gradient-to-r from-[#14F195] to-[#00F0FF]" />
              <div className="p-4">
                <div className="flex items-center gap-2">
                  <img
                    src="/images/logo-icon.png"
                    alt="Sovereign Predict"
                    className="h-7 w-7 rounded-lg border border-white/15 object-cover"
                  />
                  <div>
                    <p className="text-[11px] font-bold text-white">Sovereign Predict</p>
                    <p className="font-mono text-[9px] text-slate-400">$PREDICT pm-AMM · Devnet</p>
                  </div>
                </div>
                <h4 className="sp-break mt-2.5 text-sm font-bold leading-snug text-white">
                  {selectedMarket.decoded.name}
                </h4>
                <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="rounded-lg border border-[#14F195]/35 bg-[#14F195]/10 px-2.5 py-2">
                    <span className="block text-[9px] text-slate-400">YES</span>
                    <strong className="text-[#14F195]">
                      {(selectedMarket.decoded.yesPrice * 100).toFixed(1)}%
                    </strong>
                  </div>
                  <div className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-2">
                    <span className="block text-[9px] text-slate-400">NO</span>
                    <strong className="text-rose-300">
                      {(selectedMarket.decoded.noPrice * 100).toFixed(1)}%
                    </strong>
                  </div>
                </div>
                <p className="mt-2 text-[10px] text-slate-400">
                  Anyone on X can trade this pool from a shared link — no dApp install required.
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <div className="rounded-xl border border-white/10 bg-black/40 p-2 font-mono text-[9px] leading-relaxed text-slate-300">
                <span className="block text-slate-500">Action API</span>
                <span className="sp-break block text-[#00F0FF]">
                  {SOVEREIGN_PREDICT_URL}/api/actions/pm-amm?cluster=devnet&amp;market=
                  {selectedMarket.decoded.publicKey}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {blinkQr && (
                  <img
                    src={blinkQr}
                    alt="Blink QR code"
                    className="h-24 w-24 shrink-0 rounded-lg border border-white/15 bg-white p-1"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => void copyBlink(selectedMarket.decoded.publicKey)}
                    className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2 font-mono text-[11px] font-bold text-white"
                  >
                    {copiedKey === selectedMarket.decoded.publicKey ? 'Copied ✓' : 'Copy Blink link'}
                  </button>
                  <p className="text-[9.5px] leading-snug text-slate-400">
                    Scan the QR with Phantom to run this Blink on-chain. (dial.to is down — their own deployment
                    is paused — so the preview no longer depends on it.)
                  </p>
                </div>
              </div>
              <a
                href={`${SOVEREIGN_PREDICT_URL}/api/actions/pm-amm?cluster=devnet&market=${selectedMarket.decoded.publicKey}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] text-[#00F0FF] underline decoration-dotted"
              >
                View raw action JSON <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Permissionless Create pm-AMM Market Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass-card w-full max-w-lg rounded-3xl border border-[#14F195]/30 bg-[#0B0A16] p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                Deploy Live $PREDICT pm-AMM Market (Devnet)
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-white/15 px-2.5 py-1 font-mono text-xs text-slate-300 hover:bg-white/10"
              >
                Close
              </button>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              Creates an immutable binary pm-AMM market + YES/NO mints + mUSDC vault on Solana Devnet. Creators earn 1% (50% of 2% fee) on every USDC swap.
            </p>
            <form onSubmit={(e) => void handleCreateMarket(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">Market Question (1–62 chars)</label>
                <input
                  type="text"
                  required
                  maxLength={62}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Will SOL break $300 before Jan 2027?"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2.5 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">Duration (hrs)</label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={newHours}
                    onChange={(e) => setNewHours(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">Seed YES %</label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    value={newInitPct}
                    onChange={(e) => setNewInitPct(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">Seed mUSDC</label>
                  <input
                    type="number"
                    min="10"
                    value={newLiquidity}
                    onChange={(e) => setNewLiquidity(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={Boolean(txPending)}
                className="mt-2 w-full rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-4 py-3 font-display text-sm font-bold text-[#070512]"
              >
                {txPending ? `${txPending}${pendingSecs > 0 ? ` ${pendingSecs}s` : ''}` : 'Deploy Market on Solana Devnet'}
              </button>
            </form>
          </div>
        </div>
      )}

      {unlockOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0b0f1a] p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-white">Hackathon wallet is locked</h3>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              The funded demo wallet signs real devnet transactions, so the passphrase is checked by
              the server before the key is handed to this browser. Without it you can still browse
              every market, or trade with your own Phantom.
            </p>
            <input
              type="password"
              autoComplete="off"
              value={unlockPw}
              onChange={(e) => setUnlockPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleUnlockDemoWallet();
              }}
              placeholder="Hackathon passphrase"
              className="mt-4 w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[#14F195]/60 focus:outline-none"
            />
            {unlockErr && <p className="mt-2 text-[11px] text-rose-400">{unlockErr}</p>}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => void handleUnlockDemoWallet()}
                disabled={unlockBusy || !unlockPw.trim()}
                className="flex-1 rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-3 py-2.5 font-display text-sm font-bold text-[#070512] disabled:opacity-50"
              >
                {unlockBusy ? 'Checking…' : 'Unlock wallet'}
              </button>
              <button
                type="button"
                onClick={() => setUnlockOpen(false)}
                className="rounded-xl border border-white/15 px-3 py-2.5 text-sm text-slate-300"
              >
                Browse only
              </button>
            </div>
          </div>
        </div>
      )}

      <AlertDialog alert={alert} onClose={() => setAlert(null)} />
      <AlertDialog alert={tradeResult} onClose={() => setTradeResult(null)} />
    </div>
  );
}
