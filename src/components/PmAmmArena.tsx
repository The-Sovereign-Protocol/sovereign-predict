'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { AnchorProvider } from '@anchor-lang/core';
import {
  BetVaultAccount,
  GroupMarketAccount,
  LpPositionAccount,
  MarketAccount,
  PmAmmClient,
  SwapDirection,
  mapAnchorError,
  solscanAccountUrl,
  solscanTxUrl,
} from '@pm-amm/sdk';
import { formatTimeRemaining, simulateLpDeposit } from '@pm-amm/sdk/math';
import {
  ArrowRightLeft,
  Check,
  Coins,
  Copy,
  Droplets,
  ExternalLink,
  Gavel,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Swords,
  Timer,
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
import {
  AtomicBundlePlan,
  DEFAULT_TRADER_MANDATE,
  DecodedBetVault,
  DecodedGroupArena,
  LpDecayTelemetry,
  TraderMandateConfig,
  buildAtomicGroupArbBasket,
  buildAtomicHarvestAndRedeemBundle,
  computeLpDecayTelemetry,
  decodeBetVaultAccount,
  decodeGroupArena,
  evaluateMandatePreflight,
  measureRoundTripHaircut,
} from '@/lib/pmAmmEdges';
import {
  AtomicHarvesterPanel,
  ConvictionDuelsPanel,
  DeparturesBoard,
  GroupArbPanel,
  HaircutFairOddsPanel,
  LaunchDraftBanner,
  MandateGuardPanel,
  ResolutionProofCard,
} from './pmAmm/PmAmmEdgeSuite';

export interface PmAmmLaunchDraft {
  name: string;
  initialPriceBps: number;
  referenceYesPct?: number;
  sourceLabel?: string;
}

export type ArenaView = 'pools' | 'harvester' | 'duels' | 'groups' | 'proof';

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
  launchDraft?: PmAmmLaunchDraft | null;
  onLaunchDraftConsumed?: () => void;
  initialView?: ArenaView;
}

const SWAP_DIRECTIONS: { id: SwapDirection; label: string; short: string; inUnit: 'mUSDC' | 'YES' | 'NO'; outUnit: 'YES' | 'NO' | 'mUSDC' }[] = [
  { id: 'usdcToYes', label: 'Buy YES (mUSDC → YES)', short: 'Buy YES', inUnit: 'mUSDC', outUnit: 'YES' },
  { id: 'usdcToNo', label: 'Buy NO (mUSDC → NO)', short: 'Buy NO', inUnit: 'mUSDC', outUnit: 'NO' },
  { id: 'yesToUsdc', label: 'Sell YES (YES → mUSDC)', short: 'Sell YES', inUnit: 'YES', outUnit: 'mUSDC' },
  { id: 'noToUsdc', label: 'Sell NO (NO → mUSDC)', short: 'Sell NO', inUnit: 'NO', outUnit: 'mUSDC' },
  { id: 'yesToNo', label: 'Flip YES → NO (0% Fee)', short: 'YES→NO', inUnit: 'YES', outUnit: 'NO' },
  { id: 'noToYes', label: 'Flip NO → YES (0% Fee)', short: 'NO→YES', inUnit: 'NO', outUnit: 'YES' },
];

