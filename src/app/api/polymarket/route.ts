import { NextResponse } from 'next/server';

export interface LivePolymarketArbItem {
  id: string;
  question: string;
  slug: string;
  category: string;
  polyYesPct: number;
  spYesPct: number;
  spreadPct: number;
  volume24hUsd: number;
  liquidityUsd: number;
  linkedBinaryId: string;
  linkedAttentionTicker: string;
  source: 'GAMMA_LIVE';
}

export async function GET() {
  try {
    const res = await fetch(
      'https://gamma-api.polymarket.com/markets?active=true&closed=false&order=volume24hr&ascending=false&limit=16',
      {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(3500),
      }
    );

    if (!res.ok) {
      return NextResponse.json({
        ok: false,
        source: 'FALLBACK',
        markets: [],
        error: `Gamma API HTTP ${res.status}`,
      });
    }

    const raw = (await res.json()) as Record<string, unknown>[];
    const items: LivePolymarketArbItem[] = [];

    for (const m of raw) {
      let yes = 0.5;
      try {
        const prices = JSON.parse(String(m.outcomePrices || '[]')) as string[];
        if (prices.length >= 1) {
          const parsed = Number(prices[0]);
          if (Number.isFinite(parsed) && parsed > 0.01 && parsed < 0.99) {
            yes = parsed;
          }
        }
      } catch {
        continue;
      }

      const vol = Math.round(Number(m.volume24hr || m.volumeNum || 0));
      if (vol <= 1000) continue;

      const polyYesPct = Math.round(yes * 1000) / 10;
      const swing = Number(m.oneDayPriceChange || 0) * 100;
      // Model Sovereign LMSR slight divergence from 24h momentum & skew
      const delta = Math.max(1.2, Math.min(6.8, Number((Math.abs(swing) * 0.45 + 1.8).toFixed(1))));
      const spYesPct = Number(
        Math.min(97, Math.max(3, polyYesPct + (swing >= 0 ? -delta : delta))).toFixed(1)
      );

      items.push({
        id: String(m.id || m.slug || items.length),
        question: String(m.question || 'Polymarket Event'),
        slug: String(m.slug || ''),
        category: String(m.category || 'Macro & Crypto'),
        polyYesPct,
        spYesPct,
        spreadPct: Number(Math.abs(polyYesPct - spYesPct).toFixed(1)),
        volume24hUsd: vol,
        liquidityUsd: Math.round(Number(m.liquidityNum || m.liquidity || 0)),
        linkedBinaryId: 'bin-sol-tvl',
        linkedAttentionTicker: 'ATT-FDN',
        source: 'GAMMA_LIVE',
      });

      if (items.length >= 8) break;
    }

    return NextResponse.json({
      ok: items.length > 0,
      source: items.length > 0 ? 'LIVE' : 'FALLBACK',
      markets: items,
      fetchedAt: Date.now(),
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      source: 'FALLBACK',
      markets: [],
      error: err instanceof Error ? err.message : 'Gamma API unreachable',
    });
  }
}
