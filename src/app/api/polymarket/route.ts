import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export interface LivePolymarketMarket {
  id: string;
  question: string;
  slug: string;
  category: string;
  yesPrice: number;
  noPrice: number;
  volume24hUsd: number;
  liquidityUsd: number;
  oneDayPriceChangePct: number | null;
  endDate: string | null;
  source: 'GAMMA_LIVE';
  updatedAt: number;
}

export async function GET() {
  const started = Date.now();
  try {
    const res = await fetch(
      'https://gamma-api.polymarket.com/markets?active=true&closed=false&order=volume24hr&ascending=false&limit=24',
      {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          source: 'GAMMA_LIVE',
          markets: [],
          fetchedAt: null,
          latencyMs: Date.now() - started,
          error: `Polymarket Gamma HTTP ${res.status}`,
        },
        { status: 502 }
      );
    }

    const raw = (await res.json()) as Array<Record<string, unknown>>;
    const now = Date.now();
    const markets: LivePolymarketMarket[] = [];

    for (const m of raw) {
      let prices: number[] = [];
      try {
        prices = (JSON.parse(String(m.outcomePrices || '[]')) as string[]).map(Number);
      } catch {
        continue;
      }
      const yes = prices[0];
      const no = prices[1];
      if (!Number.isFinite(yes) || yes <= 0 || yes >= 1) continue;
      const volume = Number(m.volume24hr || m.volumeNum || 0);
      if (!Number.isFinite(volume) || volume <= 0) continue;
      const change = Number(m.oneDayPriceChange);
      markets.push({
        id: String(m.id || m.slug || ''),
        question: String(m.question || 'Untitled live market'),
        slug: String(m.slug || ''),
        category: String(m.category || 'Uncategorized'),
        yesPrice: yes,
        noPrice: Number.isFinite(no) && no > 0 && no < 1 ? no : 1 - yes,
        volume24hUsd: Math.round(volume),
        liquidityUsd: Math.round(Number(m.liquidityNum || m.liquidity || 0)),
        oneDayPriceChangePct: Number.isFinite(change) ? Number((change * 100).toFixed(2)) : null,
        endDate: typeof m.endDate === 'string' ? m.endDate : null,
        source: 'GAMMA_LIVE',
        updatedAt: now,
      });
      if (markets.length >= 12) break;
    }

    return NextResponse.json({
      ok: markets.length > 0,
      source: 'GAMMA_LIVE',
      markets,
      fetchedAt: now,
      latencyMs: Date.now() - started,
      error: markets.length > 0 ? null : 'Gamma returned no active priced markets',
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        source: 'GAMMA_LIVE',
        markets: [],
        fetchedAt: null,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : 'Polymarket Gamma unreachable',
      },
      { status: 502 }
    );
  }
}