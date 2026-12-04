import { NextResponse } from 'next/server';
import { PumpToken } from '@/lib/screener/types';

export const dynamic = 'force-dynamic';

interface DexBoostEntry {
  chainId?: string;
  tokenAddress?: string;
}

interface DexPairEntry {
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { symbol?: string };
  priceUsd?: string;
  txns?: { m5?: { buys?: number; sells?: number } };
  volume?: { m5?: number };
  priceChange?: { m5?: number; h1?: number; h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  info?: { socials?: Array<{ type?: string; url?: string }>; websites?: Array<{ url?: string }> };
}

let solPriceCache: { price: number; ts: number } | null = null;
const SOL_MINT = 'So11111111111111111111111111111111111111112';

/** Live SOL/USD from the deepest SOL/USDC pair on DexScreener. */
async function fetchLiveSolUsd(): Promise<number | null> {
  if (solPriceCache && Date.now() - solPriceCache.ts < 30_000) return solPriceCache.price;
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${SOL_MINT}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { pairs?: DexPairEntry[] };
    const stablePairs = (json.pairs ?? []).filter(
      (p) =>
        p.chainId === 'solana' &&
        (p.quoteToken?.symbol === 'USDC' || p.quoteToken?.symbol === 'USDT') &&
        Number(p.priceUsd) > 0
    );
    stablePairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
    const price = Number(stablePairs[0]?.priceUsd);
    if (!Number.isFinite(price) || price <= 0) return null;
    solPriceCache = { price, ts: Date.now() };
    return price;
  } catch {
    return null;
  }
}

async function fetchPairs(): Promise<DexPairEntry[]> {
  const boostRes = await fetch('https://api.dexscreener.com/token-boosts/latest/v1', {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(3000),
    cache: 'no-store',
  });

  let solMints: string[] = [];
  if (boostRes.ok) {
    const boosts = (await boostRes.json()) as DexBoostEntry[];
    solMints = Array.from(
      new Set(
        boosts
          .filter((b) => b.chainId === 'solana' && typeof b.tokenAddress === 'string')
          .map((b) => b.tokenAddress as string)
      )
    ).slice(0, 14);
  }

  if (solMints.length > 0) {
    const pairRes = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${solMints.join(',')}`,
      {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
        cache: 'no-store',
      }
    );
    if (pairRes.ok) {
      const pairJson = (await pairRes.json()) as { pairs?: DexPairEntry[] };
      return (pairJson.pairs ?? []).filter((p) => p.chainId === 'solana');
    }
  }

  // Live secondary query; still DexScreener data, never a fabricated fallback.
  const searchRes = await fetch(
    'https://api.dexscreener.com/latest/dex/search?q=pumpfun%20solana',
    {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
      cache: 'no-store',
    }
  );
  if (!searchRes.ok) throw new Error(`DexScreener HTTP ${searchRes.status}`);
  const searchJson = (await searchRes.json()) as { pairs?: DexPairEntry[] };
  return (searchJson.pairs ?? []).filter((p) => p.chainId === 'solana');
}

export async function GET() {
  const started = Date.now();
  try {
    const [pairs, solUsd] = await Promise.all([fetchPairs(), fetchLiveSolUsd()]);

    // Deduplicate by base mint, keeping the deepest live pair.
    const byMint = new Map<string, DexPairEntry>();
    for (const p of pairs) {
      const mint = p.baseToken?.address;
      if (!mint) continue;
      const prev = byMint.get(mint);
      if (!prev || (p.liquidity?.usd ?? 0) > (prev.liquidity?.usd ?? 0)) {
        byMint.set(mint, p);
      }
    }

    const now = Date.now();
    const tokens: PumpToken[] = [];
    for (const p of Array.from(byMint.values()).slice(0, 16)) {
      const mint = p.baseToken?.address;
      const mcUsd = p.marketCap ?? p.fdv;
      if (!mint || !Number.isFinite(mcUsd) || (mcUsd as number) <= 0) continue;

      const socialsList = p.info?.socials ?? [];
      const websites = p.info?.websites ?? [];
      const xUrl = socialsList.find((s) => s.type === 'twitter')?.url;
      const tgUrl = socialsList.find((s) => s.type === 'telegram')?.url;
      const webUrl = websites[0]?.url;

      const isGraduated = p.dexId === 'raydium' || p.dexId === 'pumpswap';
      // Pump.fun graduation is ~85 SOL of curve liquidity. Derived from live
      // market cap and live SOL/USD; null when SOL price is unavailable.
      const graduationUsd = solUsd ? solUsd * 85 : null;
      const curvePct =
        isGraduated
          ? 100
          : graduationUsd
            ? Math.max(0, Math.min(99, Number((((mcUsd as number) / graduationUsd) * 100).toFixed(1))))
            : null;

      const priceUsd = Number(p.priceUsd);
      tokens.push({
        mint,
        symbol: (p.baseToken?.symbol || mint.slice(0, 5)).toUpperCase(),
        name: p.baseToken?.name || 'Solana Token',
        marketCapUsd: Math.round(mcUsd as number),
        liquidityUsd: Math.round(p.liquidity?.usd ?? 0),
        priceUsd: Number.isFinite(priceUsd) && priceUsd > 0 ? priceUsd : 0,
        bondingCurvePct: curvePct,
        graduated: isGraduated || curvePct === 100,
        buys5m: p.txns?.m5?.buys ?? 0,
        sells5m: p.txns?.m5?.sells ?? 0,
        volume5mUsd: Math.round(p.volume?.m5 ?? 0),
        priceChange5mPct: Number(p.priceChange?.m5 ?? 0),
        priceChangeH1Pct: Number(p.priceChange?.h1 ?? 0),
        priceChangeH24Pct: Number(p.priceChange?.h24 ?? 0),
        ageMinutes: p.pairCreatedAt
          ? Math.max(0, Math.round((now - p.pairCreatedAt) / 60000))
          : 0,
        socials: {
          twitter: xUrl,
          telegram: tgUrl,
          website: webUrl,
          linksLive: Boolean(xUrl || tgUrl || webUrl),
          copiedFromOtherToken: null,
        },
        sparkline: Number.isFinite(priceUsd) && priceUsd > 0 ? [priceUsd] : [],
        pairAddress: p.pairAddress,
        dexId: p.dexId,
        source: 'LIVE',
        updatedAt: now,
      });
    }

    return NextResponse.json({
      ok: tokens.length > 0,
      source: 'DEXSCREENER_LIVE',
      tokens,
      solUsd,
      fetchedAt: now,
      latencyMs: Date.now() - started,
      error: tokens.length > 0 ? null : 'DexScreener returned no usable Solana pairs',
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        source: 'DEXSCREENER_LIVE',
        tokens: [],
        solUsd: null,
        fetchedAt: null,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : 'DexScreener unreachable',
      },
      { status: 502 }
    );
  }
}