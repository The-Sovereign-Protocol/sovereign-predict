import { NextRequest, NextResponse } from 'next/server';
import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import {
  BACKER_REWARD_TIERS,
  CROWDFUND_TARGET_SOL,
  ClusterMode,
  RPC_ENDPOINTS,
  TREASURY_WALLET,
} from '@/lib/constants';

export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

interface TxSummary {
  signature: string;
  slot: number;
  blockTime: number | null;
  status: 'confirmed' | 'error';
  memo: string | null;
}

export interface BackerLeaderboardItem {
  wallet: string;
  totalSol: number;
  txCount: number;
  tierId: string | null;
  tierTitle: string;
  lastTime: number | null;
  lastSignature: string;
}

export interface ScoutLeaderboardItem {
  scoutWallet: string;
  referredSol: number;
  referredCount: number;
}

interface CachedPayload {
  ts: number;
  balanceSol: number;
  lamports: number;
  txs: TxSummary[];
  backers: BackerLeaderboardItem[];
  scouts: ScoutLeaderboardItem[];
  rpcUsed: string;
}

const CACHE_TTL_MS = 20_000;
const clusterCache = new Map<ClusterMode, CachedPayload>();

function getTierInfo(sol: number) {
  if (sol < 0.5) {
    return {
      tierId: null,
      tierTitle: 'Community Supporter',
      feeDiscount: 'Standard',
      multiplier: '1x',
    };
  }
  const tier =
    BACKER_REWARD_TIERS.find(
      (t) => sol >= t.minSol && (t.maxSol === null || sol <= t.maxSol)
    ) ?? BACKER_REWARD_TIERS[BACKER_REWARD_TIERS.length - 1];

  return {
    tierId: tier.id,
    tierTitle: tier.title,
    feeDiscount:
      tier.id === 'founding-backer'
        ? '0% Lifetime'
        : tier.id === 'market-architect'
          ? '0% (12 Months)'
          : '0% (3 Months)',
    multiplier: tier.badge,
  };
}

function extractReferralFromMemo(memo: string | null | undefined): string | null {
  if (!memo) return null;
  const match = memo.match(/sp-crowdfund;ref:([1-9A-HJ-NP-Za-km-z]{20,64})/);
  return match ? match[1] : null;
}

