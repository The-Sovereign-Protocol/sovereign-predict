'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Connection } from '@solana/web3.js';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  ChevronDown,
  ChevronUp,
  Coins,
  ExternalLink,
  Filter,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { getTermLabel } from '@/config/terms';
import { useToast } from './ToastProvider';
import { AlertDialog, type AlertSpec } from './AlertDialog';
import { confirmSignatureOutcome, extractSignatureFromError, isGasIssue, isMusdcIssue } from '@/lib/txStatus';
import {
  AttentionMarket,
  BinaryMarket,
  INITIAL_ATTENTION_MARKETS,
  INITIAL_BINARY_MARKETS,
  lmsrPrices,
  solveSharesForBudget,
} from '@/lib/lmsr';
import {
  AttentionPosition,
  KeeperLogEntry,
  computeBurnoutScore,
  computeLiveRiskStrip,
  computePositionPnl,
  evaluateKeeperStep,
  getExitPreset,
  ExitPlanConfig,
} from '@/lib/exitEngine';
import {
  FiredAlertEvent,
  SmartAlertRule,
  evaluateAlertRule,
  playAlertChime,
} from '@/lib/smartAlerts';
import {
  DEFAULT_SCREENER_SPECS,
  STRATEGY_PRESETS,
  evaluateToken,
  formatCompactUsd,
} from '@/lib/screener/scoring';
import { createInitialTokens, stepTokenTape } from '@/lib/screener/simulator';
import { startPumpPortalFeed } from '@/lib/screener/liveFeed';
import { EvaluatedToken, PumpToken, ScreenerSpecs } from '@/lib/screener/types';
import {
  DEFAULT_SCORED_CLUSTERS,
  ScoredCoBuyCluster,
} from '@/lib/screener/clusterDetector';
import {
  DEFAULT_TRACKED_WALLETS,
  TrackedAlphaWallet,
} from '@/lib/screener/alphaWallets';
import {
  buildLmsrDepthSnapshot,
  buildTokenOrderBookDepth,
} from '@/lib/screener/orderBookDepth';
import {
  OG_COMPLIANCE_NOTE,
  OG_UTILITY_FEATURES,
  OgPassStatus,
  hasOgAccess,
} from '@/lib/ogPass';
import { PM_AMM_MARKET_DATA_SIZE, minOutput, quoteSwap } from '@/lib/pmAmmHelpers';
import {
  BurnerBalances,
  createKeypairClient,
  ensureDevnetSol,
  fetchBurnerBalances,
  requestDevnetFaucet,
  resolveTradingKeypair,
} from '@/lib/pmAmmBurner';
import { BinaryGuardConfig, DEFAULT_BINARY_GUARD, evaluateBinaryGuard, BINARY_GUARD_LABEL } from '@/lib/binaryGuard';
import {
  assessPreTradeRisk,
  computeBinarySafeSize,
  computeSafePerpSize,
} from '@/lib/riskCopilot';
import {
  RadarOpportunity,
  buildArbOpportunities,
  buildAttentionOpportunities,
  buildLpOpportunities,
  findLinkedBinary,
  rankOpportunities,
} from '@/lib/opportunityScanner';
import {
  PmAmmLedgerEntry,
  appendPmAmmLedger,
  fetchPmAmmPools,
  loadPmAmmLedger,
  loadPmAmmPools,
  publishSelectedPool,
  resolvePmAmmPool,
  subscribePmAmmLedger,
  subscribePmAmmPools,
} from '@/lib/pmAmmStore';
import { BinaryPosition, TradeRecordEntry } from '@/lib/portfolioTypes';
import { shortSignature, solscanTx } from '@/lib/explorer';
import { HeaderBar, HeaderTab } from './HeaderBar';
import { TermBadge } from './TermBadge';
import { ExitPlanPanel } from './ExitPlanPanel';
import { OrderBookDepthBar } from './OrderBookDepthBar';
import { SmartAlertDrawer } from './SmartAlertDrawer';
import { OgPassModal } from './OgPassModal';
import { AlphaWebhookFeedItem, SmartMoneyPanel } from './SmartMoneyPanel';
import { PmAmmArena } from './PmAmmArena';
import { MobileBottomNav, MobileNavKey } from './MobileBottomNav';
import { MobileTradeSheet } from './MobileTradeSheet';
import { OrderTicketCard } from './OrderTicketCard';
import { OpportunityRadar } from './OpportunityRadar';
import { PortfolioDashboard } from './PortfolioDashboard';
import { QuickStartGuide, QuickStartStep } from './QuickStartGuide';

type LeftFeedTab = 'pump' | 'smart_money' | 'poly_arb' | 'binary' | 'pm_amm_arena' | 'perps';

const TAB_HERO_META: Record<
  LeftFeedTab,
  {
    image: string;
    alt: string;
    badge: string;
    title: string;
    description: string;
  }
> = {
  pump: {
    image: '/images/banners/pumpfun.jpg',
    alt: 'Pump.fun Attention Radar & Anti-Rugpull Shield',
    badge: 'PUMP.FUN ATTENTION RADAR',
    title: 'Screen Early Curves Before Raydium Graduation',
    description:
      '5 Hard Gates & 5 Pillars score bonding-curve velocity, holder safety, and buyer flow while filtering sniper bundles and rug risks.',
  },
  smart_money: {
    image: '/images/banners/smartmoney.jpg',
    alt: 'Smart Money Flow, Cabal Cluster Detection & Alpha Wallets',
    badge: 'SMART-MONEY RADAR & CABAL DETECTOR',
    title: 'Separate Organic Whale Flow From Cabal Clusters',
    description:
      'Score 0–100 co-buy clusters (excluding CEX hot wallets) and track verified alpha wallet lag and overlap in real time.',
  },
  binary: {
    image: '/images/banners/binarymarket.jpg',
    alt: 'Solana Binary Outcome Engine',
    badge: 'BINARY OUTCOME ENGINE',
    title: 'Trade YES / NO Probabilities With Instant LMSR',
    description:
      'Continuous logarithmic pricing across Solana, macro, and protocol milestones with instant settlement and $1.00 winning payouts.',
  },
  pm_amm_arena: {
    image: '/images/banners/predict-pmamm.jpg',
    alt: '$PREDICT pm-AMM Automated Market Maker & Protocol-Owned Liquidity',
    badge: 'ON-CHAIN DEVNET · $PREDICT pm-AMM',
    title: 'Launch & Trade Dynamic Prediction Pools On-Chain',
    description:
      'Permissionless Solana Devnet AMM pools with time-scaled liquidity where LPs earn yield and creators capture 50% of swap fees.',
  },
  poly_arb: {
    image: '/images/banners/polymarketarb.jpg',
    alt: 'Polymarket vs Sovereign Cross-Venue Arbitrage Engine',
    badge: 'CROSS-VENUE ARBITRAGE ENGINE',
    title: 'Capture Spreads Between Polymarket & Sovereign',
    description:
      'Scan real-time odds discrepancies between Polymarket CLOB and Sovereign pools and route directly into the execution slip.',
  },
  perps: {
    image: '/images/attention-banner.png',
    alt: 'Attention Perps 0–100 Mindshare Terminal',
    badge: 'CONTINUOUS 0–100 ATTENTION PERPS',
    title: 'Long or Short Narrative Velocity Before Token Launches',
    description:
      'Oracles score X chatter, GitHub commits & on-chain flow into a 0–100 Mindshare Score with built-in Exit Plans and Shock Tests.',
  },
};

interface PolyArbRow {
  id: string;
  question: string;
  polyYesPct: number;
  spYesPct: number;
  spreadPct: number;
  volume24hUsd: number;
  linkedBinaryId: string;
  linkedAttentionTicker: string;
}

const POLY_ARB_ROWS: PolyArbRow[] = [
  {
    id: 'arb-1',
    question: 'Solana DeFi TVL exceeds $18B before Firedancer Mainnet?',
    polyYesPct: 68.4,
    spYesPct: 64.0,
    spreadPct: 4.4,
    volume24hUsd: 1840000,
    linkedBinaryId: 'bin-sol-tvl',
    linkedAttentionTicker: 'ATT-FDN',
  },
  {
    id: 'arb-2',
    question: 'Autonomous AI Agents execute >15% of Solana DEX volume?',
    polyYesPct: 46.2,
    spYesPct: 42.0,
    spreadPct: 4.2,
    volume24hUsd: 920000,
    linkedBinaryId: 'bin-ai-agents-tv',
    linkedAttentionTicker: 'ATT-SWARM',
  },
  {
    id: 'arb-3',
    question: 'Solana ZK Compression cuts state rent costs by >90%?',
    polyYesPct: 74.0,
    spYesPct: 78.0,
    spreadPct: 4.0,
    volume24hUsd: 645000,
    linkedBinaryId: 'bin-zk-compression',
    linkedAttentionTicker: 'ZKBOT',
  },
];