export function PmAmmArena({
  prefillQuestion,
  launchDraft,
  onLaunchDraftConsumed,
  initialView,
}: PmAmmArenaProps) {
  const wallet = useWallet();
  const [signerMode, setSignerMode] = useState<'burner' | 'adapter'>('burner');
  const [burner, setBurner] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<BurnerBalances>({ sol: null, mUsdc: null });
  const [faucetLoading, setFaucetLoading] = useState(false);

  const [markets, setMarkets] = useState<LoadedMarket[]>([]);
  const [loadingMarkets, setLoadingMarkets] = useState(false);
  const [chainSynced, setChainSynced] = useState(false);
  const [lastChainSync, setLastChainSync] = useState<number | null>(null);
  const [ageNow, setAgeNow] = useState(() => Date.now());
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

  // Flagship edge suite state
  const [arenaView, setArenaView] = useState<ArenaView>(initialView ?? 'pools');
  const [referenceYesPct, setReferenceYesPct] = useState<number>(50);
  const [haircutSide, setHaircutSide] = useState<'yes' | 'no'>('yes');
  const [activeDraft, setActiveDraft] = useState<PmAmmLaunchDraft | null>(null);
  const [mandate, setMandate] = useState<TraderMandateConfig>(DEFAULT_TRADER_MANDATE);
  const [exceptionApproved, setExceptionApproved] = useState(false);
  const [lpAccount, setLpAccount] = useState<LpPositionAccount | null>(null);
  const [harvestPlan, setHarvestPlan] = useState<AtomicBundlePlan | null>(null);
  const [vaults, setVaults] = useState<DecodedBetVault[]>([]);
  const [loadingVaults, setLoadingVaults] = useState(false);
  const [selectedVaultPda, setSelectedVaultPda] = useState<string>('');
  const [copiedVault, setCopiedVault] = useState<string | null>(null);
  const [groups, setGroups] = useState<DecodedGroupArena[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);

  const lastFetchRef = useRef<number>(0);

  useEffect(() => {
    if (prefillQuestion && !newName) {
      setNewName(prefillQuestion);
    }
  }, [prefillQuestion, newName]);

  // 1-click market draft from a live screener or Gamma quote
  useEffect(() => {
    if (!launchDraft) return;
    const cleanName = launchDraft.name.trim().slice(0, 62);
    setActiveDraft(launchDraft);
    setNewName(cleanName);
    setNewInitPct(Math.min(99, Math.max(1, launchDraft.initialPriceBps / 100)));
    if (typeof launchDraft.referenceYesPct === 'number') {
      setReferenceYesPct(launchDraft.referenceYesPct);
    }
    setCreateOpen(true);
    setArenaView('pools');
    setStatusNotice({
      kind: 'ok',
      text: `Market draft initialized at ${(launchDraft.initialPriceBps / 100).toFixed(1)}% YES from ${
        launchDraft.sourceLabel || 'Sovereign Signal'
      }. Review and sign to deploy on Devnet.`,
    });
    onLaunchDraftConsumed?.();
  }, [launchDraft, onLaunchDraftConsumed]);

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
    try {
      const b = await fetchBurnerBalances(devnetConn, activePubkey);
      setBalances(b);
    } catch {
      setBalances({ sol: null, mUsdc: null });
    }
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
        setChainSynced(true);
        setLastChainSync(Date.now());
        if (decodedList.length > 0) {
          setSelectedPda((prev) =>
            prev && decodedList.some((m) => m.decoded.publicKey === prev)
              ? prev
              : decodedList[0].decoded.publicKey
          );
        }
      } catch (err) {
        setMarkets([]);
        setSelectedPda('');
        setChainSynced(false);
        setBalances({ sol: null, mUsdc: null });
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
    const id = setInterval(() => setAgeNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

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

  const displayMarket = selectedMarket;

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
      setLpAccount(lpAcct);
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

  const lpTelemetry: LpDecayTelemetry | null = useMemo(() => {
    if (!displayMarket) return null;
    return computeLpDecayTelemetry(
      displayMarket.publicKey,
      displayMarket.raw,
      lpAccount,
      userPos.yes,
      userPos.no,
      Math.floor(Date.now() / 1000)
    );
  }, [displayMarket, lpAccount, userPos.yes, userPos.no]);

  const isZeroFeeFlip = direction === 'yesToNo' || direction === 'noToYes';

  const tradeHaircutBps = useMemo(() => {
    if (!displayMarket) return 400;
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) return 400;
    const side: 'yes' | 'no' = direction === 'usdcToNo' || direction === 'noToYes' ? 'no' : 'yes';
    const rows = measureRoundTripHaircut(displayMarket.raw, side, [amt]);
    return rows[0]?.roundTripHaircutBps ?? 400;
  }, [displayMarket, direction, amountInput]);

  const mandateDecision = useMemo(
    () =>
      evaluateMandatePreflight(mandate, {
        spendUsdc: Number(amountInput) || 0,
        isZeroFeeFlip,
        roundTripHaircutBps: isZeroFeeFlip ? 0 : tradeHaircutBps,
        poolTvlUsdc: displayMarket?.decoded.poolValueUsdc ?? 0,
        remainingSecs: displayMarket?.decoded.remainingSecs ?? 0,
        oneTimeExceptionApproved: exceptionApproved,
      }),
    [mandate, amountInput, isZeroFeeFlip, tradeHaircutBps, displayMarket, exceptionApproved]
  );

  // Exceptions are exact and one-shot: changing trade parameters revokes them.
  useEffect(() => {
    setExceptionApproved(false);
  }, [direction, amountInput, selectedPda]);

  const selectedVault = useMemo(
    () => vaults.find((v) => v.publicKey === selectedVaultPda) ?? vaults[0] ?? null,
    [vaults, selectedVaultPda]
  );

  const refreshVaults = useCallback(async () => {
    setLoadingVaults(true);
    try {
      const ro = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const all = await ro.fetchAllBetVaults();
      const nowSecs = Math.floor(Date.now() / 1000);
      const decoded = all
        .map((v) => decodeBetVaultAccount(v.publicKey, v.account as BetVaultAccount, nowSecs))
        .sort((a, b) => b.totalPotUsdc - a.totalPotUsdc);
      setVaults(decoded);
      setSelectedVaultPda((prev) =>
        prev && decoded.some((v) => v.publicKey === prev) ? prev : decoded[0]?.publicKey ?? ''
      );
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setLoadingVaults(false);
    }
  }, [devnetConn]);

  const refreshGroups = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const ro = PmAmmClient.readOnly(devnetConn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
      const all = await ro.fetchAllGroups();
      const marketMap = new Map(
        markets.map((m) => [m.decoded.publicKey, { raw: m.raw, decoded: m.decoded }])
      );
      const decoded = all.map((g) =>
        decodeGroupArena(g.publicKey, g.account as GroupMarketAccount, marketMap)
      );
      setGroups(decoded);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setLoadingGroups(false);
    }
  }, [devnetConn, markets]);

  useEffect(() => {
    if (arenaView === 'duels' && vaults.length === 0) void refreshVaults();
    if (arenaView === 'groups' && groups.length === 0) void refreshGroups();
  }, [arenaView, vaults.length, groups.length, refreshVaults, refreshGroups]);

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
      return 'Devnet RPC is unreachable from this environment. No synthetic market is shown; retry on a network that can reach Solana Devnet.';
    }
    return raw.length > 260 ? `${raw.slice(0, 260)}…` : raw;
  };

  const handleFaucet = async (role: 'player' | 'builder' = 'player') => {
    if (!activePubkey) return;
    setFaucetLoading(true);
    setStatusNotice(null);
    try {
      const res = await requestDevnetFaucet(activePubkey.toBase58(), role);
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
      setStatusNotice({ kind: 'err', text: 'Connect Phantom/Solflare or switch to 1-Click Devnet Burner.' });
      return;
    }
    if (balances.sol === null) {
      setStatusNotice({ kind: 'err', text: 'Live SOL balance is unavailable. Sync Devnet RPC before trading.' });
      return;
    }
    if (balances.sol < 0.002) {
      setStatusNotice({
        kind: 'err',
        text: 'Insufficient Devnet SOL for gas (~0.003 SOL needed). Claim faucet or drip from faucet.solana.com.',
      });
      return;
    }

    if (mandateDecision.status === 'REFUSE') {
      setStatusNotice({
        kind: 'err',
        text: `${mandateDecision.summary} — ${mandateDecision.detail}`,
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
      pushReceipt(
        `${mandateDecision.status === 'EXCEPTION_GRANTED' ? 'EXCEPTION · ' : ''}${direction} (${amountInput})`,
        sig
      );
      if (!isZeroFeeFlip) {
        setMandate((prev) => ({
          ...prev,
          spentTodayUsdc: Number((prev.spentTodayUsdc + (Number(amountInput) || 0)).toFixed(2)),
        }));
      }
      setExceptionApproved(false);
      setStatusNotice({
        kind: 'ok',
        text:
          mandateDecision.status === 'EXCEPTION_GRANTED'
            ? `One-time exception executed. Standing mandate unchanged. Swap confirmed on ${selectedMarket.decoded.name}!`
            : `Mandate-compliant swap confirmed on ${selectedMarket.decoded.name}!`,
        sig,
      });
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
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Devnet Burner first.' });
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
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Devnet Burner first.' });
      return;
    }
    const cleanName = newName.trim().slice(0, 62);
    const hours = Number(newHours);
    const depositUsdc = Number(newLiquidity);
    const initialPriceBps = Math.min(9900, Math.max(100, Math.round(newInitPct * 100)));

    if (!cleanName) {
      setStatusNotice({ kind: 'err', text: 'Enter a market question (1–62 chars).' });
      return;
    }
    if (!Number.isFinite(depositUsdc) || depositUsdc < 10) {
      setStatusNotice({ kind: 'err', text: 'Enter initial mUSDC liquidity of at least 10.' });
      return;
    }
    // On-chain bound: 5 min ≤ market duration ≤ 30 days. We keep a 6 min floor
    // so 0.1h is always valid, and accept any decimal (e.g. 24 or 23.8 hours).
    if (!Number.isFinite(hours) || hours < 0.1 || hours > 720) {
      setStatusNotice({
        kind: 'err',
        text: 'Enter a valid duration between 0.1 hours (6 minutes) and 720 hours (30 days). 24 = 24 hours.',
      });
      return;
    }
    const durationSecs = Math.max(360, Math.round(hours * 3600));
    if (balances.sol === null) {
      setStatusNotice({ kind: 'err', text: 'Live SOL balance is unavailable. Sync Devnet RPC before creating a market.' });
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

  const buildHarvestPlanFor = useCallback(
    async (market: LoadedMarket): Promise<AtomicBundlePlan> => {
      const client = getSigningClient();
      if (!client || !activePubkey) {
        throw new Error('Connect Phantom/Solflare or activate the Devnet Burner first.');
      }
      const telemetry = computeLpDecayTelemetry(
        market.publicKey,
        market.raw,
        lpAccount,
        userPos.yes,
        userPos.no
      );
      // Safety buffer: only redeem pairs that certainly exist after the atomic claim.
      const safePairs =
        Math.min(
          telemetry.estRedeemablePairsUsdc,
          userPos.yes + telemetry.estReleasableYes,
          userPos.no + telemetry.estReleasableNo
        ) * 0.98;
      const redeemPairMicro = Math.max(0, Math.floor(safePairs * 1e6));
      return buildAtomicHarvestAndRedeemBundle(client, market.publicKey, activePubkey, {
        hasLpPosition: userPos.lpShares > 0,
        redeemPairMicro,
        collateralMint: PM_AMM_DEVNET_MUSDC_MINT,
      });
    },
    [getSigningClient, activePubkey, lpAccount, userPos.yes, userPos.no, userPos.lpShares]
  );

  const handleHarvestPreview = async (pda?: string) => {
    const target = pda
      ? markets.find((m) => m.decoded.publicKey === pda)
      : selectedMarket ?? displayMarket;
    if (!target) return;
    if (pda) setSelectedPda(pda);
    setTxPending('Simulating atomic harvest…');
    try {
      const plan = await buildHarvestPlanFor(target);
      setHarvestPlan(plan);
      setStatusNotice({
        kind: 'ok',
        text: `Atomic bundle ready: ${plan.instructionCount} ixs · ${plan.estimatedTxBytes}/1,232 bytes · ${plan.computeUnitBudget.toLocaleString()} CU.`,
      });
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleHarvestExecute = async (pda?: string) => {
    const target = pda ? markets.find((m) => m.decoded.publicKey === pda) : selectedMarket;
    if (!target) return;
    if (pda) setSelectedPda(pda);
    const client = getSigningClient();
    if (!client) {
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Devnet Burner first.' });
      return;
    }
    setTxPending('Signing atomic accrue + harvest + redeem…');
    setStatusNotice(null);
    try {
      const plan = await buildHarvestPlanFor(target);
      setHarvestPlan(plan);
      const sig = await client.sendIxs(plan.ixs);
      pushReceipt(plan.label, sig);
      setStatusNotice({
        kind: 'ok',
        text: `1-signature atomic harvest confirmed (${plan.instructionCount} ixs, ${plan.estimatedTxBytes} bytes).`,
        sig,
      });
      setMandate((prev) => ({ ...prev, spentTodayUsdc: prev.spentTodayUsdc }));
      await Promise.all([refreshMarkets(true), refreshBalances(), refreshSelectedPosition()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleVaultCreate = async (input: {
    name: string;
    commitMins: number;
    marketMins: number;
    minTotal: number;
    lpBps: number;
  }) => {
    const client = getSigningClient();
    if (!client) {
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Devnet Burner first.' });
      return;
    }
    setTxPending('Creating Conviction Duel on Devnet…');
    setStatusNotice(null);
    try {
      const res = await client.send.createBetVault({
        name: input.name.trim().slice(0, 32) || 'Sovereign Conviction Duel',
        commitDurationSecs: Math.max(60, Math.round(input.commitMins * 60)),
        marketDurationSecs: Math.max(300, Math.round(input.marketMins * 60)),
        minTotal: Math.max(1, input.minTotal),
        lpBps: Math.min(10_000, Math.max(0, Math.round(input.lpBps))),
      });
      pushReceipt(`Create Duel: ${input.name}`, res.signature);
      setStatusNotice({
        kind: 'ok',
        text: `Conviction Duel created (${res.betVaultPda.slice(0, 6)}…). Stake both sides, then launch the pot into pm-AMM liquidity.`,
        sig: res.signature,
      });
      setSelectedVaultPda(res.betVaultPda);
      await Promise.all([refreshVaults(), refreshBalances()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleVaultCommit = async (vault: DecodedBetVault, side: 'yes' | 'no', amount: number) => {
    const client = getSigningClient();
    if (!client) {
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Devnet Burner first.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setStatusNotice({ kind: 'err', text: 'Enter a positive mUSDC stake.' });
      return;
    }
    setTxPending(`Staking ${side.toUpperCase()} in Conviction Duel…`);
    setStatusNotice(null);
    try {
      const sig = await client.send.betCommit(new PublicKey(vault.publicKey), side, amount);
      pushReceipt(`Duel Stake ${side.toUpperCase()} $${amount}`, sig);
      setStatusNotice({
        kind: 'ok',
        text: `Stake confirmed. Plinto floor: winners keep ≥ 1.0x principal.`,
        sig,
      });
      await Promise.all([refreshVaults(), refreshBalances()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleVaultLaunch = async (vault: DecodedBetVault) => {
    const client = getSigningClient();
    if (!client) return;
    setTxPending('Launching duel pot into pm-AMM liquidity…');
    setStatusNotice(null);
    try {
      const res = await client.send.launchBetVault(new PublicKey(vault.publicKey));
      pushReceipt(`Launch Duel → Market ${res.marketPda.slice(0, 6)}…`, res.signature);
      setStatusNotice({
        kind: 'ok',
        text: `Duel launched into live pm-AMM market ${res.marketPda.slice(0, 6)}… with ${vault.effectiveLpBps / 100}% of pot as liquidity.`,
        sig: res.signature,
      });
      setSelectedPda(res.marketPda);
      await Promise.all([refreshVaults(), refreshMarkets(true)]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleVaultClaim = async (vault: DecodedBetVault) => {
    const client = getSigningClient();
    if (!client) return;
    setTxPending('Claiming duel winnings…');
    try {
      const sig = await client.send.claimBet(new PublicKey(vault.publicKey));
      pushReceipt('Claim Duel Winnings', sig);
      setStatusNotice({ kind: 'ok', text: 'Duel payout claimed to your mUSDC ATA.', sig });
      await Promise.all([refreshVaults(), refreshBalances()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleVaultRefund = async (vault: DecodedBetVault) => {
    const client = getSigningClient();
    if (!client) return;
    setTxPending('Refunding duel stake…');
    try {
      const sig = await client.send.refundBet(new PublicKey(vault.publicKey));
      pushReceipt('Refund Duel Stake', sig);
      setStatusNotice({ kind: 'ok', text: 'Stake refunded.', sig });
      await Promise.all([refreshVaults(), refreshBalances()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const copyVaultBlink = async (vault: DecodedBetVault) => {
    const actionApi = `${SOVEREIGN_PREDICT_URL}/api/actions/bet-vault?cluster=devnet&vault=${encodeURIComponent(
      vault.publicKey
    )}`;
    const dialUrl = `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionApi}`)}`;
    try {
      await navigator.clipboard.writeText(dialUrl);
      setCopiedVault(vault.publicKey);
      setTimeout(() => setCopiedVault(null), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleGroupBasket = async (group: DecodedGroupArena, side: 'yes' | 'no') => {
    const client = getSigningClient();
    if (!client || !activePubkey) {
      setStatusNotice({ kind: 'err', text: 'Connect wallet or activate Devnet Burner first.' });
      return;
    }
    const legs = group.legs
      .map((leg) => {
        const found = markets.find((m) => m.decoded.publicKey === leg.marketPda);
        return found ? { marketPda: leg.marketPda, raw: found.raw } : null;
      })
      .filter((l): l is { marketPda: string; raw: MarketAccount } => Boolean(l));
    if (legs.length < 2) {
      setStatusNotice({ kind: 'err', text: 'Need at least 2 live legs to build the basket.' });
      return;
    }
    setTxPending('Signing atomic Σ p_i rebalance basket…');
    setStatusNotice(null);
    try {
      const plan = await buildAtomicGroupArbBasket(
        client,
        activePubkey,
        legs,
        side,
        Math.min(50, Math.max(5, legs.length * 5)),
        PM_AMM_DEVNET_MUSDC_MINT
      );
      const sig = await client.sendIxs(plan.ixs);
      pushReceipt(plan.label, sig);
      setStatusNotice({
        kind: 'ok',
        text: `Atomic ${legs.length}-leg basket confirmed (${plan.instructionCount} ixs, ${plan.estimatedTxBytes} bytes).`,
        sig,
      });
      await Promise.all([refreshMarkets(true), refreshBalances(), refreshGroups()]);
    } catch (err) {
      setStatusNotice({ kind: 'err', text: formatSdkError(err) });
    } finally {
      setTxPending(null);
    }
  };

  const handleResolveMarket = async (side: 'yes' | 'no') => {
    if (!selectedMarket) return;
    const client = getSigningClient();
    if (!client) return;
    setTxPending(`Resolving market ${side.toUpperCase()}…`);
    setStatusNotice(null);
    try {
      const sig = await client.send.resolveMarket(selectedMarket.publicKey, side);
      pushReceipt(`Resolve Market ${side.toUpperCase()}`, sig);
      setStatusNotice({ kind: 'ok', text: `Market resolved ${side.toUpperCase()} on Devnet.`, sig });
      await refreshMarkets(true);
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
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold ${
                  chainSynced
                    ? 'border-[#14F195]/40 bg-[#14F195]/15 text-[#14F195]'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                {chainSynced
                  ? `LIVE ON-CHAIN DEVNET · updated ${
                      lastChainSync
                        ? `${Math.max(0, Math.floor((ageNow - lastChainSync) / 1000))}s ago`
                        : 'just now'
                    }`
                  : 'DEVNET RPC OFFLINE · NO MARKET DATA'}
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
            <p className="mt-0.5 font-mono text-lg font-bold text-white">{chainSynced ? markets.length : '—'}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Indexed Pool TVL</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-[#14F195]">{chainSynced ? `$${totalTvlUsdc.toFixed(2)} mUSDC` : '—'}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Your mUSDC / SOL</span>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#00F0FF]">
              {chainSynced && balances.mUsdc !== null && balances.sol !== null
                ? `${balances.mUsdc.toFixed(2)} · ${balances.sol.toFixed(3)} SOL`
                : '—'}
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
            onClick={() => void handleFaucet('player')}
            disabled={faucetLoading || !activePubkey}
            className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border-[#14F195]/50 px-3.5 py-2 font-mono text-xs font-bold text-[#14F195] disabled:opacity-50"
          >
            <Droplets className="h-3.5 w-3.5" />
            {faucetLoading ? 'Dripping…' : 'Claim 1,000 mUSDC'}
          </button>
          <button
            type="button"
            onClick={() => void handleFaucet('builder')}
            disabled={faucetLoading || !activePubkey}
            title="Builder role funds larger mUSDC + SOL for market & BetVault creation"
            className="clay-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border-[#B829EA]/50 px-3.5 py-2 font-mono text-xs font-bold text-[#D8B4FE] disabled:opacity-50"
          >
            <Layers className="h-3.5 w-3.5" />
            Builder Faucet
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

      {activeDraft && <LaunchDraftBanner draft={activeDraft} onDismiss={() => setActiveDraft(null)} />}

      {/* Flagship Edge Sub-Tabs (modular Tier 0 → Edge 1 → Edge 2 → Edge 3 → Edge 4) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'pools', label: 'Binary Pools + Fair-Odds Guard', icon: Zap },
            { id: 'harvester', label: 'dC_t Decay & Atomic Harvester', icon: Timer },
            { id: 'duels', label: 'Conviction Duels (BetVault v2)', icon: Swords },
            { id: 'groups', label: 'GroupMarket Σ p_i Arb', icon: ArrowRightLeft },
            { id: 'proof', label: 'Evidence Resolver', icon: Gavel },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setArenaView(tab.id)}
              className={`clay-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold transition active:scale-95 ${
                arenaView === tab.id
                  ? 'border-[#14F195]/70 text-[#14F195]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {arenaView === 'pools' && displayMarket && (
        <div className="space-y-2">
          <HaircutFairOddsPanel
            market={displayMarket.raw}
            decoded={displayMarket.decoded}
            referenceYesPct={referenceYesPct}
            onReferenceYesPctChange={setReferenceYesPct}
            side={haircutSide}
            onSideChange={setHaircutSide}
          />
        </div>
      )}

      {arenaView === 'harvester' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <AtomicHarvesterPanel
              telemetry={lpTelemetry}
              walletYes={userPos.yes}
              walletNo={userPos.no}
              plan={harvestPlan}
              onPreview={() => void handleHarvestPreview()}
              onExecute={() => void handleHarvestExecute()}
              txPending={Boolean(txPending)}
              hasSigner={Boolean(activePubkey) && Boolean(selectedMarket)}
            />
          </div>
          <div className="lg:col-span-5">
            <DeparturesBoard
              markets={markets}
              onSelectMarket={(pda) => {
                setSelectedPda(pda);
                setHarvestPlan(null);
              }}
              onHarvestMarket={(pda) => void handleHarvestExecute(pda)}
              txPending={Boolean(txPending)}
            />
          </div>
        </div>
      )}

      {arenaView === 'duels' && (
        <ConvictionDuelsPanel
          vaults={vaults}
          loading={loadingVaults}
          selectedVault={selectedVault}
          onSelectVault={setSelectedVaultPda}
          onRefresh={() => void refreshVaults()}
          onCreate={handleVaultCreate}
          onCommit={handleVaultCommit}
          onLaunch={handleVaultLaunch}
          onClaim={handleVaultClaim}
          onRefund={handleVaultRefund}
          onCopyBlink={(v) => void copyVaultBlink(v)}
          copiedVault={copiedVault}
          txPending={Boolean(txPending)}
          activePubkey={activePubkey?.toBase58() ?? null}
        />
      )}

      {arenaView === 'groups' && (
        <GroupArbPanel
          groups={groups}
          loading={loadingGroups}
          onRefresh={() => void refreshGroups()}
          onExecuteBasket={(g, side) => void handleGroupBasket(g, side)}
          txPending={Boolean(txPending)}
        />
      )}

      {arenaView === 'proof' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            {displayMarket ? (
              <ResolutionProofCard
                marketPda={displayMarket.decoded.publicKey}
                marketName={displayMarket.decoded.name}
                onNotify={(kind, text, sig) => setStatusNotice({ kind, text, sig })}
              />
            ) : (
              <div className="glass-card rounded-2xl p-6 text-center font-mono text-xs text-slate-400">
                Select a market from Binary Pools first.
              </div>
            )}
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
              <strong className="text-white">Honest resolution boundary:</strong> the SHA-256 packet
              anchors the market PDA, Solana slot, pool-implied YES %, and your deterministic
              5-Pillar observation. Only the market authority/resolver can call{' '}
              <code className="text-[#00F0FF]">resolveMarket</code> on Devnet. Sovereign never
              auto-resolves with a fake oracle.
            </div>
          </div>
          <div className="space-y-3 lg:col-span-5">
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-[#14F195]" /> RESOLVER ACTION (Devnet)
              </span>
              {selectedMarket ? (
                <>
                  <p className="mt-1 font-mono text-[10px] text-slate-400">
                    {selectedMarket.decoded.name} · {selectedMarket.decoded.resolved
                      ? `already resolved ${selectedMarket.decoded.winningSide === 1 ? 'YES' : 'NO'}`
                      : selectedMarket.decoded.isExpired
                        ? 'expired — resolver may settle'
                        : `${Math.floor(selectedMarket.decoded.remainingSecs / 60)}m until expiry`}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={
                        Boolean(txPending) ||
                        selectedMarket.decoded.resolved ||
                        !selectedMarket.decoded.isExpired
                      }
                      onClick={() => void handleResolveMarket('yes')}
                      className="rounded-xl border border-[#14F195]/50 bg-[#14F195]/15 px-3 py-2 font-mono text-[11px] font-bold text-[#14F195] disabled:opacity-40"
                    >
                      Resolve YES
                    </button>
                    <button
                      type="button"
                      disabled={
                        Boolean(txPending) ||
                        selectedMarket.decoded.resolved ||
                        !selectedMarket.decoded.isExpired
                      }
                      onClick={() => void handleResolveMarket('no')}
                      className="rounded-xl border border-rose-400/50 bg-rose-500/15 px-3 py-2 font-mono text-[11px] font-bold text-rose-200 disabled:opacity-40"
                    >
                      Resolve NO
                    </button>
                  </div>
                  <a
                    href={solscanAccountUrl(selectedMarket.decoded.publicKey, 'devnet')}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 hover:text-[#00F0FF]"
                  >
                    Inspect market PDA <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              ) : (
                <p className="mt-1 font-mono text-[10px] text-slate-400">No market selected.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Grid: Markets List + Execution Ticket (Binary Pools view) */}
      {arenaView === 'pools' && (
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
                  step="any"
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

              <div className="mt-3">
                <MandateGuardPanel
                  mandate={mandate}
                  onChangeMandate={setMandate}
                  decision={mandateDecision}
                  exceptionApproved={exceptionApproved}
                  onApproveException={() => setExceptionApproved(true)}
                  onClearException={() => setExceptionApproved(false)}
                />
              </div>

              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDirection(haircutSide === 'yes' ? 'yesToNo' : 'noToYes');
                    setExceptionApproved(false);
                  }}
                  className="flex-1 rounded-xl border border-[#00F0FF]/45 bg-[#00F0FF]/10 px-3 py-2 font-mono text-[10px] font-bold text-[#00F0FF] hover:bg-[#00F0FF]/20"
                  title="Exit a stale thesis through the 0%-fee YES↔NO curve instead of paying a second 2% USDC leg"
                >
                  0%-Fee Regime Flip ({haircutSide === 'yes' ? 'YES→NO' : 'NO→YES'})
                </button>
              </div>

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
                    step="any"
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
          ) : displayMarket ? (
            <div className="glass-card space-y-3 rounded-3xl p-5">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  Sandbox Preview · Live Ticket Offline
                </span>
                <h4 className="mt-0.5 font-display text-base font-bold text-white">
                  Mandate Guard is armed
                </h4>
                <p className="mt-1 font-mono text-[10px] leading-relaxed text-slate-400">
                  The standing key evaluates every order before signature. Connect to Devnet (or
                  open the Vercel deployment) to load live pools and enable execution.
                </p>
              </div>
              <MandateGuardPanel
                mandate={mandate}
                onChangeMandate={setMandate}
                decision={mandateDecision}
                exceptionApproved={exceptionApproved}
                onApproveException={() => setExceptionApproved(true)}
                onClearException={() => setExceptionApproved(false)}
              />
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
                    max="720"
                    step="any"
                    value={newHours}
                    onChange={(e) => setNewHours(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
                  />
                  <span className="mt-1 block font-mono text-[9px] text-slate-500">
                    Any decimal · 24 = 24h · 23.8 = 23h 48m (0.1h–720h)
                  </span>
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">Initial YES %</label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    step="1"
                    value={newInitPct}
                    onChange={(e) => setNewInitPct(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">Initial mUSDC</label>
                  <input
                    type="number"
                    min="10"
                    step="any"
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
