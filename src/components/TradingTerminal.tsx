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
  Filter,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { getTermLabel } from '@/config/terms';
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
  fetchBurnerBalances,
  getOrCreateBurnerKeypair,
  requestDevnetFaucet,
} from '@/lib/pmAmmBurner';
import { HeaderBar, HeaderTab } from './HeaderBar';
import { TermBadge } from './TermBadge';
import { ExitPlanPanel } from './ExitPlanPanel';
import { OrderBookDepthBar } from './OrderBookDepthBar';
import { SmartAlertDrawer } from './SmartAlertDrawer';
import { OgPassModal } from './OgPassModal';
import { AlphaWebhookFeedItem, SmartMoneyPanel } from './SmartMoneyPanel';
import { PmAmmArena } from './PmAmmArena';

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

interface BinaryPosition {
  id: string;
  marketId: string;
  question: string;
  side: 'YES' | 'NO';
  shares: number;
  avgPrice: number;
  costUsd: number;
  openedAt: string;
  status: 'OPEN' | 'CLOSED';
  realizedPnlUsd?: number;
}

interface TradeRecordEntry {
  id: string;
  timestamp: string;
  engine: 'Mindshare Perp' | 'Binary LMSR' | 'pm-AMM Devnet';
  asset: string;
  action: string;
  amountUsd: number;
  fillLabel: string;
  pnlUsd?: number;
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