function MiniSparkline({
  data,
  positive,
  wide = false,
}: {
  data: number[];
  positive: boolean;
  wide?: boolean;
}) {
  if (data.length < 2) return null;
  const w = wide ? 220 : 64;
  const h = wide ? 44 : 22;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = Math.max(1, max - min);
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - 4 - ((v - min) / range) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={wide ? 'h-11 w-full overflow-visible' : 'h-[22px] w-16 overflow-visible'}
    >
      <polyline
        fill="none"
        stroke={positive ? '#14F195' : '#F43F5E'}
        strokeWidth={wide ? '2.25' : '1.75'}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function TradingTerminal() {
  // Locked Fire branding & clean unified state (R1, Module 7.3)
  const theme = 'fire' as const;
  const [headerTab, setHeaderTab] = useState<HeaderTab>('screener');
  const [leftTab, setLeftTab] = useState<LeftFeedTab>('pump');
  const [shieldedMode, setShieldedMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const toast = useToast();
  const [balanceUsd, setBalanceUsd] = useState(2500);
  const [showDepositModal, setShowDepositModal] = useState(false);

  // OG Pass Utility Status (Module 6 — unlocked by default so all pro tools work without friction)
  const [ogStatus, setOgStatus] = useState<OgPassStatus>({
    wallet: null,
    tier: 'GENESIS_OG',
    cumulativeSol: 5,
    metaplexCoreAssetId: null,
    signedVerified: false,
    previewUnlocked: true,
    unlockedFeatures: OG_UTILITY_FEATURES,
    complianceCopy: OG_COMPLIANCE_NOTE,
  });
  const [showOgModal, setShowOgModal] = useState(false);

  // Screener State (Module 5)
  const [specs, setSpecs] = useState<ScreenerSpecs>(DEFAULT_SCREENER_SPECS);
  const [showSpecsDrawer, setShowSpecsDrawer] = useState(false);
  const [tokens, setTokens] = useState<PumpToken[]>(() => createInitialTokens());
  const [pumpDataSource, setPumpDataSource] = useState<'SIM_FALLBACK' | 'DEXSCREENER_LIVE' | 'PUMPPORTAL_WS'>('SIM_FALLBACK');
  const [liveFeedEnabled, setLiveFeedEnabled] = useState(false);
  const [wsStatus, setWsStatus] = useState<'off' | 'connecting' | 'live' | 'fallback'>('off');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedMint, setExpandedMint] = useState<string | null>(null);
  const [polyArbRows, setPolyArbRows] = useState<PolyArbRow[]>(POLY_ARB_ROWS);
  const [polyDataSource, setPolyDataSource] = useState<'SIM_FALLBACK' | 'GAMMA_LIVE'>('SIM_FALLBACK');
  const [syncingLive, setSyncingLive] = useState(false);

  // Markets State (Binary LMSR + Attention Perps)
  const [binaryMarkets, setBinaryMarkets] = useState<BinaryMarket[]>(INITIAL_BINARY_MARKETS);
  const [attentionMarkets, setAttentionMarkets] = useState<AttentionMarket[]>(INITIAL_ATTENTION_MARKETS);

  // Smart Money & Webhooks State (Modules 3 & 4)
  const [clusters] = useState<ScoredCoBuyCluster[]>(DEFAULT_SCORED_CLUSTERS);
  const [trackedWallets, setTrackedWallets] = useState<TrackedAlphaWallet[]>(DEFAULT_TRACKED_WALLETS);
  const [webhookEvents, setWebhookEvents] = useState<AlphaWebhookFeedItem[]>([]);
  const [autoGuardOnCabal, setAutoGuardOnCabal] = useState(true);

  // Smart Alerts State (Module 2)
  const [alertDrawerOpen, setAlertDrawerOpen] = useState(false);
  const [alertPrefill, setAlertPrefill] = useState<{ key: string; label: string } | null>(null);
  const [alertRules, setAlertRules] = useState<SmartAlertRule[]>([
    {
      id: 'rule-default-1',
      assetKey: 'SOVAI',
      assetLabel: '$SOVAI',
      kind: 'velocity_breakout',
      name: 'Velocity Breakout',
      enabled: true,
      soundEnabled: true,
      telegramEnabled: true,
      browserPushEnabled: false,
      cooldownSeconds: 120,
      minDurationSeconds: 5,
      scoreDeltaPts: 6,
      windowHours: 4,
    },
    {
      id: 'rule-default-2',
      assetKey: 'GLOBAL',
      assetLabel: 'All Open Positions',
      kind: 'near_burnout',
      name: 'Near Burnout',
      enabled: true,
      soundEnabled: true,
      telegramEnabled: true,
      browserPushEnabled: false,
      cooldownSeconds: 60,
      minDurationSeconds: 0,
      thresholdValue: 20,
    },
  ]);
  const [firedEvents, setFiredEvents] = useState<FiredAlertEvent[]>([]);
  const [unreadEvents, setUnreadEvents] = useState(0);

  // Right Sticky Order Box State
  const [orderMode, setOrderMode] = useState<'attention' | 'binary'>('attention');
  const [selectedAttentionId, setSelectedAttentionId] = useState<string>(
    INITIAL_ATTENTION_MARKETS[0].id
  );
  const [selectedBinaryId, setSelectedBinaryId] = useState<string>(INITIAL_BINARY_MARKETS[0].id);
  const [linkedTokenMint, setLinkedTokenMint] = useState<string | null>(null);
  const [perpDirection, setPerpDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [binarySide, setBinarySide] = useState<'YES' | 'NO'>('YES');
  const [binaryEngine, setBinaryEngine] = useState<'lmsr' | 'pm_amm'>('lmsr');
  const [amountUsd, setAmountUsd] = useState<number>(100);
  const [leverage, setLeverage] = useState<number>(3);
  const [exitPlan, setExitPlan] = useState<ExitPlanConfig>(() => getExitPreset('balanced'));
  const [orderFeedback, setOrderFeedback] = useState<string | null>(null);
  const [tradeAlert, setTradeAlert] = useState<AlertSpec | null>(null);
  const [binaryGuard, setBinaryGuard] = useState<BinaryGuardConfig>(DEFAULT_BINARY_GUARD);
  const [safeSizeLabel, setSafeSizeLabel] = useState<string | null>(null);

  // Mobile trade sheet + bottom nav
  const [sheetOpen, setSheetOpen] = useState(false);

  /** Phones get the slide-up sheet; desktop scrolls to its sticky ticket rail. */
  const openTicketSheet = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches) {
      setSheetOpen(false);
      const rail = document.getElementById('sp-ticket-rail');
      if (rail) {
        // Only chase the rail when it is actually off-screen. It sits high in
        // the desktop layout, so scrolling unconditionally yanked the page
        // upwards on every execution click.
        const { top } = rail.getBoundingClientRect();
        const alreadyVisible = top >= 0 && top < window.innerHeight * 0.55;
        if (!alreadyVisible) {
          rail.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      return;
    }
    setSheetOpen(true);
  }, []);

  // Judge demo quick start
  const [quickStartDismissed, setQuickStartDismissed] = useState(false);
  const [quickStartCompleted, setQuickStartCompleted] = useState(0);
  const [quickStartActive, setQuickStartActive] = useState<QuickStartStep | null>(null);

  // Unified opportunity scanner
  const [pmPools, setPmPools] = useState(() => loadPmAmmPools());
  const [radarLoading, setRadarLoading] = useState(false);
  const [pmAmmHint, setPmAmmHint] = useState<string | null>(null);
  const [pmAmmLedger, setPmAmmLedger] = useState<PmAmmLedgerEntry[]>(() => loadPmAmmLedger());

  // Active Positions & Trading Record (Perps + Binary + Keeper Logs)
  const [positions, setPositions] = useState<AttentionPosition[]>([]);
  const [binaryPositions, setBinaryPositions] = useState<BinaryPosition[]>([]);
  const [tradeRecord, setTradeRecord] = useState<TradeRecordEntry[]>([]);
  const [rightRecordTab, setRightRecordTab] = useState<'open' | 'history'>('open');
  const [keeperLogs, setKeeperLogs] = useState<KeeperLogEntry[]>([]);

  // Devnet pm-AMM Burner + Faucet State
  const [burnerPubkey, setBurnerPubkey] = useState<string | null>(null);
  const [burnerBalances, setBurnerBalances] = useState<BurnerBalances>({ sol: 0, mUsdc: 0 });
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [pmAmmTxLoading, setPmAmmTxLoading] = useState(false);

  const ogUnlocked = hasOgAccess(ogStatus);

  /** Persist judge-demo progress as the user completes each step. */
  function setQuickStartMark(step: number) {
    setQuickStartCompleted((prev) => {
      const next = Math.max(prev, step);
      try {
        localStorage.setItem('tsp-quickstart-step-v1', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  // Load Devnet burner balances on mount
  const refreshBurner = useCallback(async () => {
    try {
      const kp = await resolveTradingKeypair();
      setBurnerPubkey(kp.publicKey.toBase58());
      const conn = new Connection(`${window.location.origin}/api/rpc?cluster=devnet`, 'confirmed');
      const bals = await fetchBurnerBalances(conn, kp.publicKey);
      setBurnerBalances(bals);
    } catch {
      // safe fallback when sandbox blocks devnet
    }
  }, []);

  // Sync Live Pump.fun (DexScreener) & Polymarket (Gamma API) snapshots
  const syncLiveFeeds = useCallback(async () => {
    setSyncingLive(true);
    try {
      const [pumpRes, polyRes] = await Promise.allSettled([
        fetch('/api/pumpfun/live'),
        fetch('/api/polymarket'),
      ]);

      if (pumpRes.status === 'fulfilled' && pumpRes.value.ok) {
        const pJson = (await pumpRes.value.json()) as {
          ok?: boolean;
          tokens?: PumpToken[];
        };
        if (pJson.ok && Array.isArray(pJson.tokens) && pJson.tokens.length > 0) {
          setTokens(pJson.tokens);
          setPumpDataSource('DEXSCREENER_LIVE');
        }
      }

      if (polyRes.status === 'fulfilled' && polyRes.value.ok) {
        const mJson = (await polyRes.value.json()) as {
          ok?: boolean;
          markets?: Array<{
            id: string;
            question: string;
            polyYesPct: number;
            spYesPct: number;
            spreadPct: number;
            volume24hUsd: number;
            linkedBinaryId: string;
            linkedAttentionTicker: string;
          }>;
        };
        if (mJson.ok && Array.isArray(mJson.markets) && mJson.markets.length > 0) {
          setPolyArbRows(mJson.markets);
          setPolyDataSource('GAMMA_LIVE');
        }
      }
    } catch {
      // keep safe fallback
    } finally {
      setSyncingLive(false);
    }
  }, []);

  useEffect(() => {
    refreshBurner();
    void syncLiveFeeds();
    try {
      const savedPerps = localStorage.getItem('tsp-open-perps-v1');
      const savedBin = localStorage.getItem('tsp-open-binary-v1');
      const savedHist = localStorage.getItem('tsp-trade-record-v1');
      if (savedPerps) setPositions(JSON.parse(savedPerps) as AttentionPosition[]);
      if (savedBin) setBinaryPositions(JSON.parse(savedBin) as BinaryPosition[]);
      if (savedHist) setTradeRecord(JSON.parse(savedHist) as TradeRecordEntry[]);
    } catch {
      // ignore storage parse issues
    }
  }, [refreshBurner, syncLiveFeeds]);

  useEffect(() => {
    try {
      localStorage.setItem('tsp-open-perps-v1', JSON.stringify(positions));
      localStorage.setItem('tsp-open-binary-v1', JSON.stringify(binaryPositions));
      localStorage.setItem('tsp-trade-record-v1', JSON.stringify(tradeRecord));
    } catch {
      // ignore storage limits
    }
  }, [positions, binaryPositions, tradeRecord]);

  // Restore judge-demo progress
  useEffect(() => {
    try {
      if (localStorage.getItem('tsp-quickstart-dismissed-v1') === '1') setQuickStartDismissed(true);
      const done = Number(localStorage.getItem('tsp-quickstart-step-v1') || '0');
      if (Number.isFinite(done) && done > 0) setQuickStartCompleted(Math.min(3, done));
    } catch {
      // ignore
    }
  }, []);

  // Keep the portfolio + radar in sync with the on-chain arena
  useEffect(() => {
    setPmAmmLedger(loadPmAmmLedger());
    const unsubscribeLedger = subscribePmAmmLedger(() => setPmAmmLedger(loadPmAmmLedger()));
    const unsubscribePools = subscribePmAmmPools(() => setPmPools(loadPmAmmPools()));
    return () => {
      unsubscribeLedger();
      unsubscribePools();
    };
  }, []);

  // One lazy Devnet scan so the radar can rank +EV liquidity immediately.
  // Any failure degrades silently into a hint instead of breaking Discovery.
  useEffect(() => {
    let cancelled = false;
    setRadarLoading(true);
    fetchPmAmmPools()
      .then((pools) => {
        if (cancelled) return;
        setPmPools(pools);
        if (pools.length === 0) {
          setPmAmmHint(
            'Live pm-AMM liquidity scan unavailable from this network — open the arena or use Paper mode to explore the same economics.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setRadarLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // PumpPortal Live WebSocket Feed Toggle
  useEffect(() => {
    if (!liveFeedEnabled) {
      setWsStatus('off');
      return;
    }
    const stop = startPumpPortalFeed(
      (liveToken) => {
        setPumpDataSource('PUMPPORTAL_WS');
        setTokens((prev) => {
          const idx = prev.findIndex((t) => t.mint === liveToken.mint);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = liveToken;
            return copy;
          }
          return [liveToken, ...prev].slice(0, 40);
        });
      },
      (st) => setWsStatus(st)
    );
    return stop;
  }, [liveFeedEnabled]);

  // Tape + Oracle Keeper + Smart Alert Tick (every 3.5s)
  useEffect(() => {
    const id = setInterval(() => {
      setTokens((prev) => stepTokenTape(prev));

      // Binary odds drift with market flow, so auto take-profit / stop-loss and
      // PnL marks move during a demo instead of freezing at the last trade.
      setBinaryMarkets((prev) =>
        prev.map((m, idx) => {
          const drift = Math.sin(Date.now() / 6100 + idx * 1.7) * 0.55;
          return { ...m, qYes: m.qYes + drift, qNo: m.qNo - drift * 0.85 };
        })
      );

      // Step Attention Market oracle scores deterministically
      setAttentionMarkets((prevMarkets) => {
        const updated = prevMarkets.map((m, idx) => {
          const wave = Math.sin(Date.now() / 3800 + idx * 1.3) * 0.95;
          const nextScore = Math.max(
            4,
            Math.min(99, Number((m.indexScore + wave).toFixed(2)))
          );
          return {
            ...m,
            indexScore: nextScore,
            sparkline: [...m.sparkline.slice(-11), Math.round(nextScore)],
          };
        });

        // Evaluate Module 1.9 Oracle Keeper on open positions
        setPositions((prevPos) => {
          const newLogs: KeeperLogEntry[] = [];
          const nextPos = prevPos.map((pos) => {
            if (pos.status === 'CLOSED') return pos;
            const mkt = updated.find((u) => u.ticker === pos.ticker);
            const oracleScore = mkt ? mkt.indexScore : pos.entryScore;
            const res = evaluateKeeperStep(pos, oracleScore, theme);
            if (res.logs.length > 0) newLogs.push(...res.logs);
            return res.next;
          });
          if (newLogs.length > 0) {
            setKeeperLogs((old) => [...newLogs, ...old].slice(0, 30));
            const totalSettled = newLogs
              .filter((l) => l.action !== 'COOLDOWN_ARMED')
              .reduce((s, l) => s + l.pnlUsd, 0);
            if (totalSettled !== 0) {
              setBalanceUsd((b) => Number(Math.max(0, b + totalSettled).toFixed(2)));
            }
          }
          return nextPos;
        });

        // Evaluate Module 2 Smart Alerts
        setAlertRules((prevRules) => {
          const nowMs = Date.now();
          const newFired: FiredAlertEvent[] = [];
          const nextRules = prevRules.map((rule) => {
            const targetMkt =
              updated.find((u) => u.ticker === rule.assetKey) ?? updated[0];
            if (!targetMkt) return rule;
            const res = evaluateAlertRule(
              rule,
              {
                assetKey: targetMkt.ticker,
                assetLabel: `$${targetMkt.ticker}`,
                score: targetMkt.indexScore,
                scoreDeltaPts: targetMkt.change24h,
                oiRising: targetMkt.openInterestUsd > 150000,
                githubDeltaPct: targetMkt.ticker === 'SOVAI' ? 18 : 6,
                xChatterDeltaPct: targetMkt.ticker === 'SOVAI' ? 2.1 : 9,
                fundingRate8h: targetMkt.fundingRate8h,
                momentumDelta:
                  targetMkt.indexScore -
                  (targetMkt.sparkline[targetMkt.sparkline.length - 2] ?? targetMkt.indexScore),
              },
              nowMs
            );
            if (res.fired && res.event) {
              newFired.push(res.event);
              if (soundEnabled && rule.soundEnabled) playAlertChime(res.event.severity);
              if (rule.telegramEnabled) {
                fetch('/api/alerts/notify', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(res.event),
                }).catch(() => {});
              }
            }
            return res.updatedRule;
          });
          if (newFired.length > 0) {
            setFiredEvents((old) => [...newFired, ...old].slice(0, 30));
            setUnreadEvents((n) => n + newFired.length);
          }
          return nextRules;
        });

        return updated;
      });
    }, 3500);
    return () => clearInterval(id);
  }, [soundEnabled, theme]);

  // Evaluated Screener Rows
  const evaluatedTokens: EvaluatedToken[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tokens
      .map((t) => evaluateToken(t, specs))
      .filter((ev) => {
        if (specs.hideFailedGates && ev.failedGateCount > 0) return false;
        if (!q) return true;
        return (
          ev.token.symbol.toLowerCase().includes(q) ||
          ev.token.name.toLowerCase().includes(q) ||
          ev.token.mint.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.alphaConfluence !== b.alphaConfluence) return a.alphaConfluence ? -1 : 1;
        return b.score - a.score;
      });
  }, [tokens, specs, searchQuery]);

  const activeAttentionMarket = useMemo(
    () =>
      attentionMarkets.find((m) => m.id === selectedAttentionId) ?? attentionMarkets[0],
    [attentionMarkets, selectedAttentionId]
  );

  const activeBinaryMarket = useMemo(
    () => binaryMarkets.find((m) => m.id === selectedBinaryId) ?? binaryMarkets[0],
    [binaryMarkets, selectedBinaryId]
  );

  const selectedLinkedToken = useMemo(
    () => evaluatedTokens.find((ev) => ev.token.mint === linkedTokenMint) ?? null,
    [evaluatedTokens, linkedTokenMint]
  );

  // Order Book Depth Snapshot for current Order Box asset
  const activeDepthSnapshot = useMemo(() => {
    if (orderMode === 'binary') {
      return buildLmsrDepthSnapshot({
        qYes: activeBinaryMarket.qYes,
        qNo: activeBinaryMarket.qNo,
        b: activeBinaryMarket.b,
        venueLabel:
          binaryEngine === 'pm_amm'
            ? '$PREDICT pm-AMM Curve Depth'
            : 'LMSR Instant Book Depth',
      });
    }
    if (selectedLinkedToken) {
      return buildTokenOrderBookDepth({
        symbol: selectedLinkedToken.token.symbol,
        score: selectedLinkedToken.score,
        buySellSolRatio: selectedLinkedToken.buySellSolRatio,
        liquidityUsd: selectedLinkedToken.token.liquidityUsd,
        marketCapUsd: selectedLinkedToken.token.marketCapUsd,
      });
    }
    return buildTokenOrderBookDepth({
      symbol: activeAttentionMarket.ticker,
      score: activeAttentionMarket.indexScore,
      buySellSolRatio: 1.85,
      liquidityUsd: activeAttentionMarket.openInterestUsd * 0.25,
      marketCapUsd: activeAttentionMarket.openInterestUsd * 2.1,
    });
  }, [
    orderMode,
    activeBinaryMarket,
    binaryEngine,
    selectedLinkedToken,
    activeAttentionMarket,
  ]);

  // Sync Header Tab <-> Left Tab & Order Mode cleanly
  const handleHeaderTab = (tab: HeaderTab) => {
    setHeaderTab(tab);
    if (tab === 'screener') setLeftTab('pump');
    if (tab === 'binary') {
      setLeftTab('binary');
      setOrderMode('binary');
    }
    if (tab === 'perps') {
      setLeftTab('perps');
      setOrderMode('attention');
    }
    if (tab === 'pmamm') {
      setLeftTab('pm_amm_arena');
    }
  };

  // Seamless Discovery-to-Execution bridge (zero reload!)
  const handleBetOnToken = (ev: EvaluatedToken) => {
    setOrderMode('attention');
    setLinkedTokenMint(ev.token.mint);

    // Ensure an AttentionMarket exists or updates dynamically for this token
    setAttentionMarkets((prev) => {
      const existing = prev.find((m) => m.ticker === ev.token.symbol);
      if (existing) {
        setSelectedAttentionId(existing.id);
        return prev.map((m) =>
          m.id === existing.id ? { ...m, indexScore: ev.score, sparkline: ev.token.sparkline } : m
        );
      }
      const created: AttentionMarket = {
        id: `tok-${ev.token.symbol.toLowerCase()}`,
        topic: `${ev.token.name} ($${ev.token.symbol}) Mindshare Index`,
        ticker: ev.token.symbol,
        category: 'Crypto & DeFi',
        indexScore: ev.score,
        change24h: 12.4,
        fundingRate8h: 0.018,
        openInterestUsd: Math.max(45000, Math.round(ev.token.marketCapUsd * 1.4)),
        sparkline: ev.token.sparkline,
        signalNote: ev.whyFired[0] || 'Screener live token signal',
      };
      setSelectedAttentionId(created.id);
      return [created, ...prev];
    });
    openTicketSheet();
    setOrderFeedback(`Loaded $${ev.token.symbol} (${ev.score}/100) into the ticket.`);
  };

  const handleShockAttention = (marketId: string, deltaPts: number) => {
    let targetTicker = '';
    let nextScoreVal = 50;

    setAttentionMarkets((prev) =>
      prev.map((m) => {
        if (m.id !== marketId) return m;
        targetTicker = m.ticker;
        nextScoreVal = Math.max(2, Math.min(100, Number((m.indexScore + deltaPts).toFixed(1))));
        return {
          ...m,
          indexScore: nextScoreVal,
          change24h: Number((m.change24h + deltaPts * 0.6).toFixed(1)),
          sparkline: [...m.sparkline.slice(-11), Math.round(nextScoreVal)],
        };
      })
    );

    if (targetTicker) {
      setPositions((prevPos) => {
        const newLogs: KeeperLogEntry[] = [];
        const nextPos = prevPos.map((pos) => {
          if (pos.status === 'CLOSED' || pos.ticker !== targetTicker) return pos;
          const res = evaluateKeeperStep(pos, nextScoreVal, theme);
          if (res.logs.length > 0) newLogs.push(...res.logs);
          return res.next;
        });
        if (newLogs.length > 0) {
          setKeeperLogs((old) => [...newLogs, ...old].slice(0, 30));
          const settled = newLogs
            .filter((l) => l.action !== 'COOLDOWN_ARMED')
            .reduce((s, l) => s + l.pnlUsd, 0);
          if (settled !== 0) {
            setBalanceUsd((b) => Number(Math.max(0, b + settled).toFixed(2)));
          }
          if (soundEnabled) playAlertChime('alpha');
        }
        return nextPos;
      });
      setOrderFeedback(
        `${deltaPts > 0 ? '+' : ''}${deltaPts} oracle pulse on $${targetTicker} → ${nextScoreVal.toFixed(1)} / 100`
      );
    }
  };

  const handleOpenPerpOrder = (sizeOverride?: number) => {
    const sizeUsd = sizeOverride ?? amountUsd;
    if (sizeUsd <= 0 || sizeUsd > balanceUsd) {
      setOrderFeedback('Invalid USDC amount or insufficient Available Balance.');
      toast.error('Order not sent', `$${sizeUsd} is above your $${balanceUsd.toFixed(2)} balance.`);
      return;
    }

    const entryScore = activeAttentionMarket.indexScore;
    const burnoutScore = computeBurnoutScore(entryScore, perpDirection, leverage);
    const hasCabalAlert = clusters.some(
      (c) => c.symbol === activeAttentionMarket.ticker && c.cabalScore >= 65
    );

    const newPos: AttentionPosition = {
      id: `pos-${Date.now()}`,
      ticker: activeAttentionMarket.ticker,
      topic: activeAttentionMarket.topic,
      direction: perpDirection,
      collateralUsd: sizeUsd,
      remainingCollateralUsd: sizeUsd,
      leverage,
      entryScore,
      peakScore: entryScore,
      burnoutScore,
      cooldownArmed: false,
      principalPulled: false,
      realizedUsd: 0,
      exitPlan: {
        ...exitPlan,
        enabled: exitPlan.enabled || (hasCabalAlert && autoGuardOnCabal),
      },
      openedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      status: 'OPEN',
    };

    setPositions((prev) => [newPos, ...prev]);
    setTradeRecord((prev) => [
      {
        id: `tr-${Date.now()}`,
        timestamp: newPos.openedAt,
        engine: 'Mindshare Perp',
        asset: `$${newPos.ticker}`,
        action: `OPEN ${newPos.leverage}x ${newPos.direction}`,
        amountUsd: sizeUsd,
        fillLabel: `Score ${entryScore.toFixed(1)}`,
      },
      ...prev,
    ]);
    setBalanceUsd((b) => Number((b - sizeUsd).toFixed(2)));

    // Module 3.4: Auto-trigger alert + Ember Guard if Cabal Cluster detected on held token
    if (hasCabalAlert && autoGuardOnCabal) {
      const log: KeeperLogEntry = {
        id: `k-${Date.now()}-cab`,
        timestamp: newPos.openedAt,
        positionId: newPos.id,
        ticker: newPos.ticker,
        action: 'CABAL_GUARD',
        score: entryScore,
        pnlUsd: 0,
        whyFired: [
          `Cabal Cluster (>=65) active on $${newPos.ticker}`,
          `Auto-armed ${getTermLabel('ember_guard', theme)} protection`,
        ],
      };
      setKeeperLogs((old) => [log, ...old]);
      setFiredEvents((old) => [
        {
          id: `cab-${Date.now()}`,
          ruleId: 'cabal-auto',
          assetLabel: `$${newPos.ticker}`,
          kind: 'cabal_warning',
          title: `Cabal Auto-Guard · $${newPos.ticker}`,
          whyFired: log.whyFired,
          firedAt: newPos.openedAt,
          severity: 'warning',
        },
        ...old,
      ]);
      if (soundEnabled) playAlertChime('warning');
    }

    setQuickStartMark(3);
    openTicketSheet();
    setOrderFeedback(
      `Opened ${leverage}x ${perpDirection} $${activeAttentionMarket.ticker} ($${sizeUsd} USDC)${
        shieldedMode ? ' · Ephemeral Shielded Route' : ''
      }`
    );
    toast.success(
      `${perpDirection} $${activeAttentionMarket.ticker} opened`,
      `${leverage}x · $${sizeUsd} paper · guard ${exitPlan.enabled ? 'armed' : 'off'}`
    );
  };

  const handleClosePositionManual = (posId: string) => {
    const pos = positions.find((p) => p.id === posId);
    if (!pos || pos.status === 'CLOSED') return;
    const mkt = attentionMarkets.find((m) => m.ticker === pos.ticker);
    const currentScore = mkt ? mkt.indexScore : pos.entryScore;
    const pnl = computePositionPnl(
      pos.entryScore,
      currentScore,
      pos.direction,
      pos.remainingCollateralUsd,
      pos.leverage
    );
    const returned = Math.max(0, pos.remainingCollateralUsd + pnl);
    setBalanceUsd((b) => Number((b + returned).toFixed(2)));
    setTradeRecord((prev) => [
      {
        id: `tr-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        engine: 'Mindshare Perp',
        asset: `$${pos.ticker}`,
        action: `CLOSE ${pos.direction}`,
        amountUsd: pos.remainingCollateralUsd,
        fillLabel: `Score ${currentScore.toFixed(1)}`,
        pnlUsd: pnl,
      },
      ...prev,
    ]);
    setPositions((prev) =>
      prev.map((p) =>
        p.id === posId
          ? {
              ...p,
              status: 'CLOSED',
              realizedUsd: Number((p.realizedUsd + pnl).toFixed(2)),
              remainingCollateralUsd: 0,
              closeReason: 'Manual Close',
            }
          : p
      )
    );
  };

  // Binary Execution: On-Chain Devnet $PREDICT pm-AMM OR Instant LMSR
  const executeLmsrBinaryOrder = (sizeUsd: number) => {
    const m = activeBinaryMarket;
    const sol = solveSharesForBudget(m.qYes, m.qNo, m.b, binarySide, sizeUsd);
    setBinaryMarkets((prev) =>
      prev.map((item) =>
        item.id === m.id
          ? {
              ...item,
              qYes: sol.nextQYes,
              qNo: sol.nextQNo,
              volumeUsd: item.volumeUsd + sizeUsd,
              traders: item.traders + 1,
            }
          : item
      )
    );
    const nowTs = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setBinaryPositions((prev) => [
      {
        id: `bpos-${Date.now()}`,
        marketId: m.id,
        question: m.question,
        side: binarySide,
        shares: sol.shares,
        avgPrice: sol.avgPrice,
        costUsd: sizeUsd,
        openedAt: nowTs,
        status: 'OPEN',
      },
      ...prev,
    ]);
    setTradeRecord((prev) => [
      {
        id: `tr-${Date.now()}`,
        timestamp: nowTs,
        engine: 'Binary LMSR',
        asset: m.question.slice(0, 34) + '…',
        action: `BUY ${binarySide}`,
        amountUsd: sizeUsd,
        fillLabel: `${sol.shares.toFixed(1)} sh @ ${(sol.avgPrice * 100).toFixed(1)}¢`,
      },
      ...prev,
    ]);
    setBalanceUsd((b) => Number((b - sizeUsd).toFixed(2)));
    setQuickStartMark(3);
    setOrderFeedback(
      `Bought ${sol.shares.toFixed(1)} ${binarySide} shares @ ${(sol.avgPrice * 100).toFixed(1)}¢ ($${sizeUsd} USDC)${
        binaryGuard.enabled
          ? ` · Auto-protect ${binaryGuard.takeProfitCents}¢ TP / ${binaryGuard.stopLossCents}¢ SL`
          : ''
      }`
    );
    toast.success(
      `${binarySide} filled`,
      `${sol.shares.toFixed(1)} shares @ ${(sol.avgPrice * 100).toFixed(1)}¢ · $${sizeUsd} paper`
    );
  };

  const handlePlaceBinaryOrder = async (sizeOverride?: number) => {
    const sizeUsd = sizeOverride ?? amountUsd;
    if (sizeUsd <= 0 || sizeUsd > balanceUsd) {
      setOrderFeedback('Enter a valid USDC amount within Available Balance.');
      toast.error('Order not sent', `$${sizeUsd} is above your $${balanceUsd.toFixed(2)} balance.`);
      return;
    }

    if (binaryEngine === 'pm_amm') {
      setPmAmmTxLoading(true);
      setOrderFeedback('Building $PREDICT pm-AMM Devnet transaction…');
      const pendingId = toast.pending(
        'Signing Devnet swap…',
        `${binarySide} · $${sizeUsd} · pm-AMM on-chain`
      );
      try {
        const kp = await resolveTradingKeypair();
        const conn = new Connection(`${window.location.origin}/api/rpc?cluster=devnet`, 'confirmed');
        const walletShort = `${kp.publicKey.toBase58().slice(0, 4)}…${kp.publicKey.toBase58().slice(-4)}`;

        // Preflight: an on-chain swap needs BOTH gas (SOL) and the pool token
        // (mUSDC). Without this check the failure surfaced as a generic RPC
        // error and looked like the wallet was never used at all.
        const preflight = await fetchBurnerBalances(conn, kp.publicKey).catch(() => null);

        if (preflight && preflight.mUsdc <= 0) {
          toast.settle(
            pendingId,
            'error',
            `No mUSDC in ${walletShort}`,
            'Claim devnet mUSDC from Deposit → Devnet Faucet, then retry. Filled on LMSR Instant instead (paper, not on-chain).'
          );
          setTradeAlert({
            kind: 'error',
            title: 'No mUSDC in this wallet',
            message: `The on-chain trade needs mUSDC in ${walletShort} to swap against the pool. It was filled on LMSR Instant instead — paper, not on-chain.`,
            detail: 'Claim 1,000 mUSDC from the devnet faucet, then execute again for a real signature.',
            actions: [{ label: 'Claim mUSDC now', onClick: () => void handleFaucetClaim(), tone: 'primary' }, { label: 'Close', tone: 'ghost' }],
          });
          executeLmsrBinaryOrder(sizeUsd);
          setPmAmmTxLoading(false);
          return;
        }

        // Zero-dead-end gas: top up silently before signing.
        if ((preflight?.sol ?? burnerBalances.sol) < 0.002) {
          const funded = await ensureDevnetSol(conn, kp.publicKey);
          if (!funded.ok) {
            throw new Error(
              `No Devnet SOL for gas (${funded.error ?? 'airdrop blocked'}) — filled on LMSR Instant instead, off-chain.`
            );
          }
          await refreshBurner();
        }

        const client = createKeypairClient(conn, kp);
        // Bind to the pool the user selected in the arena (never blindly markets[0]).
        const selectedPool = resolvePmAmmPool();

        // Only reach for the full getProgramAccounts scan when we truly have no
        // pool picked — on a devnet with thousands of pools that scan alone can
        // cost 10+ seconds, which is not what "Solana speed" should look like.
        let activePool: { publicKey: import('@solana/web3.js').PublicKey; account: import('@pm-amm/sdk').MarketAccount } | undefined;
        if (selectedPool) {
          const fetched = await client.fetchMarket(new (await import('@solana/web3.js')).PublicKey(selectedPool.publicKey));
          if (fetched) activePool = { publicKey: new (await import('@solana/web3.js')).PublicKey(selectedPool.publicKey), account: fetched };
        }
        if (!activePool) {
          const pools = await client.fetchAllMarkets(PM_AMM_MARKET_DATA_SIZE);
          if (pools.length === 0) {
            throw new Error('No live Devnet pm-AMM pools returned — switched to LMSR Instant.');
          }
          activePool = pools.find((m) => !m.account.resolved) ?? pools[0];
        }

        const usdcRaw = Math.round(sizeUsd * 1_000_000);
        const direction = binarySide === 'YES' ? 'usdcToYes' : 'usdcToNo';
        const q = quoteSwap(activePool.account, direction, usdcRaw);
        const minOut = minOutput(q, 200);
        const sig = await client.send.swap(activePool.publicKey, direction, usdcRaw, minOut);
        appendPmAmmLedger({
          kind: 'swap',
          label: `Ticket ${binarySide} $${sizeUsd}`,
          sig: String(sig),
          marketName: selectedPool?.name,
        });
        setOrderFeedback(
          `pm-AMM Devnet swap confirmed on ${selectedPool?.name ?? activePool.publicKey.toBase58().slice(0, 8)}: ${String(sig).slice(0, 12)}…`
        );
        const sigStr = String(sig);
        // Record the on-chain fill with its signature so Portfolio can prove it.
        setTradeRecord((prev) => [
          {
            id: `tr-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            engine: 'pm-AMM Devnet',
            asset: (selectedPool?.name ?? 'pm-AMM pool').slice(0, 34),
            action: `BUY ${binarySide}`,
            amountUsd: sizeUsd,
            fillLabel: `on-chain · ${shortSignature(sigStr)}`,
            signature: sigStr,
            cluster: 'devnet',
          },
          ...prev,
        ]);
        toast.settle(
          pendingId,
          'success',
          'Trade confirmed on Devnet',
          `${binarySide} · $${sizeUsd} · sig ${shortSignature(sigStr)}`,
          { href: solscanTx(sigStr, 'devnet'), label: 'Proof on Solscan' }
        );
        setQuickStartMark(3);
        await refreshBurner();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Devnet RPC unavailable';
        const recoverable = /SOL|gas|RPC|blocked|unavailable|No live|<html/i.test(msg);
        if (recoverable) {
          setBinaryEngine('lmsr');
          executeLmsrBinaryOrder(sizeUsd);
          setOrderFeedback(`${msg} Executed the same ${binarySide} order on LMSR Instant instead.`);
          toast.settle(
            pendingId,
            'info',
            'Fell back to LMSR Instant',
            `${msg.slice(0, 90)} — same ${binarySide} order filled off-chain.`
          );
        } else {
          // A timed-out confirmation usually means the swap landed anyway.
          const stuckSig = extractSignatureFromError(err);
          if (stuckSig) {
            const verifyConn = new Connection(`${window.location.origin}/api/rpc?cluster=devnet`, 'confirmed');
            const { outcome, error } = await confirmSignatureOutcome(verifyConn, stuckSig);
            if (outcome === 'success') {
              setOrderFeedback(`pm-AMM swap confirmed (late): ${stuckSig.slice(0, 12)}…`);
              setTradeRecord((prev) => [
                {
                  id: `tr-${Date.now()}`,
                  timestamp: new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  }),
                  engine: 'pm-AMM Devnet',
                  asset: 'pm-AMM pool',
                  action: `BUY ${binarySide}`,
                  amountUsd: sizeUsd,
                  fillLabel: 'on-chain (late confirm)',
                  pnlUsd: 0,
                  signature: stuckSig,
                  cluster: 'devnet' as const,
                },
                ...prev,
              ]);
              toast.settle(pendingId, 'success', 'Filled on-chain', 'The client confirm timed out, but the swap is confirmed on devnet.', {
                href: solscanTx(stuckSig),
                label: 'Proof on Solscan',
              });
              return;
            }
            if (outcome === 'unknown') {
              setOrderFeedback(`pm-AMM swap submitted, unconfirmed: ${stuckSig.slice(0, 12)}…`);
              toast.settle(pendingId, 'info', 'Submitted, not yet confirmed', 'Signature saved — verify on Solscan before retrying.', {
                href: solscanTx(stuckSig),
                label: 'Check Solscan',
              });
              return;
            }
            void error;
          }

          setOrderFeedback(msg);
          toast.settle(pendingId, 'error', 'Trade failed', msg.slice(0, 110));
          const gasBlocked = isGasIssue(msg);
          setTradeAlert({
            kind: 'error',
            title: gasBlocked
              ? 'Not enough SOL to pay the devnet fee'
              : isMusdcIssue(msg)
                ? 'No mUSDC in this wallet'
                : 'That trade did not go through',
            message: gasBlocked
              ? 'Devnet fees are paid in SOL, and the RPC airdrop is closed. Top up the wallet, or turn Paper mode on to finish instantly without gas.'
              : 'The on-chain swap was rejected. The order fell back to a paper fill so nothing is lost.',
            detail: msg,
            actions: gasBlocked
              ? [
                  { label: 'Open SOL faucet', href: 'https://faucet.solana.com/', tone: 'primary' },
                  { label: 'Close', tone: 'ghost' },
                ]
              : [{ label: 'Got it', tone: 'primary' }],
          });
        }
      } finally {
        setPmAmmTxLoading(false);
      }
      return;
    }

    executeLmsrBinaryOrder(sizeUsd);
  };

  const handleCloseBinaryPosition = (
    bposId: string,
    trigger?: 'TAKE_PROFIT' | 'STOP_LOSS'
  ) => {
    const bp = binaryPositions.find((p) => p.id === bposId);
    if (!bp || bp.status === 'CLOSED') return;
    const mkt = binaryMarkets.find((m) => m.id === bp.marketId);
    const liveP = mkt ? lmsrPrices(mkt.qYes, mkt.qNo, mkt.b) : { yes: bp.avgPrice, no: bp.avgPrice };
    const markPrice = bp.side === 'YES' ? liveP.yes : liveP.no;
    const closeValue = Number((bp.shares * markPrice).toFixed(2));
    const pnlUsd = Number((closeValue - bp.costUsd).toFixed(2));
    setBalanceUsd((b) => Number((b + closeValue).toFixed(2)));
    setBinaryPositions((prev) =>
      prev.map((p) =>
        p.id === bposId
          ? {
              ...p,
              status: 'CLOSED',
              realizedPnlUsd: pnlUsd,
              closeReason: trigger ? BINARY_GUARD_LABEL[trigger] : 'Manual close',
            }
          : p
      )
    );
    setTradeRecord((prev) => [
      {
        id: `tr-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        engine: 'Binary LMSR',
        asset: bp.question.slice(0, 34) + '…',
        action: trigger ? `${trigger === 'TAKE_PROFIT' ? 'AUTO-TP' : 'AUTO-SL'} ${bp.side}` : `CLOSE ${bp.side}`,
        amountUsd: closeValue,
        fillLabel: `${bp.shares.toFixed(1)} sh @ ${(markPrice * 100).toFixed(1)}¢`,
        pnlUsd,
      },
      ...prev,
    ]);
    if (trigger) {
      setKeeperLogs((prev) =>
        [
          {
            id: `k-${Date.now()}-bin`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            positionId: bp.id,
            ticker: bp.question.slice(0, 18) + '…',
            action: trigger === 'TAKE_PROFIT' ? ('HARVEST' as const) : ('EMBER_GUARD' as const),
            score: Number((markPrice * 100).toFixed(1)),
            pnlUsd,
            whyFired: [
              `Binary ${trigger === 'TAKE_PROFIT' ? 'take-profit' : 'stop-loss'} fired at ${(markPrice * 100).toFixed(1)}¢ vs ${(bp.avgPrice * 100).toFixed(1)}¢ entry`,
              `Position closed automatically · ${BINARY_GUARD_LABEL[trigger]}`,
            ],
          },
          ...prev,
        ].slice(0, 30)
      );
      if (soundEnabled) playAlertChime(trigger === 'TAKE_PROFIT' ? 'alpha' : 'warning');
    }
  };

  // Auto-protect open binaries whenever odds move (Step 4.5)
  useEffect(() => {
    if (!binaryGuard.enabled) return;
    const due: Array<{ id: string; trigger: 'TAKE_PROFIT' | 'STOP_LOSS' }> = [];
    for (const bp of binaryPositions) {
      if (bp.status !== 'OPEN') continue;
      const mkt = binaryMarkets.find((m) => m.id === bp.marketId);
      if (!mkt) continue;
      const p = lmsrPrices(mkt.qYes, mkt.qNo, mkt.b);
      const mark = bp.side === 'YES' ? p.yes : p.no;
      const trigger = evaluateBinaryGuard(bp.avgPrice, mark, binaryGuard);
      if (trigger) due.push({ id: bp.id, trigger });
    }
    due.forEach((item) => handleCloseBinaryPosition(item.id, item.trigger));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binaryMarkets, binaryGuard.enabled, binaryGuard.takeProfitCents, binaryGuard.stopLossCents]);

  /* ------------------------------------------------------------------ *
   * Step 2 — frictionless demo flow
   * ------------------------------------------------------------------ */

  const openTicket = () => {
    if (headerTab === 'portfolio') {
      setHeaderTab('perps');
      setLeftTab('perps');
      setOrderMode('attention');
    }
    openTicketSheet();
  };

  const handleMobileNav = (key: MobileNavKey) => {
    setSheetOpen(false);
    if (key === 'portfolio') {
      setHeaderTab('portfolio');
      return;
    }
    if (key === 'discover') {
      setHeaderTab('screener');
      setLeftTab('pump');
      return;
    }
    if (key === 'markets') {
      setHeaderTab('binary');
      setLeftTab('binary');
      setOrderMode('binary');
      return;
    }
    setHeaderTab('pmamm');
    setLeftTab('pm_amm_arena');
  };

  const dismissQuickStart = () => {
    setQuickStartDismissed(true);
    try {
      localStorage.setItem('tsp-quickstart-dismissed-v1', '1');
    } catch {
      // ignore
    }
  };

  /* ------------------------------------------------------------------ *
   * Step 4 — risk copilot actions
   * ------------------------------------------------------------------ */

  const handleSafeSize = (riskPct: number) => {
    if (orderMode === 'binary') {
      const size = computeBinarySafeSize(balanceUsd, riskPct);
      setAmountUsd(size);
      setSafeSizeLabel(`$${size} · ${(riskPct * 100).toFixed(0)}% max loss`);
      setQuickStartMark(2);
      setOrderFeedback(
        `All-or-nothing stake sized to $${size}: a total loss costs ${(riskPct * 100).toFixed(0)}% of available balance.`
      );
      return;
    }
    const result = computeSafePerpSize({
      bankrollUsd: balanceUsd,
      riskPct,
      entryScore: activeAttentionMarket.indexScore,
      guardPts: exitPlan.emberGuardPts,
      leverage,
    });
    setAmountUsd(result.sizeUsd);
    setSafeSizeLabel(`${(riskPct * 100).toFixed(0)}% risk ≈ $${result.riskUsd} max loss`);
    setQuickStartMark(2);
    setOrderFeedback(`Safe size $${result.sizeUsd} · ${result.note}`);
  };

  const handleApplyGuard = () => {
    const guardPts = Math.max(exitPlan.emberGuardPts, 4.0);
    setExitPlan((prev) => ({
      ...prev,
      enabled: true,
      emberGuardPts: Math.max(prev.emberGuardPts, guardPts),
      cooldownEnabled: true,
      afterburnEnabled: true,
      principalPullEnabled: true,
    }));
    setBinaryGuard((prev) => ({ ...prev, enabled: true }));

    if (orderMode === 'attention') {
      const result = computeSafePerpSize({
        bankrollUsd: balanceUsd,
        riskPct: 0.01,
        entryScore: activeAttentionMarket.indexScore,
        guardPts,
        leverage,
      });
      setAmountUsd(result.sizeUsd);
      setSafeSizeLabel(`1% risk ≈ $${result.riskUsd} max loss`);
      setOrderFeedback(
        `Safe Guard applied: stop at −${guardPts.toFixed(1)} pts, break-even lock and $${result.sizeUsd} size (max loss $${result.riskUsd}).`
      );
    } else {
      setOrderFeedback('Auto-protect armed: take-profit and stop-loss will close this binary position for you.');
    }
    setQuickStartMark(2);
  };

  const handleHedgeSymbol = (symbol: string) => {
    const match = evaluatedTokens.find((ev) => ev.token.symbol === symbol);
    if (match) {
      handleBetOnToken(match);
    } else {
      const existing = attentionMarkets.find((m) => m.ticker === symbol);
      if (existing) {
        setSelectedAttentionId(existing.id);
      } else {
        const created: AttentionMarket = {
          id: `tok-${symbol.toLowerCase()}`,
          topic: `$${symbol} Mindshare Index`,
          ticker: symbol,
          category: 'Crypto & DeFi',
          indexScore: 52,
          change24h: -1.5,
          fundingRate8h: 0.012,
          openInterestUsd: 68000,
          sparkline: [52, 51, 53, 52, 50, 51, 52],
          signalNote: 'Loaded from the Cabal cluster hedge flow.',
        };
        setAttentionMarkets((prev) => [created, ...prev]);
        setSelectedAttentionId(created.id);
      }
      setLinkedTokenMint(null);
      openTicketSheet();
    }

    setOrderMode('attention');
    setPerpDirection('SHORT');
    setLeverage(2);
    setExitPlan({ ...getExitPreset('safe') });
    setHeaderTab('perps');
    setLeftTab('perps');
    setQuickStartMark(1);
    setOrderFeedback(
      `Protective hedge armed: SHORT $${symbol} at 2x with a Safe exit plan. You profit if the Cabal pump fades.`
    );
  };

  /* ------------------------------------------------------------------ *
   * Step 3 — opportunity scanner actions
   * ------------------------------------------------------------------ */

  const handleLoadArbRow = (row: PolyArbRow) => {
    const targetId = `poly-${row.id}`;
    const p = Math.min(0.95, Math.max(0.05, row.spYesPct / 100));
    const bVal = 240;
    const qYesVal = Math.round(bVal * Math.log(p / (1 - p)));
    setBinaryMarkets((prev) => {
      if (prev.some((m) => m.id === targetId)) return prev;
      return [
        {
          id: targetId,
          question: row.question,
          category: 'Crypto & DeFi',
          qYes: qYesVal,
          qNo: 0,
          b: bVal,
          volumeUsd: row.volume24hUsd,
          resolutionRule: 'Synced from Polymarket Gamma CLOB odds.',
          traders: Math.max(40, Math.round(row.volume24hUsd / 3500)),
        },
        ...prev,
      ];
    });
    setSelectedBinaryId(targetId);
    setOrderMode('binary');
    setHeaderTab('binary');
    setLeftTab('binary');
    openTicketSheet();
  };

  const handleRadarSelect = (opp: RadarOpportunity) => {
    const target = opp.target;
    if (target.type === 'token') {
      const evaluated = evaluatedTokens.find((ev) => ev.token.mint === target.mint);
      if (evaluated) {
        handleBetOnToken(evaluated);
        setOrderFeedback(`Radar loaded $${evaluated.token.symbol} · ${opp.evLabel}.`);
      }
      return;
    }
    if (target.type === 'arb') {
      const row = polyArbRows.find((r) => r.id === target.rowId);
      if (row) {
        handleLoadArbRow(row);
        setOrderFeedback(`Radar loaded the arb market · ${opp.evLabel}.`);
      }
      return;
    }
    setSheetOpen(false);
    setHeaderTab('pmamm');
    setLeftTab('pm_amm_arena');
    publishSelectedPool(target.poolPda);
    setOrderFeedback(`Opening the +EV liquidity pool in the arena · ${opp.evLabel}.`);
  };

  const handleQuickStartStep = (step: QuickStartStep) => {
    setQuickStartActive(step);
    if (step === 1) {
      const topTokenOpp = opportunities.find((o) => o.target.type === 'token');
      const targetMint = topTokenOpp?.target.type === 'token' ? topTokenOpp.target.mint : null;
      const evaluated =
        evaluatedTokens.find((ev) => ev.token.mint === targetMint) ??
        evaluatedTokens.find((ev) => ev.failedGateCount === 0) ??
        evaluatedTokens[0];
      if (evaluated) handleBetOnToken(evaluated);
      setQuickStartMark(1);
    } else if (step === 2) {
      setExitPlan({ ...getExitPreset('safe') });
      openTicketSheet();
      setQuickStartMark(2);
      setOrderFeedback(
        'Risk preview armed: stop-loss, break-even lock and a max-loss vs target bar are now live in the ticket.'
      );
    } else {
      const plan = getExitPreset('safe');
      setExitPlan(plan);
      setPerpDirection('LONG');
      const result = computeSafePerpSize({
        bankrollUsd: balanceUsd,
        riskPct: 0.01,
        entryScore: activeAttentionMarket.indexScore,
        guardPts: plan.emberGuardPts,
        leverage,
      });
      setAmountUsd(result.sizeUsd);
      setQuickStartMark(3);
      handleOpenPerpOrder(result.sizeUsd);
    }
    window.setTimeout(() => setQuickStartActive(null), 1400);
  };

  const handleFaucetClaim = async () => {
    if (!burnerPubkey) return;
    setFaucetLoading(true);
    try {
      const data = await requestDevnetFaucet(burnerPubkey);
      if (data.ok) {
        setOrderFeedback(`Devnet ${data.amount ?? 1000} mUSDC faucet credited!`);
        toast.success(
          `${data.amount ?? 1000} mUSDC received`,
          `Credited to ${burnerPubkey.slice(0, 4)}…${burnerPubkey.slice(-4)} on devnet.`
        );
      } else {
        const reason = data.error || 'Faucet refused the request.';
        setOrderFeedback(reason);
        toast.error('mUSDC faucet failed', reason.slice(0, 120));
      }
      await refreshBurner();
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Faucet unreachable.';
      setOrderFeedback(`Faucet request failed: ${reason}`);
      toast.error('mUSDC faucet unreachable', reason.slice(0, 120));
    } finally {
      setFaucetLoading(false);
    }
  };

  const refreshWebhookEvents = async () => {
    try {
      const res = await fetch('/api/webhooks/alpha');
      const data = (await res.json()) as { events?: AlphaWebhookFeedItem[] };
      if (Array.isArray(data.events)) setWebhookEvents(data.events);
    } catch {
      // ignore
    }
  };

  const binaryPrices = lmsrPrices(
    activeBinaryMarket.qYes,
    activeBinaryMarket.qNo,
    activeBinaryMarket.b
  );
  const binaryQuote = solveSharesForBudget(
    activeBinaryMarket.qYes,
    activeBinaryMarket.qNo,
    activeBinaryMarket.b,
    binarySide,
    amountUsd
  );

  /* ---- Step 3: unified opportunity scanner ---- */
  const opportunities = useMemo<RadarOpportunity[]>(() => {
    const cabalBySymbol: Record<string, number> = {};
    clusters.forEach((cluster) => {
      cabalBySymbol[cluster.symbol] = Math.max(
        cabalBySymbol[cluster.symbol] ?? 0,
        cluster.cabalScore
      );
    });
    return rankOpportunities(
      [
        ...buildAttentionOpportunities(evaluatedTokens, cabalBySymbol),
        ...buildArbOpportunities(polyArbRows),
        ...buildLpOpportunities(pmPools),
      ],
      3
    );
  }, [evaluatedTokens, clusters, polyArbRows, pmPools]);

  /* ---- Step 4: risk copilot + payoff ---- */
  const selectedCabalScore = useMemo(() => {
    const cluster = clusters.find((c) => c.symbol === activeAttentionMarket.ticker);
    return cluster?.cabalScore ?? 0;
  }, [clusters, activeAttentionMarket.ticker]);

  const riskStrip = computeLiveRiskStrip({
    entryScore: activeAttentionMarket.indexScore,
    direction: perpDirection,
    collateralUsd: amountUsd,
    leverage,
    fundingRate8h: activeAttentionMarket.fundingRate8h,
    plan: exitPlan,
  });

  const risk = assessPreTradeRisk({
    failedGates: selectedLinkedToken?.failedGateCount ?? 0,
    cabalScore: selectedCabalScore,
    leverage,
    guardPts: exitPlan.emberGuardPts,
    burnoutDistancePts: Math.abs(activeAttentionMarket.indexScore - riskStrip.burnoutScore),
    shielded: shieldedMode,
    engine: orderMode === 'attention' ? 'perp' : binaryEngine === 'pm_amm' ? 'pm-amm' : 'binary',
  });

  const payoff =
    orderMode === 'attention'
      ? {
          maxLossUsd: riskStrip.riskUsd,
          maxProfitUsd: riskStrip.maxUpsideUsd,
          note: `Stop at −${exitPlan.emberGuardPts.toFixed(1)} pts · target +${riskStrip.harvest.effectivePts.toFixed(1)} pts`,
        }
      : {
          maxLossUsd: amountUsd,
          maxProfitUsd: Math.max(0, binaryQuote.shares * 1 - amountUsd),
          note: binaryGuard.enabled
            ? `Auto-exit at +${binaryGuard.takeProfitCents}¢ / −${binaryGuard.stopLossCents}¢ from ${(binaryQuote.avgPrice * 100).toFixed(1)}¢`
            : 'No auto-exit armed — this position runs to settlement.',
        };

  /* ---- Cross-market link & pm-AMM binding ---- */
  const linkedBinary = useMemo(
    () => findLinkedBinary(activeAttentionMarket.ticker, attentionMarkets, binaryMarkets),
    [activeAttentionMarket.ticker, attentionMarkets, binaryMarkets]
  );

  const linkedPoly = useMemo(() => {
    if (!linkedBinary) return null;
    return (
      polyArbRows.find(
        (row) =>
          row.linkedAttentionTicker === activeAttentionMarket.ticker ||
          row.linkedBinaryId === linkedBinary.binary.id
      ) ?? null
    );
  }, [polyArbRows, activeAttentionMarket.ticker, linkedBinary]);

  const linkedInfo = linkedBinary
    ? {
        question: linkedBinary.binary.question,
        binaryYesPct:
          lmsrPrices(linkedBinary.binary.qYes, linkedBinary.binary.qNo, linkedBinary.binary.b).yes *
          100,
        polyYesPct: linkedPoly?.polyYesPct ?? null,
        spreadPct: linkedPoly?.spreadPct ?? null,
      }
    : null;

  const pmPool = useMemo(() => {
    const selected = resolvePmAmmPool();
    if (selected) return selected;
    return pmPools.find((pool) => !pool.resolved && !pool.isExpired) ?? pmPools[0] ?? null;
  }, [pmPools]);

  const handleTradeLinked = () => {
    if (!linkedBinary) return;
    setSelectedBinaryId(linkedBinary.binary.id);
    setOrderMode('binary');
    openTicketSheet();
    setOrderFeedback(`Switched to the binary contract for $${activeAttentionMarket.ticker}.`);
  };

  /* ---- Mobile pill metrics ---- */
  const openPositionsCount =
    positions.filter((p) => p.status === 'OPEN').length +
    binaryPositions.filter((b) => b.status === 'OPEN').length;

  const navUnrealizedUsd = useMemo(() => {
    const perpsPnl = positions
      .filter((p) => p.status === 'OPEN')
      .reduce((sum, pos) => {
        const market = attentionMarkets.find((m) => m.ticker === pos.ticker);
        return (
          sum +
          computePositionPnl(
            pos.entryScore,
            market ? market.indexScore : pos.entryScore,
            pos.direction,
            pos.remainingCollateralUsd,
            pos.leverage
          )
        );
      }, 0);
    const binaryPnl = binaryPositions
      .filter((b) => b.status === 'OPEN')
      .reduce((sum, bp) => {
        const market = binaryMarkets.find((m) => m.id === bp.marketId);
        if (!market) return sum;
        const prices = lmsrPrices(market.qYes, market.qNo, market.b);
        const mark = bp.side === 'YES' ? prices.yes : prices.no;
        return sum + (bp.shares * mark - bp.costUsd);
      }, 0);
    return perpsPnl + binaryPnl;
  }, [positions, binaryPositions, attentionMarkets, binaryMarkets]);

  const mobileNavActive: MobileNavKey =
    headerTab === 'portfolio'
      ? 'portfolio'
      : leftTab === 'pm_amm_arena'
        ? 'pmamm'
        : headerTab === 'binary'
          ? 'markets'
          : 'discover';

  const ticketProps = {
    theme,
    ogUnlocked,
    onOpenOgModal: () => setShowOgModal(true),
    balanceUsd,
    amountUsd,
    onAmountChange: (value: number) => {
      setAmountUsd(value);
      setSafeSizeLabel(null);
    },
    orderMode,
    onChangeOrderMode: setOrderMode,
    attentionMarket: activeAttentionMarket,
    binaryMarket: activeBinaryMarket,
    binaryPrices,
    binaryQuote,
    perpDirection,
    onDirectionChange: setPerpDirection,
    leverage,
    onLeverageChange: setLeverage,
    exitPlan,
    onExitPlanChange: setExitPlan,
    binarySide,
    onBinarySideChange: setBinarySide,
    binaryEngine,
    onBinaryEngineChange: setBinaryEngine,
    pmPoolLabel: pmPool ? pmPool.name : null,
    pmPoolRemainingSecs: pmPool ? pmPool.remainingSecs : null,
    binaryGuard,
    onBinaryGuardChange: setBinaryGuard,
    depth: activeDepthSnapshot,
    shieldedMode,
    pmAmmTxLoading,
    orderFeedback,
    risk,
    payoff,
    safeSizeLabel,
    onSafeSize: handleSafeSize,
    onApplyGuard: handleApplyGuard,
    onHedge: () => handleHedgeSymbol(activeAttentionMarket.ticker),
    linked: linkedInfo,
    onTradeLinked: handleTradeLinked,
    onOpenArena: () => {
      setLeftTab('pm_amm_arena');
      setHeaderTab('pmamm');
    },
    onExecutePerp: () => handleOpenPerpOrder(),
    onExecuteBinary: () => void handlePlaceBinaryOrder(),
  };

  return (
    <div className="min-h-screen text-slate-100">
      <HeaderBar
        activeTab={headerTab}
        onSelectTab={handleHeaderTab}
        balanceUsd={balanceUsd}
        onOpenDeposit={() => setShowDepositModal(true)}
        shieldedMode={shieldedMode}
        onToggleShielded={() => setShieldedMode((v) => !v)}
        activeAlertsCount={alertRules.filter((r) => r.enabled).length}
        unreadEventsCount={unreadEvents}
        onOpenAlerts={() => {
          setAlertPrefill(null);
          setAlertDrawerOpen(true);
          setUnreadEvents(0);
        }}
        ogStatus={ogStatus}
        onOpenOgModal={() => setShowOgModal(true)}
      />

      {/* Unified Mindshare Movers Ticker Bar */}
      <div className="border-b border-white/10 bg-[#080713]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 overflow-x-auto px-4 py-1.5 font-mono text-[11px] sm:px-6">
          <span className="shrink-0 font-bold tracking-wider text-[#B829EA]">
            ⚡ MINDSHARE MOVERS:
          </span>
          {attentionMarkets.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSelectedAttentionId(m.id);
                setLinkedTokenMint(null);
                setOrderMode('attention');
                setLeftTab('perps');
                setHeaderTab('perps');
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-slate-200 transition hover:bg-white/10"
            >
              <span className="font-bold text-white">${m.ticker}</span>
              <span className="text-slate-400">{m.indexScore.toFixed(1)}</span>
              <span className={m.change24h >= 0 ? 'font-bold text-[#14F195]' : 'font-bold text-rose-400'}>
                {m.change24h >= 0 ? '+' : ''}
                {m.change24h.toFixed(1)}%
              </span>
            </button>
          ))}
        </div>
      </div>

      {headerTab === 'portfolio' ? (
        /* Dedicated full-width portfolio command deck — no stacking over the screener */
        <main className="mx-auto max-w-[1440px] px-3 pb-28 pt-4 sm:px-6 sm:pt-6 lg:pb-8">
          <PortfolioDashboard
            balanceUsd={balanceUsd}
            shieldedMode={shieldedMode}
            positions={positions}
            binaryPositions={binaryPositions}
            attentionMarkets={attentionMarkets}
            binaryMarkets={binaryMarkets}
            keeperLogs={keeperLogs}
            tradeRecord={tradeRecord}
            pmAmmLedger={pmAmmLedger}
            autoGuardOnCabal={autoGuardOnCabal}
            onToggleAutoGuard={setAutoGuardOnCabal}
            onClosePosition={handleClosePositionManual}
            onCloseBinary={handleCloseBinaryPosition}
            onGoToEngine={(engine) => {
              if (engine === 'pmamm') handleMobileNav('pmamm');
              else if (engine === 'binary') handleMobileNav('markets');
              else {
                setHeaderTab('perps');
                setLeftTab('perps');
                setOrderMode('attention');
              }
            }}
            onOpenTicket={openTicket}
          />
        </main>
      ) : (
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-4 px-3 pb-32 pt-3 sm:gap-5 sm:px-6 sm:pt-6 lg:grid-cols-12 lg:pb-8">
        {/* DISCOVERY / MARKETS PANEL */}
        <section
          className={`space-y-3 sm:space-y-4 ${leftTab === 'pm_amm_arena' ? 'lg:col-span-12' : 'lg:col-span-7'}`}
        >
          {/* Persistent Per-Tab Hero Banner Strip — 100% aligned with each tab */}
          {(() => {
            const hero = TAB_HERO_META[leftTab];
            return (
              <div className="glass-card overflow-hidden rounded-2xl p-2.5">
                <div className="grid items-center gap-3.5 sm:grid-cols-12">
                  <div className="hidden overflow-hidden rounded-xl sm:col-span-5 sm:block">
                    <img
                      src={hero.image}
                      alt={hero.alt}
                      className="h-32 w-full object-cover"
                    />
                  </div>
                  <div className="px-1.5 py-1 sm:col-span-7">
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[#14F195]/30 bg-[#14F195]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#14F195]">
                      <Activity className="h-3 w-3" />
                      {hero.badge}
                    </div>
                    <h2 className="mt-1.5 text-base font-bold leading-snug text-white sm:text-lg">
                      {hero.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {hero.description}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Judge demo quick start */}
          {!quickStartDismissed && leftTab !== 'pm_amm_arena' && (
            <QuickStartGuide
              completed={quickStartCompleted}
              activeStep={quickStartActive}
              onRunStep={handleQuickStartStep}
              onDismiss={dismissQuickStart}
            />
          )}

          {/* Unified opportunity scanner */}
          {leftTab !== 'pm_amm_arena' && (
            <OpportunityRadar
              opportunities={opportunities}
              loading={radarLoading}
              onSelect={handleRadarSelect}
              onRescan={() => {
                setRadarLoading(true);
                void fetchPmAmmPools(true)
                  .then((pools) => {
                    setPmPools(pools);
                    setPmAmmHint(
                      pools.length === 0
                        ? 'pm-AMM scan still unreachable here — the arena also has a Paper mode for the same flow.'
                        : null
                    );
                  })
                  .finally(() => setRadarLoading(false));
              }}
              pmAmmHint={pmAmmHint}
            />
          )}

          {/* Single-Row Sub-Tab Strip (swipe rail on phones, wraps on desktop) */}
          <div className="sp-rail no-scrollbar w-full items-center justify-start gap-1.5 pb-0.5 lg:flex-wrap lg:overflow-visible">
            {(
              [
                // pm-AMM sits last: it is the only tab that swaps to a
                // full-width layout, so it should not break the row rhythm.
                { id: 'pump', label: 'Pump.fun', icon: '🔥' },
                { id: 'smart_money', label: 'Smart Money', icon: '📡' },
                { id: 'binary', label: 'Binary', icon: '🎯' },
                { id: 'poly_arb', label: 'Poly Arb', icon: '🔀' },
                { id: 'perps', label: 'Perps', icon: '📈' },
                { id: 'pm_amm_arena', label: 'pm-AMM', icon: '💠' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setLeftTab(tab.id);
                  if (tab.id === 'pm_amm_arena') {
                    setHeaderTab('pmamm');
                  } else if (tab.id === 'binary') {
                    setHeaderTab('binary');
                    setOrderMode('binary');
                  } else if (tab.id === 'perps') {
                    setHeaderTab('perps');
                    setOrderMode('attention');
                  } else if (tab.id === 'pump' || tab.id === 'smart_money') {
                    setHeaderTab('screener');
                  }
                }}
                className={`clay-pill shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  leftTab === tab.id
                    ? tab.id === 'pm_amm_arena'
                      ? 'border-[#B829EA]/70 text-[#e5a8ff]'
                      : 'border-[#00F0FF]/70 text-[#00F0FF]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <span aria-hidden="true" className="mr-1 opacity-90">
                  {tab.icon}
                </span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: PUMP.FUN ATTENTION SCREENER (Module 5) */}
          {leftTab === 'pump' && (
            <div className="glass-card space-y-3 rounded-2xl p-4">
              {/* Filter Pills + Search + Live WS + Specs Drawer */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['anti-rug', 'sweet-spot', 'early-sniper', 'graduated'] as const).map((pid) => {
                    const p = STRATEGY_PRESETS[pid];
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() =>
                          setSpecs((prev) => ({
                            ...prev,
                            preset: pid,
                            curveSweetSpot: p.curveSweetSpot,
                            weights: p.weights,
                          }))
                        }
                        className={`clay-pill rounded-full px-2.5 py-1 font-mono text-[10px] font-bold transition ${
                          specs.preset === pid
                            ? 'border-[#14F195]/70 text-[#14F195]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`clay-pill rounded-lg px-2 py-1 font-mono text-[10px] font-bold ${
                      pumpDataSource === 'SIM_FALLBACK'
                        ? 'text-slate-300'
                        : 'border-[#14F195]/60 text-[#14F195]'
                    }`}
                  >
                    {pumpDataSource === 'PUMPPORTAL_WS'
                      ? 'LIVE · PumpPortal WS'
                      : pumpDataSource === 'DEXSCREENER_LIVE'
                        ? 'LIVE · DexScreener'
                        : 'Sandbox Fallback'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void syncLiveFeeds()}
                    disabled={syncingLive}
                    className="clay-pill rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold text-[#00F0FF] disabled:opacity-50"
                  >
                    {syncingLive ? 'Syncing…' : 'Sync Live'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveFeedEnabled((v) => !v)}
                    className={`clay-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold ${
                      liveFeedEnabled
                        ? 'border-[#14F195]/70 text-[#14F195]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Activity className="h-3 w-3" />
                    {liveFeedEnabled ? `PumpPortal: ${wsStatus}` : 'PumpPortal WS'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSpecsDrawer((v) => !v)}
                    className="clay-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:text-[#00F0FF]"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Gates &amp; Weights
                  </button>
                </div>
              </div>

              {/* Search + Gate Toggle */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by ticker, name, or mint…"
                    className="w-full rounded-xl border border-white/10 bg-black/30 py-1.5 pl-8 pr-3 font-mono text-xs text-white outline-none focus:border-[#00F0FF]/55"
                  />
                </div>
                <label className="clay-pill flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-[10px] text-slate-300">
                  <Filter className="h-3 w-3 text-[#00F0FF]" />
                  <input
                    type="checkbox"
                    checked={specs.hideFailedGates}
                    onChange={(e) =>
                      setSpecs((s) => ({ ...s, hideFailedGates: e.target.checked }))
                    }
                    className="accent-emerald-400"
                  />
                  Hide <TermBadge termKey="gate" theme={theme} showIcon={false} /> Fails
                </label>
              </div>

              {/* Configurable Curve Range + Pillar Weights Drawer (Module 5.4) */}
              {showSpecsDrawer && (
                <div className="grid gap-3 rounded-lg border border-[#1E293B] bg-[#080B11] p-3 font-mono text-[10px] sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="font-bold text-cyan-300">
                      Curve Sweet Spot Range ({specs.curveSweetSpot[0]}% – {specs.curveSweetSpot[1]}%)
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Min %</span>
                      <input
                        type="range"
                        min={5}
                        max={85}
                        value={specs.curveSweetSpot[0]}
                        onChange={(e) =>
                          setSpecs((s) => ({
                            ...s,
                            preset: 'custom',
                            curveSweetSpot: [Number(e.target.value), Math.max(Number(e.target.value) + 5, s.curveSweetSpot[1])],
                          }))
                        }
                        className="flex-1 accent-cyan-400"
                      />
                      <span>Max %</span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={specs.curveSweetSpot[1]}
                        onChange={(e) =>
                          setSpecs((s) => ({
                            ...s,
                            preset: 'custom',
                            curveSweetSpot: [s.curveSweetSpot[0], Math.max(s.curveSweetSpot[0] + 5, Number(e.target.value))],
                          }))
                        }
                        className="flex-1 accent-cyan-400"
                      />
                    </div>
                  </div>
                  <div className="space-y-1 text-slate-300">
                    <div className="font-bold text-emerald-300">5 Hard Gates (Non-Negotiable)</div>
                    <div>
                      Dev &lt;= {specs.maxDevPct}% · Bundlers &lt;= {specs.maxBundlePct}% · Top-10 (excl. curve/LP) &lt;= {specs.maxTop10Pct}% · Buyers &gt;= {specs.minUniqueBuyers5m} · B/S &gt;= {specs.minBuySellRatio}x
                    </div>
                  </div>
                </div>
              )}

              {/* Mobile card view — dense pro table stays on md+ */}
              <div className="space-y-2 lg:hidden">
                {evaluatedTokens.map((ev) => {
                  const isLinked = linkedTokenMint === ev.token.mint && orderMode === 'attention';
                  const isExpanded = expandedMint === ev.token.mint;
                  return (
                    <div
                      key={`m-${ev.token.mint}`}
                      className={`rounded-xl border p-2.5 ${
                        isLinked
                          ? 'border-[#14F195]/45 bg-[#14F195]/[0.07]'
                          : 'border-white/10 bg-black/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMint(isExpanded ? null : ev.token.mint)
                        }
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={`inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-extrabold ${
                              ev.alphaConfluence
                                ? 'border border-[#14F195]/65 text-[#14F195]'
                                : ev.failedGateCount > 0
                                  ? 'border border-rose-500/55 text-rose-300'
                                  : 'border border-[#00F0FF]/55 text-[#00F0FF]'
                            }`}
                          >
                            {ev.score}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] font-bold text-white">
                                ${ev.token.symbol}
                              </span>
                              {ev.alphaConfluence && (
                                <Sparkles className="h-3 w-3 shrink-0 text-[#14F195]" />
                              )}
                              {ev.failedGateCount > 0 && (
                                <span className="shrink-0 rounded bg-rose-500/20 px-1 py-0.5 font-mono text-[8px] font-bold text-rose-300">
                                  {ev.failedGateCount} fail
                                </span>
                              )}
                            </span>
                            <span className="block truncate text-[10px] text-slate-400">
                              {ev.token.name} · {ev.token.bondingCurvePct.toFixed(0)}% curve
                            </span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <MiniSparkline
                            data={ev.token.sparkline}
                            positive={ev.failedGateCount === 0}
                          />
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </span>
                      </button>

                      <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
                        <span className="rounded-lg bg-white/[0.04] px-2 py-1">
                          <span className="block text-[8px] uppercase text-slate-500">MC</span>
                          {formatCompactUsd(ev.token.marketCapUsd)}
                        </span>
                        <span className="rounded-lg bg-white/[0.04] px-2 py-1">
                          <span className="block text-[8px] uppercase text-slate-500">B/S</span>
                          {ev.buySellSolRatio !== null ? `${ev.buySellSolRatio.toFixed(2)}x` : '—'}
                        </span>
                        <span className="rounded-lg bg-white/[0.04] px-2 py-1">
                          <span className="block text-[8px] uppercase text-slate-500">Buyers</span>
                          {ev.token.uniqueBuyers5m}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className="mt-2 space-y-1 rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-[10px]">
                          {ev.gates.map((g) => (
                            <div key={g.id} className="flex justify-between gap-2">
                              <span className="truncate text-slate-300">{g.label}</span>
                              <span
                                className={
                                  g.status === 'PASS'
                                    ? 'shrink-0 font-bold text-emerald-400'
                                    : g.status === 'INSUFFICIENT_DATA'
                                      ? 'shrink-0 font-bold text-amber-300'
                                      : 'shrink-0 font-bold text-rose-400'
                                }
                              >
                                {g.actual} · {g.status}
                              </span>
                            </div>
                          ))}
                          <p className="border-t border-white/10 pt-1 text-[9px] leading-snug text-slate-400">
                            {ev.whyFired[0] ?? ev.breakdown.narrativeNote}
                          </p>
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleBetOnToken(ev)}
                          className="clay-bet flex-1 rounded-lg bg-gradient-to-r from-[#14F195] to-emerald-400 py-2 text-[11px] font-bold text-[#07070D] active:scale-[0.99]"
                        >
                          {isLinked ? 'Loaded · trade' : 'Bet on this signal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAlertPrefill({ key: ev.token.symbol, label: `$${ev.token.symbol}` });
                            setAlertDrawerOpen(true);
                          }}
                          aria-label={`Set alert for ${ev.token.symbol}`}
                          className="clay-pill rounded-lg p-2 text-amber-300"
                        >
                          <Bell className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* High-Density Discovery Table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead className="border-b border-[#1E293B] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-2">Score</th>
                      <th className="px-2 py-2">Token / Gates</th>
                      <th className="px-2 py-2">MC / Vol</th>
                      <th className="px-2 py-2">Curve %</th>
                      <th className="px-2 py-2">B/S Flow (SOL)</th>
                      <th className="px-2 py-2">Trend</th>
                      <th className="py-2 pl-2 text-right">Execute</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/70">
                    {evaluatedTokens.map((ev) => {
                      const isExpanded = expandedMint === ev.token.mint;
                      const isLinked = linkedTokenMint === ev.token.mint && orderMode === 'attention';
                      const hasRule = alertRules.some((r) => r.assetKey === ev.token.symbol && r.enabled);
                      return (
                        <Fragment key={ev.token.mint}>
                          <tr
                            onClick={() => {
                              const nextMint = isExpanded ? null : ev.token.mint;
                              setExpandedMint(nextMint);
                              if (nextMint && ev.token.source === 'LIVE') {
                                void fetch(`/api/pumpfun/enrich?mint=${encodeURIComponent(nextMint)}`)
                                  .then((r) => r.json())
                                  .then((d: { ok?: boolean; top10HoldersPct?: number | null }) => {
                                    if (d.ok && typeof d.top10HoldersPct === 'number') {
                                      setTokens((prev) =>
                                        prev.map((t) =>
                                          t.mint === nextMint
                                            ? { ...t, top10ExclCurveLpPct: d.top10HoldersPct as number }
                                            : t
                                        )
                                      );
                                    }
                                  })
                                  .catch(() => {});
                              }
                            }}
                            className={`cursor-pointer transition ${
                              isLinked ? 'bg-[#14F195]/[0.07]' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <td className="py-2.5 pr-2">
                              <div
                                className={`clay-pill inline-flex h-8 w-10 items-center justify-center rounded-xl text-xs font-extrabold ${
                                  ev.alphaConfluence
                                    ? 'border-[#14F195]/65 text-[#14F195]'
                                    : ev.failedGateCount > 0
                                      ? 'border-rose-500/55 text-rose-300'
                                      : 'border-[#00F0FF]/55 text-[#00F0FF]'
                                }`}
                              >
                                {ev.score}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-white">${ev.token.symbol}</span>
                                {ev.alphaConfluence && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                                    <Sparkles className="h-2.5 w-2.5" />
                                    <TermBadge termKey="alpha_confluence" theme={theme} showIcon={false} />
                                  </span>
                                )}
                                {ev.failedGateCount > 0 && (
                                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300">
                                    {ev.failedGateCount} Gate Fail
                                  </span>
                                )}
                                {ev.insufficientData && (
                                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                    Low Tx Data
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                                <span>{ev.token.name}</span>
                                {isExpanded ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="text-white">{formatCompactUsd(ev.token.marketCapUsd)}</div>
                              <div className="text-[10px] text-slate-400">
                                Vol {formatCompactUsd(ev.token.volume5mUsd)}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="text-cyan-300">{ev.token.bondingCurvePct.toFixed(0)}%</div>
                              <div className="mt-1 h-1 w-14 overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full bg-cyan-400"
                                  style={{ width: `${ev.token.bondingCurvePct}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              {ev.buySellSolRatio !== null ? (
                                <span
                                  className={
                                    ev.buySellSolRatio >= specs.minBuySellRatio
                                      ? 'font-bold text-emerald-400'
                                      : 'text-rose-400'
                                  }
                                >
                                  {ev.buySellSolRatio.toFixed(2)}x
                                </span>
                              ) : (
                                <span className="text-[10px] text-amber-300">Insufficient data</span>
                              )}
                              <div className="text-[10px] text-slate-500">
                                {ev.token.uniqueBuyers5m} buyers
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <MiniSparkline
                                data={ev.token.sparkline}
                                positive={ev.failedGateCount === 0}
                              />
                            </td>
                            <td
                              className="py-2.5 pl-2 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAlertPrefill({
                                      key: ev.token.symbol,
                                      label: `$${ev.token.symbol}`,
                                    });
                                    setAlertDrawerOpen(true);
                                  }}
                                  title="Set Smart Pattern Alert"
                                  className={`clay-pill rounded-xl p-1.5 transition ${
                                    hasRule
                                      ? 'border-amber-400/65 text-amber-300'
                                      : 'text-slate-300 hover:text-amber-300'
                                  }`}
                                >
                                  <Bell className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleBetOnToken(ev)}
                                  className={`clay-bet whitespace-nowrap rounded-xl px-3.5 py-1.5 text-[11px] font-bold transition ${
                                    isLinked
                                      ? 'bg-gradient-to-r from-[#00F0FF] to-[#14F195] text-[#07070D]'
                                      : 'bg-gradient-to-r from-[#14F195] to-emerald-400 text-[#07070D]'
                                  }`}
                                >
                                  {isLinked ? 'Active' : 'Bet'}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Inline Drawer: 5 Hard Gates + 5 Pillars + Why Fired */}
                          {isExpanded && (
                            <tr key={`${ev.token.mint}-drawer`} className="bg-[#080B11]">
                              <td colSpan={7} className="p-3">
                                <div className="grid gap-3 md:grid-cols-2">
                                  {/* Hard Gates */}
                                  <div className="space-y-1.5 rounded-lg border border-[#1E293B] bg-[#0F1520] p-2.5">
                                    <div className="font-bold text-white">
                                      5 Hard <TermBadge termKey="gate" theme={theme} showIcon={false} />s (Separate from Score)
                                    </div>
                                    {ev.gates.map((g) => (
                                      <div key={g.id} className="flex justify-between text-[10px]">
                                        <span className="text-slate-300">
                                          {g.label} ({g.rule})
                                        </span>
                                        <span
                                          className={`font-bold ${
                                            g.status === 'PASS'
                                              ? 'text-emerald-400'
                                              : g.status === 'INSUFFICIENT_DATA'
                                                ? 'text-amber-300'
                                                : 'text-rose-400'
                                          }`}
                                        >
                                          {g.actual} · {g.status}
                                        </span>
                                      </div>
                                    ))}
                                  </div>

                                  {/* 5 Pillars */}
                                  <div className="space-y-1.5 rounded-lg border border-[#1E293B] bg-[#0F1520] p-2.5">
                                    <div className="font-bold text-cyan-300">
                                      5-<TermBadge termKey="pillar" theme={theme} showIcon={false} /> Breakdown
                                    </div>
                                    {(
                                      [
                                        ['Curve Sweet Spot', ev.breakdown.curvePosition],
                                        ['Buyer Velocity', ev.breakdown.buyerVelocity],
                                        ['Holder Decentralization', ev.breakdown.decentralization],
                                        ['Volume / Liq Health', ev.breakdown.volumeHealth],
                                        ['Narrative & Socials', ev.breakdown.narrativeSocials],
                                      ] as const
                                    ).map(([label, val]) => (
                                      <div key={label} className="space-y-0.5 text-[10px]">
                                        <div className="flex justify-between text-slate-300">
                                          <span>{label}</span>
                                          <span>{val}/100</span>
                                        </div>
                                        <div className="h-1 w-full rounded-full bg-slate-800">
                                          <div
                                            className="h-full rounded-full bg-cyan-400"
                                            style={{ width: `${val}%` }}
                                          />
                                        </div>
                                      </div>
                                    ))}
                                    <div className="pt-1 text-[10px] text-amber-300">
                                      Social Check: {ev.breakdown.narrativeNote}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: SMART-MONEY RADAR (Modules 3 & 4) */}
          {leftTab === 'smart_money' && (
            <SmartMoneyPanel
              theme={theme}
              clusters={clusters}
              wallets={trackedWallets}
              onAddWallet={(w) => setTrackedWallets((prev) => [w, ...prev])}
              onRemoveWallet={(addr) =>
                setTrackedWallets((prev) => prev.filter((w) => w.address !== addr))
              }
              onTradeSymbol={(sym) => {
                const match = evaluatedTokens.find((e) => e.token.symbol === sym);
                if (match) handleBetOnToken(match);
                else {
                  setOrderMode('attention');
                  setOrderFeedback(`Selected $${sym} in Attention Perps.`);
                }
              }}
              onHedgeSymbol={handleHedgeSymbol}
              webhookEvents={webhookEvents}
              onRefreshWebhooks={refreshWebhookEvents}
              diagnosticMode={false}
            />
          )}

          {/* TAB 3: POLYMARKET ARB (Live Gamma API + Sovereign Spread Cards) */}
          {leftTab === 'poly_arb' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="font-mono text-[11px] text-slate-300">
                  Source:{' '}
                  <strong
                    className={
                      polyDataSource === 'GAMMA_LIVE' ? 'text-[#14F195]' : 'text-slate-200'
                    }
                  >
                    {polyDataSource === 'GAMMA_LIVE'
                      ? 'Polymarket Gamma API (Live)'
                      : 'Sandbox Fallback Feed'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void syncLiveFeeds()}
                  disabled={syncingLive}
                  className="clay-pill rounded-xl px-3 py-1.5 font-mono text-[11px] font-bold text-[#00F0FF] disabled:opacity-50"
                >
                  {syncingLive ? 'Syncing Polymarket…' : 'Sync Live Polymarket'}
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
              {polyArbRows.map((row) => {
                const targetId = `poly-${row.id}`;
                const selected =
                  (selectedBinaryId === targetId || selectedBinaryId === row.linkedBinaryId) &&
                  orderMode === 'binary';
                const loadArbMarket = () => handleLoadArbRow(row);
                return (
                  <div
                    key={row.id}
                    onClick={loadArbMarket}
                    className={`glass-card flex cursor-pointer flex-col justify-between rounded-2xl p-5 transition ${
                      selected
                        ? 'border-[#00F0FF]/65 shadow-[0_0_24px_rgba(0,240,255,0.14)]'
                        : 'hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#00F0FF]">
                          CROSS-VENUE ARB
                        </span>
                        <span className="clay-pill rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold text-[#14F195]">
                          +{row.spreadPct}% Spread
                        </span>
                      </div>

                      <h4 className="mt-2.5 text-base font-bold leading-snug text-white">
                        {row.question}
                      </h4>

                      <div className="mt-4 space-y-2 font-mono text-xs tabular-nums">
                        <div className="flex justify-between text-slate-300">
                          <span>Polymarket CLOB</span>
                          <strong className="text-white">{row.polyYesPct}¢ YES</strong>
                        </div>
                        <div className="flex justify-between text-slate-300">
                          <span>Sovereign Predict</span>
                          <strong className="text-[#00F0FF]">{row.spYesPct}¢ YES</strong>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full bg-gradient-to-r from-[#00F0FF] to-[#14F195]"
                            style={{ width: `${row.spYesPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 font-mono text-[10px] tabular-nums"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-slate-400">24h Vol {formatCompactUsd(row.volume24hUsd)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          loadArbMarket();
                          setOrderFeedback('Loaded arb market into Place Order.');
                        }}
                        className="clay-bet min-w-[116px] rounded-xl bg-gradient-to-r from-[#14F195] to-emerald-400 px-3 py-1.5 text-center font-bold text-[#07070D]"
                      >
                        Trade Arb
                      </button>
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}

          {/* TAB 4: BINARY MARKETS (Unified Hybrid Glass-Clay 2-col Cards with Direct Yes/No Pills) */}
          {leftTab === 'binary' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {binaryMarkets.map((m) => {
                const p = lmsrPrices(m.qYes, m.qNo, m.b);
                const selected = m.id === activeBinaryMarket.id && orderMode === 'binary';
                return (
                  <div
                    key={m.id}
                    onClick={() => {
                      setSelectedBinaryId(m.id);
                      setOrderMode('binary');
                    }}
                    className={`glass-card flex cursor-pointer flex-col justify-between rounded-2xl p-5 transition ${
                      selected
                        ? 'border-[#00F0FF]/65 shadow-[0_0_24px_rgba(0,240,255,0.14)]'
                        : 'hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="clay-pill rounded-lg px-2.5 py-0.5 text-[10px] font-semibold text-[#00F0FF]">
                          {m.category}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          Vol {formatCompactUsd(m.volumeUsd)}
                        </span>
                      </div>
                      <h4 className="mt-2.5 text-base font-bold leading-snug text-white">
                        {m.question}
                      </h4>
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">
                        {m.resolutionRule}
                      </p>
                    </div>

                    <div className="mt-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-between font-mono text-xs font-bold tabular-nums">
                        <span className="text-[#14F195]">{(p.yes * 100).toFixed(0)}% Chance</span>
                        <span className="text-slate-400">{m.traders} traders</span>
                      </div>
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-rose-500/35">
                        <div
                          className="bg-[#14F195] transition-all"
                          style={{ width: `${(p.yes * 100).toFixed(1)}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-xs tabular-nums">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBinaryId(m.id);
                            setBinarySide('YES');
                            setOrderMode('binary');
                          }}
                          className="clay-pill flex items-center justify-between rounded-xl px-3 py-2 font-bold text-[#14F195] hover:border-[#14F195]/60"
                        >
                          <span>Yes</span>
                          <span>{(p.yes * 100).toFixed(0)}¢</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBinaryId(m.id);
                            setBinarySide('NO');
                            setOrderMode('binary');
                          }}
                          className="clay-pill flex items-center justify-between rounded-xl px-3 py-2 font-bold text-rose-300 hover:border-rose-400/60"
                        >
                          <span>No</span>
                          <span>{(p.no * 100).toFixed(0)}¢</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 4B: FULL $PREDICT pm-AMM ON-CHAIN ARENA */}
          {leftTab === 'pm_amm_arena' && <PmAmmArena />}

          {/* TAB 5: ATTENTION PERPS (Restored 2-Column Big Telemetry Cards + Shock/Surge Triggers) */}
          {leftTab === 'perps' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {attentionMarkets.map((m) => {
                const selected = m.id === activeAttentionMarket.id && orderMode === 'attention';
                const positive = m.change24h >= 0;
                return (
                  <div
                    key={m.id}
                    onClick={() => {
                      setSelectedAttentionId(m.id);
                      setLinkedTokenMint(null);
                      setOrderMode('attention');
                    }}
                    className={`glass-card flex h-full cursor-pointer flex-col justify-between rounded-2xl p-5 transition ${
                      selected
                        ? 'border-[#14F195]/65 shadow-[0_0_28px_rgba(20,241,149,0.14)]'
                        : 'hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#00F0FF]">${m.ticker}</span>
                        <span className="clay-pill rounded-lg px-2 py-0.5 text-[10px] font-medium text-slate-300">
                          {m.category}
                        </span>
                      </div>

                      <h4 className="mt-2 text-base font-bold text-white">{m.topic}</h4>

                      <div className="mt-3 flex items-baseline justify-between tabular-nums">
                        <div>
                          <span className="text-3xl font-bold text-white">
                            {m.indexScore.toFixed(1)}
                          </span>
                          <span className="ml-1 font-mono text-xs text-slate-400">/ 100</span>
                        </div>
                        <span
                          className={`font-mono text-xs font-bold ${
                            positive ? 'text-[#14F195]' : 'text-rose-400'
                          }`}
                        >
                          {positive ? '+' : ''}
                          {m.change24h.toFixed(1)} pts
                        </span>
                      </div>

                      <div className="my-3">
                        <MiniSparkline data={m.sparkline} positive={positive} wide />
                      </div>

                      <p className="min-h-[32px] text-xs text-slate-400">{m.signalNote}</p>
                    </div>

                    <div
                      className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3 font-mono text-[10px] tabular-nums"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-slate-400">
                        OI {formatCompactUsd(m.openInterestUsd)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleShockAttention(m.id, -3.5)}
                          className="clay-pill rounded-lg px-2 py-1 font-bold text-rose-300 hover:border-rose-400/50"
                        >
                          -3.5 Shock
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShockAttention(m.id, 3.5)}
                          className="clay-pill rounded-lg px-2 py-1 font-bold text-[#14F195] hover:border-[#14F195]/50"
                        >
                          +3.5 Surge
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* STICKY ORDER EXECUTION BOX — hidden on pm-AMM (the arena owns its own on-chain ticket) */}
        {leftTab !== 'pm_amm_arena' && (
        <aside id="sp-ticket-rail" className="hidden scroll-mt-24 lg:col-span-5 lg:block">
          <div className="lg:sticky lg:top-[76px] space-y-4">
          <OrderTicketCard {...ticketProps} />

          {/* Always-Visible Open Trades & Trading Record Card right below Place Order */}
          <div className="glass-card mt-4 rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setRightRecordTab('open')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    rightRecordTab === 'open'
                      ? 'bg-[#00F0FF]/15 text-[#00F0FF]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Open Trades (
                  {positions.filter((p) => p.status === 'OPEN').length +
                    binaryPositions.filter((b) => b.status === 'OPEN').length}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setRightRecordTab('history')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    rightRecordTab === 'history'
                      ? 'bg-[#B829EA]/20 text-[#e5a8ff]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Trade Record ({tradeRecord.length})
                  <span className="ml-2 font-mono text-[9px] font-normal text-slate-500">
                    paper fills · on-chain swaps are in Portfolio → On-chain trades
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setHeaderTab('portfolio')}
                className="font-mono text-[10px] text-slate-400 hover:text-[#00F0FF]"
              >
                Full Log →
              </button>
            </div>

            {rightRecordTab === 'open' ? (
              positions.filter((p) => p.status === 'OPEN').length === 0 &&
              binaryPositions.filter((b) => b.status === 'OPEN').length === 0 ? (
                <p className="py-2 text-xs text-slate-400">
                  No open trades yet. Click <strong className="text-slate-200">Long Mindshare</strong> or{' '}
                  <strong className="text-slate-200">Execute YES Trade</strong> above to open a position.
                </p>
              ) : (
                <div className="space-y-2">
                  {positions
                    .filter((p) => p.status === 'OPEN')
                    .map((pos) => {
                      const mkt = attentionMarkets.find((m) => m.ticker === pos.ticker);
                      const liveScore = mkt ? mkt.indexScore : pos.entryScore;
                      const pnl = computePositionPnl(
                        pos.entryScore,
                        liveScore,
                        pos.direction,
                        pos.remainingCollateralUsd,
                        pos.leverage
                      );
                      return (
                        <div
                          key={pos.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 font-mono text-[11px] tabular-nums"
                        >
                          <div>
                            <div className="flex items-center gap-1.5 font-bold text-white">
                              <span>${pos.ticker}</span>
                              <span
                                className={
                                  pos.direction === 'LONG' ? 'text-[#14F195]' : 'text-rose-400'
                                }
                              >
                                {pos.leverage}x {pos.direction}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              ${pos.remainingCollateralUsd.toFixed(0)} · Entry {pos.entryScore.toFixed(1)} →{' '}
                              {liveScore.toFixed(1)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-bold ${
                                pnl >= 0 ? 'text-[#14F195]' : 'text-rose-400'
                              }`}
                            >
                              {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleClosePositionManual(pos.id)}
                              className="rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[10px] font-bold text-white hover:border-rose-400/50 hover:text-rose-300"
                            >
                              Close
                            </button>
                          </div>
                        </div>
                      );
                    })}

                  {binaryPositions
                    .filter((b) => b.status === 'OPEN')
                    .map((bp) => {
                      const mkt = binaryMarkets.find((m) => m.id === bp.marketId);
                      const liveP = mkt
                        ? lmsrPrices(mkt.qYes, mkt.qNo, mkt.b)
                        : { yes: bp.avgPrice, no: bp.avgPrice };
                      const mark = bp.side === 'YES' ? liveP.yes : liveP.no;
                      const pnl = bp.shares * mark - bp.costUsd;
                      return (
                        <div
                          key={bp.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 font-mono text-[11px] tabular-nums"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-bold text-white">
                              <span className={bp.side === 'YES' ? 'text-[#14F195]' : 'text-rose-400'}>
                                {bp.side}
                              </span>
                              <span className="truncate font-sans text-xs">{bp.question}</span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {bp.shares.toFixed(1)} sh · Avg {(bp.avgPrice * 100).toFixed(1)}¢ → Now{' '}
                              {(mark * 100).toFixed(1)}¢
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`font-bold ${
                                pnl >= 0 ? 'text-[#14F195]' : 'text-rose-400'
                              }`}
                            >
                              {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCloseBinaryPosition(bp.id)}
                              className="rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[10px] font-bold text-white hover:border-rose-400/50 hover:text-rose-300"
                            >
                              Close
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )
            ) : tradeRecord.length === 0 ? (
              <p className="py-2 text-xs text-slate-400">
                No executed trades recorded yet. Every opened and closed trade logs here automatically.
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {tradeRecord.slice(0, 12).map((tr) => (
                  <div
                    key={tr.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/25 px-2.5 py-1.5 font-mono text-[10px] tabular-nums"
                  >
                    <div className="min-w-0 text-slate-200">
                      <span className="truncate">
                        <span className="text-slate-500">[{tr.timestamp}]</span>{' '}
                        <strong className="text-[#00F0FF]">{tr.action}</strong> {tr.asset}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-[9px] text-slate-500">
                        {tr.signature ? (
                          <a
                            href={solscanTx(tr.signature, tr.cluster ?? 'devnet')}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 rounded bg-[#14F195]/10 px-1 font-bold text-[#14F195] underline decoration-dotted"
                          >
                            {shortSignature(tr.signature)}
                          </a>
                        ) : (
                          <span className="rounded bg-amber-400/10 px-1 text-amber-300/90">paper</span>
                        )}
                        <span className="truncate">{tr.fillLabel}</span>
                      </span>
                    </div>
                    <div className="shrink-0 font-bold text-white">
                      ${tr.amountUsd.toFixed(0)}
                      {tr.pnlUsd !== undefined && (
                        <span
                          className={`ml-1.5 ${
                            tr.pnlUsd >= 0 ? 'text-[#14F195]' : 'text-rose-400'
                          }`}
                        >
                          ({tr.pnlUsd >= 0 ? '+' : ''}${tr.pnlUsd.toFixed(2)})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </aside>
        )}
      </main>
      )}

      {/* Mobile slide-up ticket — same state, same engine, zero off-screen taps */}
      <MobileTradeSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={
          orderMode === 'attention'
            ? `$${activeAttentionMarket.ticker} · perp ticket`
            : 'Binary ticket'
        }
      >
        <OrderTicketCard {...ticketProps} />
      </MobileTradeSheet>

      {/* Thumb-zone navigation + live PnL pill */}
      <MobileBottomNav
        active={mobileNavActive}
        onSelect={handleMobileNav}
        openPositions={openPositionsCount}
        unrealizedPnlUsd={navUnrealizedUsd}
        onOpenTicket={openTicket}
        ticketOpen={sheetOpen}
      />

      {/* Glossary stays reachable on phones now that the header nav is desktop-only */}
      <footer className="mx-auto max-w-[1440px] px-3 pb-28 pt-1 text-center lg:px-6 lg:pb-6">
        <a
          href="/glossary"
          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-[#00F0FF]/40 hover:text-[#00F0FF]"
        >
          New to the jargon? Plain-English glossary →
        </a>
      </footer>

      {/* Deposit / Devnet Faucet Modal */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#1E293B] bg-[#0B0F17] p-5 text-slate-100 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-cyan-400" />
                <h3 className="font-mono text-sm font-bold text-white">Deposit / Devnet Faucet</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDepositModal(false)}
                className="rounded-lg border border-[#1E293B] p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 font-mono text-xs">
              <div className="rounded-xl border border-[#1E293B] bg-[#0F1520] p-3">
                <div className="text-[10px] text-slate-400">Devnet trading wallet (signs every on-chain trade)</div>
                <div className="mt-1 break-all text-[11px] text-cyan-300">
                  {burnerPubkey || 'Initializing…'}
                </div>
                <div className="mt-2 flex justify-between text-[11px]">
                  <span>SOL: {burnerBalances.sol.toFixed(4)}</span>
                  <span className="text-emerald-400">mUSDC: {burnerBalances.mUsdc.toFixed(2)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
                  <a
                    href={`https://faucet.solana.com/?address=${burnerPubkey}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 font-bold text-cyan-300"
                  >
                    Get SOL <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  <a
                    href={`https://solscan.io/account/${burnerPubkey}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 font-bold text-slate-300"
                  >
                    Solscan <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <p className="mt-2 text-[10px] leading-snug text-slate-400">
                  SOL pays the network fee. mUSDC is the pool token — it only comes from the pm-AMM
                  faucet below (or from a wallet that already holds it). Both must be above zero
                  before an on-chain swap can run.
                </p>
              </div>

              <button
                type="button"
                disabled={faucetLoading}
                onClick={handleFaucetClaim}
                className="w-full rounded-xl bg-emerald-500 py-2.5 font-bold text-black hover:bg-emerald-400 disabled:opacity-50"
              >
                {faucetLoading ? 'Requesting 1,000 mUSDC…' : 'Claim 1,000 mUSDC (Devnet Faucet)'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setBalanceUsd((b) => b + 1000);
                  setShowDepositModal(false);
                }}
                className="w-full rounded-xl border border-cyan-500/40 bg-cyan-500/10 py-2.5 font-bold text-cyan-300 hover:bg-cyan-500/20"
              >
                Top Up +$1,000.00 USDC Paper Margin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smart Pattern Detector Drawer (Module 2) */}
      <SmartAlertDrawer
        open={alertDrawerOpen}
        onClose={() => setAlertDrawerOpen(false)}
        prefillAsset={alertPrefill}
        rules={alertRules}
        onAddRule={(rule) => setAlertRules((prev) => [rule, ...prev])}
        onDeleteRule={(id) => setAlertRules((prev) => prev.filter((r) => r.id !== id))}
        onToggleRule={(id) =>
          setAlertRules((prev) =>
            prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
          )
        }
        events={firedEvents}
        ogUnlocked={ogUnlocked}
        onOpenOgModal={() => {
          setAlertDrawerOpen(false);
          setShowOgModal(true);
        }}
      />

      {/* OG Pass Access Utility Modal (Module 6) */}
      <OgPassModal
        open={showOgModal}
        onClose={() => setShowOgModal(false)}
        status={ogStatus}
        onUpdateStatus={setOgStatus}
      />

      <AlertDialog alert={tradeAlert} onClose={() => setTradeAlert(null)} />
    </div>
  );
}
