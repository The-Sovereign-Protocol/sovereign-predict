import { PublicKey } from '@solana/web3.js';
import { MarketAccount, SwapDirection, SWAP_FEE_BPS, decodeName } from '@pm-amm/sdk';
import {
  capitalPhi,
  expectedDailyLvr,
  i80f48ToNumber,
  phi,
  poolValue,
  priceFromReserves,
} from '@pm-amm/sdk/math';

export const PM_AMM_PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
export const PM_AMM_DEVNET_MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
export const PM_AMM_MAINNET_USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
export const PM_AMM_FAUCET_URL = 'https://pm-amm-devnet.vercel.app/api/faucet';
export const PM_AMM_MARKET_DATA_SIZE = 443;

export interface DecodedMarketState {
  publicKey: string;
  marketId: string;
  name: string;
  authority: string;
  startTs: number;
  endTs: number;
  remainingSecs: number;
  isExpired: boolean;
  resolved: boolean;
  winningSide: number; // 0 unresolved, 1 YES, 2 NO
  yesPrice: number; // 0..1
  noPrice: number; // 0..1
  lZero: number;
  lEff: number;
  reserveYesRaw: number;
  reserveNoRaw: number;
  poolValueUsdc: number;
  expectedDailyLvrUsdc: number;
  totalLpShares: number;
  initialPriceBps: number;
}

function findXFromY(yTarget: number, lEff: number): number {
  let lo = -6;
  let hi = 6;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const yMid = lEff * (mid * capitalPhi(mid) + phi(mid));
    if (yMid < yTarget) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) / 2;
  return lEff * (u * capitalPhi(u) + phi(u) - u);
}

function findYFromX(xTarget: number, lEff: number): number {
  let lo = -6;
  let hi = 6;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const xMid = lEff * (mid * capitalPhi(mid) + phi(mid) - mid);
    if (xMid > xTarget) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) / 2;
  return lEff * (u * capitalPhi(u) + phi(u));
}

/**
 * Rescales stored reserves from `lastAccrualTs` to `nowSecs` using dynamic
 * pm-AMM liquidity decay `L_t = L_0 * sqrt(T - t)`.
 */
export function marketState(
  m: MarketAccount,
  nowSecs = Math.floor(Date.now() / 1000)
): {
  lZero: number;
  lEff: number;
  reserveYes: number;
  reserveNo: number;
  price: number;
  remainingSecs: number;
} {
  const lZero = i80f48ToNumber(m.lZero);
  const endTs = m.endTs.toNumber();
  const lastAccrual = m.lastAccrualTs.toNumber();
  const remainingSecs = Math.max(0, endTs - nowSecs);

  const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - lastAccrual, 1));
  const scale = lLast > 0 ? lEff / lLast : 1;

  const reserveYes = i80f48ToNumber(m.reserveYes) * scale;
  const reserveNo = i80f48ToNumber(m.reserveNo) * scale;
  const rawPrice = lEff > 0 ? priceFromReserves(reserveYes, reserveNo, lEff) : 0.5;
  const price = Number.isFinite(rawPrice) ? Math.min(0.999, Math.max(0.001, rawPrice)) : 0.5;

  return { lZero, lEff, reserveYes, reserveNo, price, remainingSecs };
}

export function decodeMarketAccount(
  publicKey: PublicKey,
  m: MarketAccount,
  nowSecs = Math.floor(Date.now() / 1000)
): DecodedMarketState {
  const state = marketState(m, nowSecs);
  const poolValMicro = state.lEff > 0 ? poolValue(state.price, state.lEff) : 0;
  const dailyLvrMicro =
    state.lEff > 0 && state.remainingSecs > 0
      ? expectedDailyLvr(state.price, state.lEff, state.remainingSecs)
      : 0;

  let decodedName = '';
  try {
    decodedName = decodeName(m.name);
  } catch {
    decodedName = `Market #${m.marketId.toString()}`;
  }

  return {
    publicKey: publicKey.toBase58(),
    marketId: m.marketId.toString(),
    name: decodedName || `Market #${m.marketId.toString()}`,
    authority: m.authority.toBase58(),
    startTs: m.startTs.toNumber(),
    endTs: m.endTs.toNumber(),
    remainingSecs: state.remainingSecs,
    isExpired: nowSecs >= m.endTs.toNumber(),
    resolved: m.resolved,
    winningSide: m.winningSide,
    yesPrice: state.price,
    noPrice: 1 - state.price,
    lZero: state.lZero,
    lEff: state.lEff,
    reserveYesRaw: state.reserveYes,
    reserveNoRaw: state.reserveNo,
    poolValueUsdc: poolValMicro / 1e6,
    expectedDailyLvrUsdc: dailyLvrMicro / 1e6,
    totalLpShares: i80f48ToNumber(m.totalLpShares),
    initialPriceBps: m.initialPriceBps,
  };
}

