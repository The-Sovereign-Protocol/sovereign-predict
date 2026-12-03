import { lmsrPrices, solveSharesForBudget } from '@/lib/lmsr';

export interface DepthLevel {
  priceLabel: string;
  sizeUsd: number;
  cumulativeUsd: number;
  impactBps: number;
}

export interface OrderBookDepthSnapshot {
  venueLabel: string;
  midPriceLabel: string;
  spreadBps: number;
  bidImbalancePct: number; // 0..100 (>55 = bid wall support, <45 = overhead ask pressure)
  pressureVerdict: 'Bid Support' | 'Balanced' | 'Ask Pressure';
  bids: DepthLevel[];
  asks: DepthLevel[];
  slippage500UsdBps: number;
  source: 'PM_AMM_CURVE' | 'LMSR_BOOK' | 'CLOB_PROXY';
}

export function buildLmsrDepthSnapshot(params: {
  qYes: number;
  qNo: number;
  b: number;
  venueLabel?: string;
}): OrderBookDepthSnapshot {
  const { qYes, qNo, b, venueLabel = 'LMSR / pm-AMM Curve Depth' } = params;
  const p = lmsrPrices(qYes, qNo, b);
  const sizes = [25, 100, 500, 2500];

  let cumBid = 0;
  let cumAsk = 0;

  const bids: DepthLevel[] = sizes.map((sz) => {
    cumBid += sz;
    const quote = solveSharesForBudget(qYes, qNo, b, 'YES', sz);
    const impactBps = Math.max(4, Math.round(Math.abs(quote.avgPrice - p.yes) / Math.max(0.01, p.yes) * 10000));
    return {
      priceLabel: `${(quote.avgPrice * 100).toFixed(1)}¢`,
      sizeUsd: sz,
      cumulativeUsd: cumBid,
      impactBps,
    };
  });

  const asks: DepthLevel[] = sizes.map((sz) => {
    cumAsk += sz;
    const quote = solveSharesForBudget(qYes, qNo, b, 'NO', sz);
    const impactBps = Math.max(4, Math.round(Math.abs(quote.avgPrice - p.no) / Math.max(0.01, p.no) * 10000));
    return {
      priceLabel: `${(quote.avgPrice * 100).toFixed(1)}¢`,
      sizeUsd: sz,
      cumulativeUsd: cumAsk,
      impactBps,
    };
  });

  const netDepthBias = Math.round(50 + (p.yes - 0.5) * 38);
  const bidImbalancePct = Math.max(15, Math.min(85, netDepthBias));
  const pressureVerdict: OrderBookDepthSnapshot['pressureVerdict'] =
    bidImbalancePct >= 56 ? 'Bid Support' : bidImbalancePct <= 44 ? 'Ask Pressure' : 'Balanced';

  return {
    venueLabel,
    midPriceLabel: `YES ${(p.yes * 100).toFixed(1)}¢ / NO ${(p.no * 100).toFixed(1)}¢`,
    spreadBps: Math.max(8, Math.round((bids[0].impactBps + asks[0].impactBps) / 2)),
    bidImbalancePct,
    pressureVerdict,
    bids,
    asks,
    slippage500UsdBps: bids[2].impactBps,
    source: 'LMSR_BOOK',
  };
}

export function buildTokenOrderBookDepth(params: {
  symbol: string;
  score: number;
  buySellSolRatio: number | null;
  liquidityUsd: number;
  marketCapUsd: number;
}): OrderBookDepthSnapshot {
  const { symbol, score, buySellSolRatio, liquidityUsd, marketCapUsd } = params;
  const ratio = buySellSolRatio ?? 1.1;
  const bidImbalancePct = Math.max(
    18,
    Math.min(86, Math.round(42 + (ratio - 1) * 18 + (score - 55) * 0.25))
  );
  const pressureVerdict: OrderBookDepthSnapshot['pressureVerdict'] =
    bidImbalancePct >= 56 ? 'Bid Support' : bidImbalancePct <= 44 ? 'Ask Pressure' : 'Balanced';

  const depthUnit = Math.max(120, Math.round(liquidityUsd * 0.04));
  const sizes = [depthUnit, depthUnit * 2.4, depthUnit * 5.2, depthUnit * 9.5];
  let cumBid = 0;
  let cumAsk = 0;

  const bids: DepthLevel[] = sizes.map((sz, i) => {
    const scaled = Math.round(sz * (bidImbalancePct / 50));
    cumBid += scaled;
    return {
      priceLabel: `-${(0.35 * (i + 1)).toFixed(2)}%`,
      sizeUsd: scaled,
      cumulativeUsd: cumBid,
      impactBps: Math.round((scaled / Math.max(1000, liquidityUsd)) * 10000),
    };
  });

  const asks: DepthLevel[] = sizes.map((sz, i) => {
    const scaled = Math.round(sz * ((100 - bidImbalancePct) / 50));
    cumAsk += scaled;
    return {
      priceLabel: `+${(0.35 * (i + 1)).toFixed(2)}%`,
      sizeUsd: scaled,
      cumulativeUsd: cumAsk,
      impactBps: Math.round((scaled / Math.max(1000, liquidityUsd)) * 10000),
    };
  });

  return {
    venueLabel: `$${symbol} Pool / Curve Order Depth`,
    midPriceLabel: `MC $${(marketCapUsd / 1000).toFixed(1)}K · Liq $${(liquidityUsd / 1000).toFixed(1)}K`,
    spreadBps: Math.max(12, Math.round(42000 / Math.max(1500, liquidityUsd))),
    bidImbalancePct,
    pressureVerdict,
    bids,
    asks,
    slippage500UsdBps: Math.round((500 / Math.max(1500, liquidityUsd)) * 10000),
    source: 'PM_AMM_CURVE',
  };
}