async function fetchFromRpc(endpoint: string, wallet: PublicKey) {
  const connection = new Connection(endpoint, { commitment: 'confirmed' });
  const [lamports, signatures] = await Promise.all([
    connection.getBalance(wallet, 'confirmed'),
    connection.getSignaturesForAddress(wallet, { limit: 75 }, 'confirmed'),
  ]);

  const txs: TxSummary[] = signatures.slice(0, 20).map((sig) => ({
    signature: sig.signature,
    slot: sig.slot,
    blockTime: sig.blockTime ?? null,
    status: sig.err ? 'error' : 'confirmed',
    memo: sig.memo ?? null,
  }));

  const sigMemoMap = new Map<string, string | null>();
  for (const s of signatures) {
    sigMemoMap.set(s.signature, s.memo ?? null);
  }

  // Parse up to 60 incoming SOL transfers in batches of 20
  const validSigs = signatures.filter((s) => !s.err).slice(0, 60).map((s) => s.signature);
  const backerMap = new Map<string, BackerLeaderboardItem>();
  const scoutMap = new Map<string, { referredSol: number; wallets: Set<string> }>();

  for (let i = 0; i < validSigs.length; i += 20) {
    const chunk = validSigs.slice(i, i + 20);
    try {
      const parsedTxs = await connection.getParsedTransactions(chunk, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });

      parsedTxs.forEach((ptx, idx) => {
        if (!ptx || !ptx.meta || ptx.meta.err) return;
        const accountKeys = ptx.transaction.message.accountKeys.map((k) =>
          typeof k === 'string' ? k : k.pubkey.toBase58()
        );
        const treasuryIdx = accountKeys.indexOf(TREASURY_WALLET);
        if (treasuryIdx === -1) return;

        const pre = ptx.meta.preBalances[treasuryIdx] ?? 0;
        const post = ptx.meta.postBalances[treasuryIdx] ?? 0;
        const deltaLamports = post - pre;
        if (deltaLamports <= 0) return;

        const deltaSol = deltaLamports / LAMPORTS_PER_SOL;
        const sender = accountKeys[0];
        if (!sender || sender === TREASURY_WALLET) return;

        const sig = chunk[idx];
        const blockTime = ptx.blockTime ?? null;
        const existing = backerMap.get(sender);
        const totalSol = (existing?.totalSol ?? 0) + deltaSol;
        const tierInfo = getTierInfo(totalSol);

        backerMap.set(sender, {
          wallet: sender,
          totalSol: Number(totalSol.toFixed(4)),
          txCount: (existing?.txCount ?? 0) + 1,
          tierId: tierInfo.tierId,
          tierTitle: tierInfo.tierTitle,
          lastTime: existing?.lastTime ?? blockTime,
          lastSignature: existing?.lastSignature ?? sig,
        });

        const ref = extractReferralFromMemo(sigMemoMap.get(sig));
        if (ref && ref !== sender) {
          const sEntry = scoutMap.get(ref) ?? { referredSol: 0, wallets: new Set<string>() };
          sEntry.referredSol += deltaSol;
          sEntry.wallets.add(sender);
          scoutMap.set(ref, sEntry);
        }
      });
    } catch {
      // Parsed tx inspection optional if RPC rejects batch
    }
  }

  const backers = Array.from(backerMap.values()).sort((a, b) => b.totalSol - a.totalSol);
  const scouts: ScoutLeaderboardItem[] = Array.from(scoutMap.entries())
    .map(([scoutWallet, info]) => ({
      scoutWallet,
      referredSol: Number(info.referredSol.toFixed(4)),
      referredCount: info.wallets.size,
    }))
    .sort((a, b) => b.referredSol - a.referredSol);

  return {
    balanceSol: lamports / LAMPORTS_PER_SOL,
    lamports,
    txs,
    backers,
    scouts,
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const clusterParam = req.nextUrl.searchParams.get('cluster');
  const checkWallet = req.nextUrl.searchParams.get('wallet')?.trim() || '';
  const cluster: ClusterMode = clusterParam === 'devnet' ? 'devnet' : 'mainnet-beta';
  const wallet = new PublicKey(TREASURY_WALLET);

  const cached = clusterCache.get(cluster);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    const match = checkWallet ? cached.backers.find((b) => b.wallet === checkWallet) : null;
    const sol = match?.totalSol ?? 0;
    return NextResponse.json(
      {
        ok: true,
        cluster,
        wallet: TREASURY_WALLET,
        targetSol: CROWDFUND_TARGET_SOL,
        balanceSol: cached.balanceSol,
        progressPct: Math.min(100, (cached.balanceSol / CROWDFUND_TARGET_SOL) * 100),
        recentTxs: cached.txs,
        backers: cached.backers,
        scouts: cached.scouts,
        supporterCount: cached.backers.length,
        walletLookup: checkWallet ? { wallet: checkWallet, totalSol: sol, ...getTierInfo(sol) } : null,
        rpcUsed: cached.rpcUsed,
        fetchedAt: new Date(cached.ts).toISOString(),
        fallback: false,
        cached: true,
      },
      { headers: CORS_HEADERS }
    );
  }

  const envRpc =
    cluster === 'mainnet-beta'
      ? process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL
      : process.env.SOLANA_DEVNET_RPC_URL;
  const endpoints = envRpc
    ? [envRpc, ...RPC_ENDPOINTS[cluster]]
    : RPC_ENDPOINTS[cluster];
  for (const rpc of endpoints) {
    try {
      const data = await fetchFromRpc(rpc, wallet);
      clusterCache.set(cluster, {
        ts: Date.now(),
        balanceSol: data.balanceSol,
        lamports: data.lamports,
        txs: data.txs,
        backers: data.backers,
        scouts: data.scouts,
        rpcUsed: rpc,
      });

      let walletLookup = null;
      if (checkWallet) {
        const match = data.backers.find((b) => b.wallet === checkWallet);
        const sol = match?.totalSol ?? 0;
        walletLookup = {
          wallet: checkWallet,
          totalSol: sol,
          ...getTierInfo(sol),
        };
      }

      return NextResponse.json(
        {
          ok: true,
          cluster,
          wallet: TREASURY_WALLET,
          targetSol: CROWDFUND_TARGET_SOL,
          balanceSol: data.balanceSol,
          progressPct: Math.min(100, (data.balanceSol / CROWDFUND_TARGET_SOL) * 100),
          recentTxs: data.txs,
          backers: data.backers,
          scouts: data.scouts,
          supporterCount: data.backers.length,
          walletLookup,
          rpcUsed: rpc,
          fetchedAt: new Date().toISOString(),
          fallback: false,
        },
        { headers: CORS_HEADERS }
      );
    } catch {
      // Try next RPC fallback
    }
  }

  return NextResponse.json(
    {
      ok: false,
      cluster,
      wallet: TREASURY_WALLET,
      targetSol: CROWDFUND_TARGET_SOL,
      balanceSol: 0,
      progressPct: 0,
      recentTxs: [],
      backers: [],
      scouts: [],
      supporterCount: 0,
      walletLookup: checkWallet
        ? { wallet: checkWallet, totalSol: 0, ...getTierInfo(0) }
        : null,
      rpcUsed: null,
      fetchedAt: new Date().toISOString(),
      fallback: true,
      note: 'Public Solana RPC endpoints unavailable from current network; live data loads in production browser/Vercel.',
    },
    { headers: CORS_HEADERS }
  );
}
