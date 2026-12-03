import { PumpToken } from './types';

export interface PumpPortalTradeMsg {
  signature?: string;
  mint?: string;
  traderPublicKey?: string;
  txType?: 'buy' | 'sell' | 'create';
  tokenAmount?: number;
  solAmount?: number;
  marketCapSol?: number;
  vSolInBondingCurve?: number;
  vTokensInBondingCurve?: number;
  name?: string;
  symbol?: string;
}

export function startPumpPortalFeed(
  onTokenUpdate: (token: PumpToken) => void,
  onStatus?: (status: 'connecting' | 'live' | 'fallback') => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  let ws: WebSocket | null = null;
  let closed = false;
  const cache = new Map<string, PumpToken>();
  const buyersByMint = new Map<string, Set<string>>();

  onStatus?.('connecting');

  try {
    ws = new WebSocket('wss://pumpportal.fun/api/data');
    const timeout = setTimeout(() => {
      if (ws && ws.readyState !== WebSocket.OPEN) {
        onStatus?.('fallback');
        ws.close();
      }
    }, 4500);

    ws.onopen = () => {
      clearTimeout(timeout);
      if (closed || !ws) return;
      onStatus?.('live');
      ws.send(JSON.stringify({ method: 'subscribeNewToken' }));
      ws.send(JSON.stringify({ method: 'subscribeMigration' }));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as PumpPortalTradeMsg;
        if (!msg.mint) return;
        const solPrice = 195;
        const mcUsd = Math.max(4200, Math.round((msg.marketCapSol ?? 28) * solPrice));
        const vSol = msg.vSolInBondingCurve ?? 32;
        const curvePct = Math.max(2, Math.min(100, Number((((vSol - 30) / 85) * 100).toFixed(1))));
        const buyers = buyersByMint.get(msg.mint) ?? new Set<string>();
        if (msg.traderPublicKey) buyers.add(msg.traderPublicKey);
        buyersByMint.set(msg.mint, buyers);

        const prev = cache.get(msg.mint);
        const solAmt = msg.solAmount ?? 0.4;
        const isBuy = msg.txType !== 'sell';
        const next: PumpToken = {
          mint: msg.mint,
          symbol: (msg.symbol || prev?.symbol || msg.mint.slice(0, 5)).toUpperCase(),
          name: msg.name || prev?.name || 'Pump Launch',
          marketCapUsd: mcUsd,
          liquidityUsd: Math.round(vSol * solPrice * 0.45),
          bondingCurvePct: curvePct,
          graduated: curvePct >= 100,
          devHoldingPct: prev?.devHoldingPct ?? 1.5,
          bundlerPct: prev?.bundlerPct ?? 6.8,
          top10ExclCurveLpPct: prev?.top10ExclCurveLpPct ?? 17.5,
          uniqueBuyers5m: Math.max(buyers.size, prev?.uniqueBuyers5m ?? 1),
          buys5m: (prev?.buys5m ?? 0) + (isBuy ? 1 : 0),
          sells5m: (prev?.sells5m ?? 0) + (isBuy ? 0 : 1),
          buyVolumeSol5m: Number(((prev?.buyVolumeSol5m ?? 0) + (isBuy ? solAmt : 0)).toFixed(2)),
          sellVolumeSol5m: Number(((prev?.sellVolumeSol5m ?? 0) + (isBuy ? 0 : solAmt)).toFixed(2)),
          volume5mUsd: Math.round((prev?.volume5mUsd ?? 0) + solAmt * solPrice),
          ageMinutes: prev?.ageMinutes ?? 0.5,
          socials: prev?.socials ?? { linksLive: false, copiedFromOtherToken: null },
          sparkline: [...(prev?.sparkline ?? [45, 48, 50]).slice(-7), Math.round(Math.min(99, 30 + curvePct * 0.65))],
          organicCobuyConfirmed: false,
          cabalScore: 25,
          source: 'LIVE',
          updatedAt: Date.now(),
        };
        cache.set(msg.mint, next);
        onTokenUpdate(next);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onerror = () => {
      onStatus?.('fallback');
    };
  } catch {
    onStatus?.('fallback');
  }

  return () => {
    closed = true;
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}