/**
 * Exact off-chain quote across all 6 pm-AMM swap directions, accounting for:
 * 1) Dynamic L_eff accrual up to `nowSecs`
 * 2) 2% (200 bps) protocol+creator fee on the USDC leg (YES<->NO is 0% fee)
 */
export function quoteSwap(
  m: MarketAccount,
  direction: SwapDirection,
  amountInRaw: number,
  nowSecs = Math.floor(Date.now() / 1000)
): { out: number; fee: number; priceAfter: number } {
  if (amountInRaw <= 0) {
    const s = marketState(m, nowSecs);
    return { out: 0, fee: 0, priceAfter: s.price };
  }

  const { lEff, reserveYes: x, reserveNo: y, price } = marketState(m, nowSecs);
  if (lEff <= 0) {
    return { out: 0, fee: 0, priceAfter: price };
  }

  if (direction === 'usdcToYes') {
    const fee = Math.floor((amountInRaw * SWAP_FEE_BPS) / 10_000);
    const net = amountInRaw - fee;
    const yNew = y + net;
    const xNew = findXFromY(yNew, lEff);
    const out = Math.max(0, Math.floor(net + (x - xNew)));
    return { out, fee, priceAfter: priceFromReserves(xNew, yNew, lEff) };
  }

  if (direction === 'usdcToNo') {
    const fee = Math.floor((amountInRaw * SWAP_FEE_BPS) / 10_000);
    const net = amountInRaw - fee;
    const xNew = x + net;
    const yNew = findYFromX(xNew, lEff);
    const out = Math.max(0, Math.floor(net + (y - yNew)));
    return { out, fee, priceAfter: priceFromReserves(xNew, yNew, lEff) };
  }

  if (direction === 'yesToUsdc') {
    let lo = 0;
    let hi = Math.min(amountInRaw, y);
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      const g = y - mid - findYFromX(x + amountInRaw - mid, lEff);
      if (g > 0) lo = mid;
      else hi = mid;
    }
    const grossUsdc = Math.max(0, (lo + hi) / 2);
    const fee = Math.floor((grossUsdc * SWAP_FEE_BPS) / 10_000);
    const out = Math.max(0, Math.floor(grossUsdc - fee));
    const xNew = x + amountInRaw - grossUsdc;
    const yNew = y - grossUsdc;
    return { out, fee, priceAfter: priceFromReserves(xNew, yNew, lEff) };
  }

  if (direction === 'noToUsdc') {
    let lo = 0;
    let hi = Math.min(amountInRaw, x);
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      const g = x - mid - findXFromY(y + amountInRaw - mid, lEff);
      if (g > 0) lo = mid;
      else hi = mid;
    }
    const grossUsdc = Math.max(0, (lo + hi) / 2);
    const fee = Math.floor((grossUsdc * SWAP_FEE_BPS) / 10_000);
    const out = Math.max(0, Math.floor(grossUsdc - fee));
    const yNew = y + amountInRaw - grossUsdc;
    const xNew = x - grossUsdc;
    return { out, fee, priceAfter: priceFromReserves(xNew, yNew, lEff) };
  }

  if (direction === 'yesToNo') {
    const xNew = x + amountInRaw;
    const yNew = findYFromX(xNew, lEff);
    const out = Math.max(0, Math.floor(y - yNew));
    return { out, fee: 0, priceAfter: priceFromReserves(xNew, yNew, lEff) };
  }

  // noToYes
  const yNew = y + amountInRaw;
  const xNew = findXFromY(yNew, lEff);
  const out = Math.max(0, Math.floor(x - xNew));
  return { out, fee: 0, priceAfter: priceFromReserves(xNew, yNew, lEff) };
}

export function minOutput(quote: { out: number }, slippageBps = 150): number {
  if (quote.out <= 0) return 0;
  return Math.max(1, Math.floor((quote.out * (10_000 - slippageBps)) / 10_000));
}