  // Load Devnet burner balances on mount
  const refreshBurner = useCallback(async () => {
    try {
      const kp = getOrCreateBurnerKeypair();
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
    setOrderFeedback(`Loaded $${ev.token.symbol} (${ev.score}/100) into Order Box.`);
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

  const handleOpenPerpOrder = () => {
    if (amountUsd <= 0 || amountUsd > balanceUsd) {
      setOrderFeedback('Invalid USDC amount or insufficient Available Balance.');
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
      collateralUsd: amountUsd,
      remainingCollateralUsd: amountUsd,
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
        amountUsd,
        fillLabel: `Score ${entryScore.toFixed(1)}`,
      },
      ...prev,
    ]);
    setBalanceUsd((b) => Number((b - amountUsd).toFixed(2)));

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

    setOrderFeedback(
      `Opened ${leverage}x ${perpDirection} $${activeAttentionMarket.ticker} ($${amountUsd} USDC)${
        shieldedMode ? ' · Ephemeral Shielded Route' : ''
      }`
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
  const handlePlaceBinaryOrder = async () => {
    if (amountUsd <= 0 || amountUsd > balanceUsd) {
      setOrderFeedback('Enter a valid USDC amount within Available Balance.');
      return;
    }

    if (binaryEngine === 'pm_amm') {
      setPmAmmTxLoading(true);
      setOrderFeedback('Building $PREDICT pm-AMM Devnet transaction…');
      try {
        const kp = getOrCreateBurnerKeypair();
        const conn = new Connection(`${window.location.origin}/api/rpc?cluster=devnet`, 'confirmed');
        const client = createKeypairClient(conn, kp);
        const markets = await client.fetchAllMarkets(PM_AMM_MARKET_DATA_SIZE);
        const activePool = markets.find((m) => !m.account.resolved) ?? markets[0];
        if (!activePool) {
          throw new Error(
            'No live Devnet pm-AMM pools returned — switch to LMSR Instant or fund via + Deposit Faucet.'
          );
        }
        const usdcRaw = Math.round(amountUsd * 1_000_000);
        const direction = binarySide === 'YES' ? 'usdcToYes' : 'usdcToNo';
        const q = quoteSwap(activePool.account, direction, usdcRaw);
        const minOut = minOutput(q, 200);
        const sig = await client.send.swap(
          activePool.publicKey,
          direction,
          usdcRaw,
          minOut
        );
        setOrderFeedback(`pm-AMM Devnet swap confirmed: ${String(sig).slice(0, 12)}…`);
        await refreshBurner();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Devnet RPC unavailable';
        setOrderFeedback(
          msg.includes('<html')
            ? 'Devnet RPC blocked in sandbox — switch engine pill to LMSR Instant for immediate local execution.'
            : msg
        );
      } finally {
        setPmAmmTxLoading(false);
      }
      return;
    }

    // Instant LMSR Binary Execution
    const m = activeBinaryMarket;
    const sol = solveSharesForBudget(m.qYes, m.qNo, m.b, binarySide, amountUsd);
    setBinaryMarkets((prev) =>
      prev.map((item) =>
        item.id === m.id
          ? {
              ...item,
              qYes: sol.nextQYes,
              qNo: sol.nextQNo,
              volumeUsd: item.volumeUsd + amountUsd,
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
        costUsd: amountUsd,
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
        amountUsd,
        fillLabel: `${sol.shares.toFixed(1)} sh @ ${(sol.avgPrice * 100).toFixed(1)}¢`,
      },
      ...prev,
    ]);
    setBalanceUsd((b) => Number((b - amountUsd).toFixed(2)));
    setOrderFeedback(
      `Bought ${sol.shares.toFixed(1)} ${binarySide} shares @ ${(sol.avgPrice * 100).toFixed(1)}¢ ($${amountUsd} USDC)`
    );
  };

  const handleCloseBinaryPosition = (bposId: string) => {
    const bp = binaryPositions.find((p) => p.id === bposId);
    if (!bp || bp.status === 'CLOSED') return;
    const mkt = binaryMarkets.find((m) => m.id === bp.marketId);
    const liveP = mkt ? lmsrPrices(mkt.qYes, mkt.qNo, mkt.b) : { yes: bp.avgPrice, no: bp.avgPrice };
    const markPrice = bp.side === 'YES' ? liveP.yes : liveP.no;
    const closeValue = Number((bp.shares * markPrice).toFixed(2));
    const pnlUsd = Number((closeValue - bp.costUsd).toFixed(2));
    setBalanceUsd((b) => Number((b + closeValue).toFixed(2)));
    setBinaryPositions((prev) =>
      prev.map((p) => (p.id === bposId ? { ...p, status: 'CLOSED', realizedPnlUsd: pnlUsd } : p))
    );
    setTradeRecord((prev) => [
      {
        id: `tr-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        engine: 'Binary LMSR',
        asset: bp.question.slice(0, 34) + '…',
        action: `CLOSE ${bp.side}`,
        amountUsd: closeValue,
        fillLabel: `${bp.shares.toFixed(1)} sh @ ${(markPrice * 100).toFixed(1)}¢`,
        pnlUsd,
      },
      ...prev,
    ]);
  };

  const handleFaucetClaim = async () => {
    if (!burnerPubkey) return;
    setFaucetLoading(true);
    try {
      const data = await requestDevnetFaucet(burnerPubkey);
      setOrderFeedback(
        data.ok
          ? `Devnet ${data.amount ?? 1000} mUSDC faucet credited!`
          : data.error || 'Faucet queued — refresh balances shortly.'
      );
      await refreshBurner();
    } catch {
      setOrderFeedback('Faucet request failed (sandbox offline).');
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

      {/* 12-Column Responsive Split-Screen Terminal */}
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 p-4 sm:p-6 lg:grid-cols-12">
        {/* DISCOVERY / MARKETS PANEL */}
        <section className="space-y-4 lg:col-span-7">
          {/* Persistent Per-Tab Hero Banner Strip — 100% aligned with each tab */}
          {(() => {
            const hero = TAB_HERO_META[leftTab];
            return (
              <div className="glass-card overflow-hidden rounded-2xl p-2.5">
                <div className="grid items-center gap-3.5 sm:grid-cols-12">
                  <div className="overflow-hidden rounded-xl sm:col-span-5">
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

          {/* Single-Row Sub-Tab Strip (Hybrid Glass-Clay pills, no orphan wrapping) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'pump', label: 'Pump.fun Attention' },
                { id: 'smart_money', label: 'Smart-Money Radar' },
                { id: 'binary', label: 'Binary Markets' },
                { id: 'pm_amm_arena', label: '$PREDICT pm-AMM' },
                { id: 'poly_arb', label: 'Polymarket Arb' },
                { id: 'perps', label: 'Attention Perps' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setLeftTab(tab.id);
                  if (tab.id === 'binary' || tab.id === 'pm_amm_arena') {
                    setHeaderTab('binary');
                    setOrderMode('binary');
                  } else if (tab.id === 'perps') {
                    setHeaderTab('perps');
                    setOrderMode('attention');
                  } else if (tab.id === 'pump' || tab.id === 'smart_money') {
                    setHeaderTab('screener');
                  }
                }}
                className={`clay-pill rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  leftTab === tab.id && headerTab !== 'portfolio'
                    ? tab.id === 'pm_amm_arena'
                      ? 'border-[#B829EA]/70 text-[#e5a8ff]'
                      : 'border-[#00F0FF]/70 text-[#00F0FF]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* PORTFOLIO & ORACLE KEEPER LOG VIEW */}
          {headerTab === 'portfolio' && (
            <div className="glass-card space-y-3 rounded-2xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                  Active Positions &amp; Oracle Keeper Log
                </h2>
                <label className="flex items-center gap-1.5 font-mono text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoGuardOnCabal}
                    onChange={(e) => setAutoGuardOnCabal(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  Auto-arm <TermBadge termKey="ember_guard" theme={theme} showIcon={false} /> on{' '}
                  <TermBadge termKey="cabal_cluster" theme={theme} showIcon={false} />
                </label>
              </div>

              {positions.length === 0 ? (
                <div className="rounded-lg border border-[#1E293B] bg-[#080B11] p-4 font-mono text-xs text-slate-400">
                  No open positions yet. Click <strong>Bet</strong> on any row or submit an order on the right.
                </div>
              ) : (
                <div className="space-y-2">
                  {positions.map((pos) => {
                    const mkt = attentionMarkets.find((m) => m.ticker === pos.ticker);
                    const liveScore = mkt ? mkt.indexScore : pos.entryScore;
                    const openPnl =
                      pos.status === 'OPEN'
                        ? computePositionPnl(
                            pos.entryScore,
                            liveScore,
                            pos.direction,
                            pos.remainingCollateralUsd,
                            pos.leverage
                          )
                        : pos.realizedUsd;

                    return (
                      <div
                        key={pos.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E293B] bg-[#080B11] p-3 font-mono text-xs tabular-nums"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">${pos.ticker}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                pos.direction === 'LONG'
                                  ? 'bg-emerald-500/20 text-emerald-400'
                                  : 'bg-rose-500/20 text-rose-400'
                              }`}
                            >
                              {pos.leverage}x {pos.direction}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              Entry {pos.entryScore.toFixed(1)} → Now {liveScore.toFixed(1)} ·{' '}
                              {getTermLabel('burnout', theme)} {pos.burnoutScore.toFixed(1)}
                            </span>
                            {pos.cooldownArmed && (
                              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] text-cyan-300">
                                {getTermLabel('cooldown', theme)} Armed
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[10px] text-slate-400">
                            Collateral: ${pos.remainingCollateralUsd.toFixed(0)} · Opened {pos.openedAt}
                            {pos.closeReason ? ` · Closed: ${pos.closeReason}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div
                            className={`text-right font-bold ${
                              openPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {openPnl >= 0 ? '+' : ''}${openPnl.toFixed(2)}
                          </div>
                          {pos.status === 'OPEN' && (
                            <button
                              type="button"
                              onClick={() => handleClosePositionManual(pos.id)}
                              className="rounded-lg border border-[#1E293B] bg-[#0F1520] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-rose-500/50 hover:text-rose-300"
                            >
                              Close
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Keeper Trigger Log */}
              {keeperLogs.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                    Oracle Keeper Trigger Log
                  </div>
                  {keeperLogs.slice(0, 6).map((log) => (
                    <div
                      key={log.id}
                      className="rounded border border-[#1E293B] bg-[#080B11] px-2.5 py-1.5 font-mono text-[10px]"
                    >
                      <div className="flex justify-between text-white">
                        <span>
                          [{log.timestamp}] <strong>${log.ticker}</strong> · {log.action} @ {log.score.toFixed(2)}
                        </span>
                        <span className={log.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {log.pnlUsd >= 0 ? '+' : ''}${log.pnlUsd.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-slate-400">{log.whyFired.join(' · ')}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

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

              {/* High-Density Discovery Table */}
              <div className="overflow-x-auto">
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
                const loadArbMarket = () => {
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
                };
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

        {/* STICKY ORDER EXECUTION BOX */}
        <aside className="lg:col-span-5">
          <div className="lg:sticky lg:top-[76px] space-y-4">
          <div className="glass-card space-y-3 rounded-2xl p-4 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
            {/* Order Box Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00F0FF]">
                  Place Order
                </div>
                <h2 className="text-sm font-bold text-white">
                  {orderMode === 'attention'
                    ? `$${activeAttentionMarket.ticker} · ${activeAttentionMarket.topic}`
                    : activeBinaryMarket.question}
                </h2>
                {orderMode === 'attention' && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    <strong className="text-slate-200">Mindshare (0–100):</strong> Real-time narrative attention index from X chatter, GitHub commits &amp; on-chain flow.
                  </p>
                )}
              </div>
              <div className="flex shrink-0 rounded-lg border border-white/10 bg-black/30 p-0.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setOrderMode('attention')}
                  className={`rounded-md px-2 py-1 font-bold ${
                    orderMode === 'attention'
                      ? 'bg-[#14F195]/20 text-[#14F195]'
                      : 'text-slate-400'
                  }`}
                >
                  Mindshare Perp
                </button>
                <button
                  type="button"
                  onClick={() => setOrderMode('binary')}
                  className={`rounded-md px-2 py-1 font-bold ${
                    orderMode === 'binary' ? 'bg-[#00F0FF]/20 text-[#00F0FF]' : 'text-slate-400'
                  }`}
                >
                  Binary
                </button>
              </div>
            </div>

            {/* Flattened Balance & Amount (Hybrid Glass-Clay without nested boxes) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Available Balance</span>
                <span className="font-mono font-bold text-[#14F195] tabular-nums">
                  ${balanceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC
                </span>
              </div>

              <div className="clay-pill flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
                <span className="text-xs font-medium text-slate-300">Amount (USDC)</span>
                <input
                  type="number"
                  min={1}
                  step={5}
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(Math.max(1, Number(e.target.value) || 0))}
                  className="w-28 bg-transparent text-right font-mono text-base font-bold text-white outline-none tabular-nums"
                />
              </div>

              <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
                {[25, 100, 250, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountUsd(amt)}
                    className={`clay-pill rounded-xl py-1.5 font-bold tabular-nums ${
                      amountUsd === amt
                        ? 'border-[#00F0FF]/70 text-[#00F0FF]'
                        : 'text-slate-300'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>

            {orderMode === 'attention' ? (
              <>
                {/* Claymorphic Direction Buttons */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPerpDirection('LONG')}
                    className={`clay-pill flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-bold ${
                      perpDirection === 'LONG'
                        ? 'border-[#14F195]/75 text-[#14F195]'
                        : 'text-slate-300'
                    }`}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    Long Mindshare
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerpDirection('SHORT')}
                    className={`clay-pill flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-bold ${
                      perpDirection === 'SHORT'
                        ? 'border-rose-400/75 text-rose-300'
                        : 'text-slate-300'
                    }`}
                  >
                    <ArrowDownRight className="h-4 w-4" />
                    Short Mindshare
                  </button>
                </div>

                {/* Flattened Leverage Strip */}
                <div className="flex items-center justify-between border-y border-white/10 py-2.5 text-xs">
                  <span className="text-slate-300">
                    <TermBadge termKey="mindshare_score" theme={theme} showIcon={false} />{' '}
                    <strong className="ml-1 font-mono text-white tabular-nums">
                      {activeAttentionMarket.indexScore.toFixed(1)}
                    </strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 5].map((lev) => (
                      <button
                        key={lev}
                        type="button"
                        onClick={() => setLeverage(lev)}
                        className={`clay-pill rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold ${
                          leverage === lev
                            ? 'border-[#00F0FF]/75 text-[#00F0FF]'
                            : 'text-slate-300'
                        }`}
                      >
                        {lev}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Module 1: Exit Plan + Shock Test + Burnout Live Strip */}
                <ExitPlanPanel
                  theme={theme}
                  entryScore={activeAttentionMarket.indexScore}
                  direction={perpDirection}
                  collateralUsd={amountUsd}
                  leverage={leverage}
                  fundingRate8h={activeAttentionMarket.fundingRate8h}
                  plan={exitPlan}
                  onChangePlan={setExitPlan}
                  ogUnlocked={ogUnlocked}
                  onOpenOgModal={() => setShowOgModal(true)}
                />
              </>
            ) : (
              <>
                {/* Binary Engine Switch: On-Chain $PREDICT pm-AMM vs Instant LMSR */}
                <div className="flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#080B11] px-3 py-2 font-mono text-[10px]">
                  <span className="text-slate-400">Settlement Engine</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setBinaryEngine('pm_amm')}
                      className={`rounded px-2 py-0.5 font-bold ${
                        binaryEngine === 'pm_amm'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400'
                      }`}
                    >
                      $PREDICT pm-AMM (Devnet)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBinaryEngine('lmsr')}
                      className={`rounded px-2 py-0.5 font-bold ${
                        binaryEngine === 'lmsr'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'text-slate-400'
                      }`}
                    >
                      LMSR Instant
                    </button>
                  </div>
                </div>

                {/* Buy YES / Buy NO */}
                <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                  <button
                    type="button"
                    onClick={() => setBinarySide('YES')}
                    className={`rounded-lg border py-2.5 font-bold ${
                      binarySide === 'YES'
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                        : 'border-[#1E293B] bg-[#080B11] text-slate-400'
                    }`}
                  >
                    Buy YES · {(binaryPrices.yes * 100).toFixed(1)}¢
                  </button>
                  <button
                    type="button"
                    onClick={() => setBinarySide('NO')}
                    className={`rounded-lg border py-2.5 font-bold ${
                      binarySide === 'NO'
                        ? 'border-rose-400/70 bg-rose-500/20 text-rose-300'
                        : 'border-[#1E293B] bg-[#080B11] text-slate-400'
                    }`}
                  >
                    Buy NO · {(binaryPrices.no * 100).toFixed(1)}¢
                  </button>
                </div>

                <div className="flex justify-between rounded-lg border border-[#1E293B] bg-[#080B11] px-3 py-2 font-mono text-[11px] tabular-nums">
                  <span className="text-slate-400">Est. Payout Shares</span>
                  <span className="font-bold text-white">
                    {binaryQuote.shares.toFixed(2)} shares @ {(binaryQuote.avgPrice * 100).toFixed(1)}¢
                  </span>
                </div>
              </>
            )}

            {/* Order Book & Slippage Depth Indicator */}
            <OrderBookDepthBar depth={activeDepthSnapshot} />

            {/* Honest Shielded Mode Badge */}
            {shieldedMode && (
              <div className="flex items-center gap-2 rounded-xl border border-[#14F195]/35 bg-[#14F195]/10 px-3 py-2 text-[11px] text-[#14F195]">
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>Sovereign Shield Active</strong> · Ephemeral Execution + Groth16 BN254
                </span>
              </div>
            )}

            {/* Primary CTA (Hybrid Clay-Glow Gradient) */}
            <button
              type="button"
              disabled={pmAmmTxLoading}
              onClick={orderMode === 'attention' ? handleOpenPerpOrder : handlePlaceBinaryOrder}
              className={`clay-cta w-full rounded-xl py-3.5 text-sm font-bold disabled:opacity-50 ${
                orderMode === 'attention' && perpDirection === 'SHORT'
                  ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white'
                  : 'bg-gradient-to-r from-[#00F0FF] to-[#14F195] text-[#07070D]'
              }`}
            >
              {orderMode === 'attention'
                ? `${perpDirection === 'LONG' ? 'Long' : 'Short'} Mindshare ($${amountUsd})`
                : pmAmmTxLoading
                  ? 'Signing Devnet Swap…'
                  : `Execute ${binarySide} Trade ($${amountUsd})`}
            </button>

            {orderFeedback && (
              <div className="rounded-xl border border-[#00F0FF]/30 bg-[#00F0FF]/10 px-3 py-2 font-mono text-[11px] text-cyan-200">
                {orderFeedback}
              </div>
            )}
          </div>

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
                    <div className="min-w-0 truncate text-slate-200">
                      <span className="text-slate-500">[{tr.timestamp}]</span>{' '}
                      <strong className="text-[#00F0FF]">{tr.action}</strong> {tr.asset} · {tr.fillLabel}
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
      </main>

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
                <div className="text-[10px] text-slate-400">Ephemeral Devnet Burner Wallet</div>
                <div className="mt-1 break-all text-[11px] text-cyan-300">
                  {burnerPubkey || 'Initializing…'}
                </div>
                <div className="mt-2 flex justify-between text-[11px]">
                  <span>SOL: {burnerBalances.sol.toFixed(4)}</span>
                  <span className="text-emerald-400">mUSDC: {burnerBalances.mUsdc.toFixed(2)}</span>
                </div>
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
    </div>
  );
}
