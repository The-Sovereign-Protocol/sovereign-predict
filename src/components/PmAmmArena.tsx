'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { AnchorProvider } from '@anchor-lang/core';
import {
  MarketAccount,
  PmAmmClient,
  SwapDirection,
  mapAnchorError,
  solscanAccountUrl,
  solscanTxUrl,
} from '@pm-amm/sdk';
import { formatTimeRemaining, simulateLpDeposit } from '@pm-amm/sdk/math';
import {
  Check,
  Coins,
  Copy,
  Droplets,
  ExternalLink,
  Layers,
  Plus,
  RefreshCw,
  Wallet,
  Zap,
} from 'lucide-react';
import { SOVEREIGN_PREDICT_URL } from '@/lib/constants';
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
  fetchBurnerBalances,
  getOrCreateBurnerKeypair,
  requestDevnetFaucet,
  resetBurnerKeypair,
} from '@/lib/pmAmmBurner';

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
  const [loadingMarkets, setLoadingMarkets] = useState(false);
  const [selectedPda, setSelectedPda] = useState<string>('');
  const [marketFilter, setMarketFilter] = useState<'active' | 'all'>('active');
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
  const [receipts, setReceipts] = useState<TxReceipt[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const lastFetchRef = useRef<number>(0);

  useEffect(() => {
    if (prefillQuestion && !newName) {
      setNewName(prefillQuestion);
    }
  }, [prefillQuestion, newName]);

  useEffect(() => {
    setBurner(getOrCreateBurnerKeypair());
  }, []);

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
      if (!force && now - lastFetchRef.current < 12_000) return;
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
            return b.decoded.poolValueUsdc - a.decoded.poolValueUsdc;
          });

        setMarkets(decodedList);
        if (decodedList.length > 0) {
          setSelectedPda((prev) =>
            prev && decodedList.some((m) => m.decoded.publicKey === prev)
              ? prev
              : decodedList[0].decoded.publicKey
          );
        }
      } catch (err) {
        setStatusNotice({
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
    return markets.filter((m) => {
      if (marketFilter === 'active' && (m.decoded.resolved || m.decoded.isExpired)) {
        return false;
      }
      if (q && !m.decoded.name.toLowerCase().includes(q) && !m.decoded.publicKey.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [markets, marketFilter, searchQuery]);

  const selectedMarket = useMemo(() => {
    return (
      markets.find((m) => m.decoded.publicKey === selectedPda) ||
      visibleMarkets[0] ||
      markets[0] ||
      null
    );
  }, [markets, visibleMarkets, selectedPda]);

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

  const pushReceipt = (label: string, sig: string) => {
    setReceipts((prev) => [
      { id: `${sig}-${Date.now()}`, label, sig, ts: new Date().toLocaleTimeString() },
      ...prev.slice(0, 9),
    ]);
  };

  const formatSdkError = (err: unknown): string => {
    const mapped = mapAnchorError(err);
    if (mapped) {
      return `Program Error ${mapped.code} (${mapped.name}): ${mapped.msg || 'Transaction rejected'}`;
    }
    const raw = err instanceof Error ? err.message : 'Transaction failed';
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
    setStatusNotice(null);
    try {
      const res = await requestDevnetFaucet(activePubkey.toBase58());
      if (res.ok) {
        setStatusNotice({
          kind: 'ok',
          text: `Faucet credited ${res.amount ?? 1000} mUSDC${res.sol ? ` + ${res.sol} SOL` : ' (need SOL? use faucet.solana.com)'} to ${activePubkey.toBase58().slice(0, 6)}…`,
          sig: res.signature,
        });
        await refreshBalances();
      } else {
        setStatusNotice({
          kind: 'err',
          text: res.error || 'Faucet rate-limited (1 claim/wallet/hr). Try resetting burner or waiting.',
        });
      }
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setFaucetLoading(false);
    }
  };

  const handleSwap = async () => {
    if (!selectedMarket || !quotePreview) return;
    const client = getSigningClient();
    if (!client) {
      setStatusNotice({ kind: 'err', text: 'Connect Phantom/Solflare or switch to 1-Click Judge Demo Burner.' });
      return;
    }
    if (balances.sol < 0.002) {
      setStatusNotice({
        kind: 'err',
        text: 'Insufficient Devnet SOL for gas (~0.003 SOL needed). Claim faucet or drip from faucet.solana.com.',
      });
      return;
    }

    setTxPending('Swapping on $PREDICT pm-AMM…');
    setStatusNotice(null);
    try {
      const sig = await client.send.swap(
        selectedMarket.publicKey,
        direction,
        quotePreview.rawIn,
        quotePreview.minOut
      );
      pushReceipt(`${direction} (${amountInput})`, sig);
      setStatusNotice({ kind: 'ok', text: `On-chain swap confirmed on ${selectedMarket.decoded.name}!`, sig });
      await Promise.all([refreshMarkets(true), refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleDepositLp = async () => {
    if (!selectedMarket) return;
    const amt = Number(lpDepositInput);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const client = getSigningClient();
    if (!client) {
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Judge Demo Burner first.' });
      return;
    }

    setTxPending('Depositing LP liquidity…');
    setStatusNotice(null);
    try {
      const sig = await client.send.depositLiquidity(selectedMarket.publicKey, amt);
      pushReceipt(`LP Deposit ($${amt} mUSDC)`, sig);
      setStatusNotice({ kind: 'ok', text: `Deposited $${amt} mUSDC liquidity into pm-AMM pool!`, sig });
      await Promise.all([refreshMarkets(true), refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleCreateMarket = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSigningClient();
    if (!client) {
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Judge Demo Burner first.' });
      return;
    }
    const cleanName = newName.trim().slice(0, 62);
    const hours = Math.max(0.1, Number(newHours) || 24);
    const durationSecs = Math.max(360, Math.round(hours * 3600));
    const depositUsdc = Math.max(10, Number(newLiquidity) || 50);
    const initialPriceBps = Math.min(9900, Math.max(100, Math.round(newInitPct * 100)));

    if (!cleanName) {
      setStatusNotice({ kind: 'err', text: 'Enter a market question (1–62 chars).' });
      return;
    }
    if (balances.sol < 0.04) {
      setStatusNotice({
        kind: 'err',
        text: 'Creating a pm-AMM market requires ~0.045 Devnet SOL rent. Drip Devnet SOL to your active wallet via faucet.solana.com first (trading existing markets only costs ~0.002 SOL!).',
      });
      return;
    }

    setTxPending('Deploying permissionless pm-AMM market…');
    setStatusNotice(null);
    try {
      const res = await client.send.createMarket({
        name: cleanName,
        durationSecs,
        initialPriceBps,
        depositUsdc,
      });
      pushReceipt(`Create Market: ${cleanName}`, res.signature);
      setStatusNotice({
        kind: 'ok',
        text: `Live pm-AMM Market deployed on Devnet (${res.marketPda.slice(0, 6)}…)! You earn 1% of all USDC swap volume as creator.`,
        sig: res.signature,
      });
      setSelectedPda(res.marketPda);
      setCreateOpen(false);
      await Promise.all([refreshMarkets(true), refreshBalances()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleClaimWinnings = async () => {
    if (!selectedMarket) return;
    const client = getSigningClient();
    if (!client) return;
    setTxPending('Claiming winning tokens…');
    try {
      const sig = await client.send.claimWinnings(selectedMarket.publicKey);
      pushReceipt('Claim Winnings', sig);
      setStatusNotice({ kind: 'ok', text: 'Claimed 1:1 mUSDC payout for winning shares!', sig });
      await Promise.all([refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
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

  const activeDirMeta = SWAP_DIRECTIONS.find((d) => d.id === direction) ?? SWAP_DIRECTIONS[0];

  return (
    <div className="space-y-4">
      {/* Clean On-Chain Devnet pm-AMM Header Card */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#14F195]/40 bg-[#14F195]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#14F195]">
                <Zap className="h-3.5 w-3.5" /> LIVE ON-CHAIN DEVNET · $PREDICT pm-AMM
              </span>
              <span className="clay-pill rounded-full px-2.5 py-1 font-mono text-[11px] text-[#00F0FF]">
                Program: GV1FM…N16y
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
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

      {/* Zero-Friction Burner / Wallet & Faucet Bar */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => setSignerMode('burner')}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition ${
                signerMode === 'burner' ? 'bg-[#14F195]/20 text-[#14F195]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Devnet Burner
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
                setStatusNotice({ kind: 'ok', text: 'Generated fresh Devnet burner keypair. Click Claim 1,000 mUSDC!' });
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

      {/* Main Grid: Markets List + Execution Ticket */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Live On-Chain Markets */}
        <div className="space-y-3 lg:col-span-7">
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
            </div>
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
              {visibleMarkets.slice(0, 24).map(({ decoded }) => {
                const isSel = selectedMarket?.decoded.publicKey === decoded.publicKey;
                const yesPct = (decoded.yesPrice * 100).toFixed(1);
                const noPct = (decoded.noPrice * 100).toFixed(1);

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

        {/* Right: On-Chain Execution Panel */}
        <div className="space-y-4 lg:col-span-5">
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

              <button
                type="button"
                disabled={Boolean(txPending) || selectedMarket.decoded.resolved || selectedMarket.decoded.isExpired}
                onClick={() => void handleSwap()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14F195] to-[#00F0FF] px-4 py-3 font-display text-sm font-bold text-[#070512] transition hover:brightness-110 disabled:opacity-45"
              >
                <Zap className="h-4 w-4" />
                {txPending || activeDirMeta.label}
              </button>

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
              </div>
            </div>
          ) : null}

          {/* Recent On-Chain Receipts */}
          {receipts.length > 0 && (
            <div className="glass-card rounded-2xl p-4">
              <span className="mb-2 block font-mono text-[11px] font-bold text-slate-300">
                Verified Devnet Receipts (This Session)
              </span>
              <div className="space-y-1.5">
                {receipts.map((r) => (
                  <a
                    key={r.id}
                    href={solscanTxUrl(r.sig, 'devnet')}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 font-mono text-[11px] text-slate-200 hover:border-[#14F195]/40"
                  >
                    <span>{r.label}</span>
                    <span className="inline-flex items-center gap-1 text-[#14F195]">
                      {r.ts} <ExternalLink className="h-3 w-3" />
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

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
                {txPending || 'Deploy Market on Solana Devnet'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
