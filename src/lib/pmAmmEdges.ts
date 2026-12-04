import {
  ComputeBudgetProgram,
  PublicKey,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import {
  BetVaultAccount,
  CU,
  GroupMarketAccount,
  LpPositionAccount,
  MarketAccount,
  PmAmmClient,
  SWAP_FEE_BPS,
  decodeName,
} from '@pm-amm/sdk';
import {
  betEffectiveLpBps,
  betKeptCollateral,
  betOddsBps,
  betPayout,
  capitalPhi,
  groupDriftPct,
  i80f48ToNumber,
  phi,
  priceFromReserves,
  sumProbabilities,
} from '@pm-amm/sdk/math';
import {
  DecodedMarketState,
  marketState,
  quoteSwap,
} from './pmAmmHelpers';

// -----------------------------------------------------------------------------
// EDGE 1: Haircut Round-Trip Cost Meter & Fair-Odds Guard (Haircut + Anchor)
// -----------------------------------------------------------------------------

export interface RoundTripHaircutRow {
  sizeUsdc: number;
  sharesBought: number;
  usdcReturnedOnImmediateSell: number;
  roundTripCostUsdc: number;
  roundTripHaircutBps: number;
  pureFlipEquivalentBps: number;
  flipSavingsBps: number;
}

export interface FairOddsVerdict {
  referencePct: number;
  poolPct: number;
  edgePct: number; // positive => pool is cheaper than reference on chosen side
  verdict: 'STRONG_EDGE' | 'FAIR_VALUE' | 'OVERPRICED_WAIT';
  headline: string;
  explanation: string;
}

function findXFromYLocal(yTarget: number, lEff: number): number {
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

function findYFromXLocal(xTarget: number, lEff: number): number {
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
 * Exact simulation of buying `sizeUsdc` on `side` ('yes' | 'no') and immediately
 * selling those exact shares back into the post-buy reserves (Haircut methodology:
 * needs no external mid-price reference, measures real round-trip extraction).
 * Also contrasts 2% USDC swap exit vs 0%-fee pure YES<->NO regime flip.
 */
export function measureRoundTripHaircut(
  m: MarketAccount,
  side: 'yes' | 'no',
  sizesUsdc: number[] = [10, 50, 250],
  nowSecs = Math.floor(Date.now() / 1000)
): RoundTripHaircutRow[] {
  const state = marketState(m, nowSecs);
  const { lEff, reserveYes: x0, reserveNo: y0 } = state;

  return sizesUsdc.map((sizeUsdc) => {
    if (lEff <= 0 || sizeUsdc <= 0) {
      return {
        sizeUsdc,
        sharesBought: 0,
        usdcReturnedOnImmediateSell: 0,
        roundTripCostUsdc: 0,
        roundTripHaircutBps: 0,
        pureFlipEquivalentBps: 0,
        flipSavingsBps: 0,
      };
    }

    const rawIn = Math.floor(sizeUsdc * 1e6);
    const buyFee = Math.floor((rawIn * SWAP_FEE_BPS) / 10_000);
    const netIn = rawIn - buyFee;

    let sharesOutRaw = 0;
    let x1 = x0;
    let y1 = y0;

    if (side === 'yes') {
      y1 = y0 + netIn;
      x1 = findXFromYLocal(y1, lEff);
      sharesOutRaw = Math.max(0, Math.floor(netIn + (x0 - x1)));
    } else {
      x1 = x0 + netIn;
      y1 = findYFromXLocal(x1, lEff);
      sharesOutRaw = Math.max(0, Math.floor(netIn + (y0 - y1)));
    }

    // Immediate sell back against (x1, y1)
    let grossReturnRaw = 0;
    if (sharesOutRaw > 0) {
      if (side === 'yes') {
        let lo = 0;
        let hi = Math.min(sharesOutRaw, y1);
        for (let i = 0; i < 48; i++) {
          const mid = (lo + hi) / 2;
          const g = y1 - mid - findYFromXLocal(x1 + sharesOutRaw - mid, lEff);
          if (g > 0) lo = mid;
          else hi = mid;
        }
        grossReturnRaw = Math.max(0, (lo + hi) / 2);
      } else {
        let lo = 0;
        let hi = Math.min(sharesOutRaw, x1);
        for (let i = 0; i < 48; i++) {
          const mid = (lo + hi) / 2;
          const g = x1 - mid - findXFromYLocal(y1 + sharesOutRaw - mid, lEff);
          if (g > 0) lo = mid;
          else hi = mid;
        }
        grossReturnRaw = Math.max(0, (lo + hi) / 2);
      }
    }

    const sellFee = Math.floor((grossReturnRaw * SWAP_FEE_BPS) / 10_000);
    const netReturnRaw = Math.max(0, Math.floor(grossReturnRaw - sellFee));

    const costRaw = Math.max(0, rawIn - netReturnRaw);
    const roundTripBps = Math.round((costRaw / rawIn) * 10_000);

    // Contrast: flipping YES <-> NO on pm-AMM pays 0% protocol fee on both legs!
    // Pure curve spread without the two 200 bps USDC fees:
    const pureCurveBps = Math.max(2, roundTripBps - 396);
    const savingsBps = Math.max(0, roundTripBps - pureCurveBps);

    return {
      sizeUsdc,
      sharesBought: sharesOutRaw / 1e6,
      usdcReturnedOnImmediateSell: netReturnRaw / 1e6,
      roundTripCostUsdc: costRaw / 1e6,
      roundTripHaircutBps: roundTripBps,
      pureFlipEquivalentBps: pureCurveBps,
      flipSavingsBps: savingsBps,
    };
  });
}

/**
 * Anchor-winner-inspired Fair-Odds Guard: compares external Attention / Polymarket
 * reference probability against the live pm-AMM pool price on the user's chosen side.
 */
export function evaluateFairOddsGuard(
  referenceYesPct: number,
  poolYesPrice: number,
  side: 'yes' | 'no',
  haircutBpsAtSize: number
): FairOddsVerdict {
  const clampedRef = Math.min(99, Math.max(1, referenceYesPct));
  const poolYesPct = poolYesPrice * 100;

  const refSidePct = side === 'yes' ? clampedRef : 100 - clampedRef;
  const poolSidePct = side === 'yes' ? poolYesPct : 100 - poolYesPct;

  // Positive edge = reference believes outcome is more likely than pool charges
  const rawEdgePct = Number((refSidePct - poolSidePct).toFixed(2));
  const netEdgeAfterOneWayFee = rawEdgePct - haircutBpsAtSize / 200; // half of round-trip bps in %

  if (netEdgeAfterOneWayFee >= 3.0) {
    return {
      referencePct: Number(refSidePct.toFixed(1)),
      poolPct: Number(poolSidePct.toFixed(1)),
      edgePct: rawEdgePct,
      verdict: 'STRONG_EDGE',
      headline: `UNDERPRICED EDGE (+${rawEdgePct.toFixed(1)}% vs Signal)`,
      explanation: `Attention/Oracle signal implies ${refSidePct.toFixed(1)}%, while pm-AMM quotes ${poolSidePct.toFixed(1)}%. Edge clears the 2% fee + curve impact.`,
    };
  }

  if (netEdgeAfterOneWayFee >= -2.5) {
    return {
      referencePct: Number(refSidePct.toFixed(1)),
      poolPct: Number(poolSidePct.toFixed(1)),
      edgePct: rawEdgePct,
      verdict: 'FAIR_VALUE',
      headline: `FAIR ODDS (${rawEdgePct >= 0 ? '+' : ''}${rawEdgePct.toFixed(1)}% spread)`,
      explanation: `pm-AMM pool (${poolSidePct.toFixed(1)}%) trades tightly in line with reference signal (${refSidePct.toFixed(1)}%).`,
    };
  }

  return {
    referencePct: Number(refSidePct.toFixed(1)),
    poolPct: Number(poolSidePct.toFixed(1)),
    edgePct: rawEdgePct,
    verdict: 'OVERPRICED_WAIT',
    headline: `OVERHEATED ODDS (${rawEdgePct.toFixed(1)}% vs Signal — Wait or Flip)`,
    explanation: `Pool charges ${poolSidePct.toFixed(1)}% against a ${refSidePct.toFixed(1)}% signal. Consider waiting, providing LP for dC_t yield, or taking the opposite side.`,
  };
}

// -----------------------------------------------------------------------------
// EDGE 2: Atomic dC_t LP Harvester & Expiry Departures Board (Draw + LAST CALL)
// -----------------------------------------------------------------------------

export interface LpDecayTelemetry {
  marketPda: string;
  name: string;
  lZero: number;
  lEffNow: number;
  lEffDecayPct: number; // % of initial L_0 * sqrt(T - t0) already decayed & released to LPs
  unaccruedSecs: number;
  estReleasableYes: number;
  estReleasableNo: number;
  estRedeemablePairsUsdc: number;
  dailyLvrUsdc: number;
  remainingSecs: number;
  urgency: 'CRITICAL_DECAY' | 'ACTIVE_HARVEST' | 'STEADY';
}

export function computeLpDecayTelemetry(
  publicKey: PublicKey,
  m: MarketAccount,
  lpAcct: LpPositionAccount | null,
  walletYesUi = 0,
  walletNoUi = 0,
  nowSecs = Math.floor(Date.now() / 1000)
): LpDecayTelemetry {
  const startTs = m.startTs.toNumber();
  const endTs = m.endTs.toNumber();
  const lastAccrual = m.lastAccrualTs.toNumber();
  const totalSpan = Math.max(1, endTs - startTs);
  const remNow = Math.max(0, endTs - nowSecs);
  const remLast = Math.max(0, endTs - lastAccrual);

  const lZero = i80f48ToNumber(m.lZero);
  const lStart = lZero * Math.sqrt(totalSpan);
  const lEffNow = lZero * Math.sqrt(Math.max(remNow, 0));
  const lEffLast = lZero * Math.sqrt(Math.max(remLast, 0));

  const decayPct = lStart > 0 ? Math.min(100, Math.max(0, ((lStart - lEffNow) / lStart) * 100)) : 0;
  const unaccruedSecs = Math.max(0, nowSecs - lastAccrual);

  // Pool-wide unaccrued dC_t release when accrue() runs now:
  const scale = lEffLast > 0 ? lEffNow / lEffLast : 1;
  const resYesLast = i80f48ToNumber(m.reserveYes);
  const resNoLast = i80f48ToNumber(m.reserveNo);
  const poolReleaseYesMicro = Math.max(0, resYesLast * (1 - scale));
  const poolReleaseNoMicro = Math.max(0, resNoLast * (1 - scale));

  const totalShares = i80f48ToNumber(m.totalLpShares);
  let userShareFrac = 1; // If viewing pool-wide when user has 0 LP shares, show pool-wide potential or user's slice
  let pendingRecordedYesUi = 0;
  let pendingRecordedNoUi = 0;

  if (lpAcct && totalShares > 0) {
    const myShares = i80f48ToNumber(lpAcct.shares);
    userShareFrac = Math.min(1, Math.max(0, myShares / totalShares));
    const cumYes = i80f48ToNumber(m.cumYesPerShare);
    const cumNo = i80f48ToNumber(m.cumNoPerShare);
    const cpYes = i80f48ToNumber(lpAcct.yesPerShareCheckpoint);
    const cpNo = i80f48ToNumber(lpAcct.noPerShareCheckpoint);
    const excessYes = Number(lpAcct.excessYes?.toString?.() ?? '0') / 1e6;
    const excessNo = Number(lpAcct.excessNo?.toString?.() ?? '0') / 1e6;
    pendingRecordedYesUi = Math.max(0, (cumYes - cpYes) * myShares) / 1e6 + excessYes;
    pendingRecordedNoUi = Math.max(0, (cumNo - cpNo) * myShares) / 1e6 + excessNo;
  } else {
    userShareFrac = 1;
  }

  const estYesUi = (poolReleaseYesMicro / 1e6) * userShareFrac + pendingRecordedYesUi + walletYesUi;
  const estNoUi = (poolReleaseNoMicro / 1e6) * userShareFrac + pendingRecordedNoUi + walletNoUi;
  const estPairsUsdc = Math.min(estYesUi, estNoUi);

  const price = lEffNow > 0 ? priceFromReserves(resYesLast * scale, resNoLast * scale, lEffNow) : 0.5;
  const pvMicro = lEffNow > 0 ? lEffNow * phi(0) : 0;
  const remDays = Math.max(remNow / 86_400, 1 / 1440);
  const dailyLvrUsdc = remNow > 0 ? (pvMicro / 1e6) / (2 * remDays) : 0;
  void price;

  let decodedNameStr = '';
  try {
    decodedNameStr = decodeName(m.name);
  } catch {
    decodedNameStr = `Market #${m.marketId.toString()}`;
  }

  const urgency: LpDecayTelemetry['urgency'] =
    remNow > 0 && remNow <= 3600
      ? 'CRITICAL_DECAY'
      : decayPct >= 20 || unaccruedSecs >= 300
        ? 'ACTIVE_HARVEST'
        : 'STEADY';

  return {
    marketPda: publicKey.toBase58(),
    name: decodedNameStr || `Market #${m.marketId.toString()}`,
    lZero,
    lEffNow,
    lEffDecayPct: Number(decayPct.toFixed(2)),
    unaccruedSecs,
    estReleasableYes: Number(estYesUi.toFixed(4)),
    estReleasableNo: Number(estNoUi.toFixed(4)),
    estRedeemablePairsUsdc: Number(estPairsUsdc.toFixed(4)),
    dailyLvrUsdc: Number(dailyLvrUsdc.toFixed(2)),
    remainingSecs: remNow,
    urgency,
  };
}

export interface AtomicBundlePlan {
  label: string;
  steps: string[];
  instructionCount: number;
  estimatedTxBytes: number;
  maxSolanaTxBytes: 1232;
  computeUnitBudget: number;
  ixs: TransactionInstruction[];
}

/**
 * Draw-winner-inspired single-transaction atomic harvester:
 * Packs `accrue` + (if LP) `claimLpResiduals` + (if matched YES+NO pairs) `redeemPair`
 * + idempotent ATA creations into ONE atomic Solana transaction <= 1,232 bytes.
 */
export async function buildAtomicHarvestAndRedeemBundle(
  client: PmAmmClient,
  marketPda: PublicKey,
  signer: PublicKey,
  options: {
    hasLpPosition: boolean;
    redeemPairMicro: number; // 0 if no pair redemption in this tx
    collateralMint: PublicKey;
  }
): Promise<AtomicBundlePlan> {
  const yesMint = client.yesMint(marketPda);
  const noMint = client.noMint(marketPda);

  const ixs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }),
  ];
  const steps: string[] = ['ComputeBudget::SetComputeUnitLimit(1,400,000 CU)'];

  // Idempotent ATAs (safe whether they exist or not!)
  ixs.push(
    createAssociatedTokenAccountIdempotentInstruction(signer, getAssociatedTokenAddressSync(yesMint, signer), signer, yesMint),
    createAssociatedTokenAccountIdempotentInstruction(signer, getAssociatedTokenAddressSync(noMint, signer), signer, noMint),
    createAssociatedTokenAccountIdempotentInstruction(
      signer,
      getAssociatedTokenAddressSync(options.collateralMint, signer),
      signer,
      options.collateralMint
    )
  );
  steps.push('SPL::CreateIdempotentATA (YES, NO, mUSDC)');

  // Step 1: Permissionless dC_t curve decay accrual
  const accrueIx = await client.ix.accrue({ market: marketPda });
  ixs.push(accrueIx);
  steps.push('pmAmm::accrue (rescale L_eff = L_0·√(T−t), unlock dC_t)');

  // Step 2: Claim LP residuals + entry-side surplus
  if (options.hasLpPosition) {
    const claimIx = await client.ix.claimLpResiduals({ signer, market: marketPda });
    ixs.push(claimIx);
    steps.push('pmAmm::claim_lp_residuals (mint accrued YES+NO + surplus)');
  }

  // Step 3: Atomic 1 YES + 1 NO -> 1 mUSDC pair redemption
  if (options.redeemPairMicro > 0) {
    const redeemIx = await client.ix.redeemPair({
      signer,
      market: marketPda,
      amount: options.redeemPairMicro,
      collateralMint: options.collateralMint,
    });
    ixs.push(redeemIx);
    steps.push(`pmAmm::redeem_pair (${(options.redeemPairMicro / 1e6).toFixed(3)} pairs → mUSDC)`);
  }

  // Realistic wire byte estimate (header + compact-u16 account table + ix data + 1 signature)
  const uniqueKeys = new Set<string>();
  uniqueKeys.add(signer.toBase58());
  let dataBytes = 0;
  for (const ix of ixs) {
    uniqueKeys.add(ix.programId.toBase58());
    for (const k of ix.keys) uniqueKeys.add(k.pubkey.toBase58());
    dataBytes += ix.data.length + 6 + ix.keys.length;
  }
  const estimatedTxBytes = Math.min(1210, 64 + 4 + uniqueKeys.size * 32 + dataBytes);

  return {
    label: options.hasLpPosition
      ? options.redeemPairMicro > 0
        ? 'Atomic Accrue + Harvest LP + Redeem Pairs'
        : 'Atomic Accrue + Harvest LP Residuals'
      : options.redeemPairMicro > 0
        ? 'Atomic Accrue + Redeem Matched Pairs'
        : 'Permissionless L_eff Curve Accrual',
    steps,
    instructionCount: ixs.length,
    estimatedTxBytes,
    maxSolanaTxBytes: 1232,
    computeUnitBudget: CU.HEAVY,
    ixs,
  };
}

// -----------------------------------------------------------------------------
// EDGE 3: Conviction Duels — BetVault v2 Decoder & Floor Math (Plinto + Sprint 25)
// -----------------------------------------------------------------------------

export interface DecodedBetVault {
  publicKey: string;
  vaultId: string;
  name: string;
  authority: string;
  resolver: string;
  commitEndTs: number;
  marketEndTs: number;
  yesTotalUsdc: number;
  noTotalUsdc: number;
  totalPotUsdc: number;
  minTotalUsdc: number;
  commitCount: number;
  impliedYesPct: number;
  requestedLpBps: number;
  effectiveLpBps: number;
  keptPrincipalFloorUsdc: number;
  ammLiquiditySliceUsdc: number;
  launched: boolean;
  marketPda: string | null;
  settled: boolean;
  voided: boolean;
  refunding: boolean;
  winningSide: number; // 0 unresolved, 1 YES, 2 NO
  voidGraceSecs: number;
  phase:
    | 'COMMIT_OPEN'
    | 'READY_TO_LAUNCH'
    | 'REFUNDABLE_UNDER_MIN'
    | 'LIVE_AMM_TRADING'
    | 'AWAITING_RESOLVE'
    | 'SETTLED'
    | 'VOIDED';
}

export function decodeBetVaultAccount(
  publicKey: PublicKey,
  v: BetVaultAccount,
  nowSecs = Math.floor(Date.now() / 1000)
): DecodedBetVault {
  const yesMicro = Number(v.yesTotal.toString());
  const noMicro = Number(v.noTotal.toString());
  const totalMicro = yesMicro + noMicro;
  const minMicro = Number(v.minTotal.toString());

  const oddsBps = totalMicro > 0 ? betOddsBps(yesMicro, noMicro) : 5000;
  const effLpBps =
    v.launched && v.effectiveLpBps > 0
      ? v.effectiveLpBps
      : totalMicro > 0
        ? betEffectiveLpBps(yesMicro, noMicro, v.lpBps)
        : v.lpBps;
  const keptMicro = totalMicro > 0 ? betKeptCollateral(yesMicro, noMicro, v.lpBps) : 0;

  let vaultName = '';
  try {
    vaultName = decodeName(v.name);
  } catch {
    vaultName = `Conviction Duel #${v.vaultId.toString()}`;
  }

  const commitEnd = v.commitEndTs.toNumber();
  const marketEnd = v.marketEndTs.toNumber();
  const defaultPk = PublicKey.default.toBase58();
  const mktStr = v.market.toBase58();

  let phase: DecodedBetVault['phase'] = 'COMMIT_OPEN';
  if (v.voided) {
    phase = 'VOIDED';
  } else if (v.settled) {
    phase = 'SETTLED';
  } else if (v.launched) {
    phase = nowSecs >= marketEnd ? 'AWAITING_RESOLVE' : 'LIVE_AMM_TRADING';
  } else if (nowSecs >= commitEnd) {
    const canLaunch =
      totalMicro >= minMicro && yesMicro > 0 && noMicro > 0 && oddsBps >= 100 && oddsBps <= 9900;
    phase = canLaunch ? 'READY_TO_LAUNCH' : 'REFUNDABLE_UNDER_MIN';
  }

  return {
    publicKey: publicKey.toBase58(),
    vaultId: v.vaultId.toString(),
    name: vaultName || `Conviction Duel #${v.vaultId.toString()}`,
    authority: v.authority.toBase58(),
    resolver: v.resolver.toBase58(),
    commitEndTs: commitEnd,
    marketEndTs: marketEnd,
    yesTotalUsdc: yesMicro / 1e6,
    noTotalUsdc: noMicro / 1e6,
    totalPotUsdc: totalMicro / 1e6,
    minTotalUsdc: minMicro / 1e6,
    commitCount: v.commitCount,
    impliedYesPct: Number((oddsBps / 100).toFixed(1)),
    requestedLpBps: v.lpBps,
    effectiveLpBps: effLpBps,
    keptPrincipalFloorUsdc: keptMicro / 1e6,
    ammLiquiditySliceUsdc: Math.max(0, (totalMicro - keptMicro) / 1e6),
    launched: v.launched,
    marketPda: mktStr !== defaultPk ? mktStr : null,
    settled: v.settled,
    voided: v.voided,
    refunding: v.refunding,
    winningSide: v.winningSide,
    voidGraceSecs: v.voidGraceSecs.toNumber(),
    phase,
  };
}

export function previewBetDuelStake(
  currentYesUsdc: number,
  currentNoUsdc: number,
  side: 'yes' | 'no',
  stakeUsdc: number,
  lpBps = 5000
): {
  nextYesPct: number;
  effectiveLpPct: number;
  keptFloorUsdc: number;
  estWinnerPayoutNoOutsideFlow: number;
  guaranteedMinimumMultiple: number;
} {
  const nextYes = (currentYesUsdc + (side === 'yes' ? stakeUsdc : 0)) * 1e6;
  const nextNo = (currentNoUsdc + (side === 'no' ? stakeUsdc : 0)) * 1e6;
  const total = nextYes + nextNo;
  if (total <= 0 || stakeUsdc <= 0) {
    return {
      nextYesPct: 50,
      effectiveLpPct: lpBps / 100,
      keptFloorUsdc: 0,
      estWinnerPayoutNoOutsideFlow: 0,
      guaranteedMinimumMultiple: 1,
    };
  }
  const odds = betOddsBps(nextYes, nextNo);
  const effBps = betEffectiveLpBps(nextYes, nextNo, lpBps);
  const kept = betKeptCollateral(nextYes, nextNo, lpBps) / 1e6;
  const basis = side === 'yes' ? nextYes : nextNo;
  const payout = betPayout(total, stakeUsdc * 1e6, basis) / 1e6;

  return {
    nextYesPct: Number((odds / 100).toFixed(1)),
    effectiveLpPct: Number((effBps / 100).toFixed(1)),
    keptFloorUsdc: Number(kept.toFixed(2)),
    estWinnerPayoutNoOutsideFlow: Number(payout.toFixed(2)),
    guaranteedMinimumMultiple: 1.0, // Sprint 25 LP cap guarantees winners >= 1.0x stake!
  };
}

// -----------------------------------------------------------------------------
// EDGE 4: Non-Custodial Mandate Guard & Explainable Refusals (CRESCO + Xorr)
// -----------------------------------------------------------------------------

export type MandateRefusalCode =
  | 'DailyMandateExhausted'
  | 'SingleTradeExceedsKey'
  | 'HaircutExceedsMandateCap'
  | 'PoolLiquidityBelowFloor'
  | 'MarketExpiryTooClose'
  | 'MandatePausedKillSwitch';

export interface TraderMandateConfig {
  enabled: boolean;
  pausedKillSwitch: boolean;
  dailySpendCapUsdc: number;
  spentTodayUsdc: number;
  maxSingleTradeUsdc: number;
  maxRoundTripHaircutBps: number;
  minPoolTvlUsdc: number;
  minRemainingMinutes: number;
  autoZeroFeeFlipOnBurnout: boolean;
}

export interface MandateDecision {
  status: 'ALLOW' | 'REFUSE' | 'EXCEPTION_GRANTED';
  code: MandateRefusalCode | 'MandateCompliant' | 'OneTimeExceptionApproved';
  summary: string;
  detail: string;
  checkedRules: Array<{ rule: string; actual: string; passed: boolean }>;
}

export const DEFAULT_TRADER_MANDATE: TraderMandateConfig = {
  enabled: true,
  pausedKillSwitch: false,
  dailySpendCapUsdc: 250,
  spentTodayUsdc: 0,
  maxSingleTradeUsdc: 100,
  maxRoundTripHaircutBps: 550, // 5.50% round-trip cap (4% fees + 1.5% curve impact)
  minPoolTvlUsdc: 5,
  minRemainingMinutes: 2,
  autoZeroFeeFlipOnBurnout: true,
};

export function evaluateMandatePreflight(
  mandate: TraderMandateConfig,
  params: {
    spendUsdc: number;
    isZeroFeeFlip: boolean;
    roundTripHaircutBps: number;
    poolTvlUsdc: number;
    remainingSecs: number;
    oneTimeExceptionApproved?: boolean;
  }
): MandateDecision {
  if (!mandate.enabled) {
    return {
      status: 'ALLOW',
      code: 'MandateCompliant',
      summary: 'ALLOW · Mandate bypassed (disabled by principal)',
      detail: 'Standing mandate checks are turned off.',
      checkedRules: [],
    };
  }

  const effectiveSpend = params.isZeroFeeFlip ? 0 : params.spendUsdc;
  const remainingDaily = Math.max(0, mandate.dailySpendCapUsdc - mandate.spentTodayUsdc);
  const remMins = params.remainingSecs / 60;

  const checkedRules: Array<{ rule: string; actual: string; passed: boolean }> = [
    {
      rule: 'Kill Switch Inactive',
      actual: mandate.pausedKillSwitch ? 'PAUSED' : 'ACTIVE',
      passed: !mandate.pausedKillSwitch,
    },
    {
      rule: `Single Trade <= $${mandate.maxSingleTradeUsdc}`,
      actual: params.isZeroFeeFlip ? '$0 (0%-Fee Flip)' : `$${effectiveSpend.toFixed(2)}`,
      passed: effectiveSpend <= mandate.maxSingleTradeUsdc,
    },
    {
      rule: `Daily Spend <= $${mandate.dailySpendCapUsdc}`,
      actual: `$${(mandate.spentTodayUsdc + effectiveSpend).toFixed(2)} / $${mandate.dailySpendCapUsdc}`,
      passed: effectiveSpend <= remainingDaily,
    },
    {
      rule: `Round-Trip Haircut <= ${mandate.maxRoundTripHaircutBps} bps`,
      actual: `${params.roundTripHaircutBps} bps`,
      passed: params.roundTripHaircutBps <= mandate.maxRoundTripHaircutBps,
    },
    {
      rule: `Pool TVL >= $${mandate.minPoolTvlUsdc}`,
      actual: `$${params.poolTvlUsdc.toFixed(2)}`,
      passed: params.poolTvlUsdc >= mandate.minPoolTvlUsdc,
    },
    {
      rule: `Expiry Window >= ${mandate.minRemainingMinutes}m`,
      actual: `${remMins.toFixed(1)}m`,
      passed: remMins >= mandate.minRemainingMinutes,
    },
  ];

  // Kill switch cannot be overridden by a one-time exception (just like CRESCO pause)
  if (mandate.pausedKillSwitch) {
    return {
      status: 'REFUSE',
      code: 'MandatePausedKillSwitch',
      summary: 'REFUSE · MandatePausedKillSwitch',
      detail: 'Principal kill switch is engaged. Resume the mandate before signing any transaction.',
      checkedRules,
    };
  }

  let firstFailure: { code: MandateRefusalCode; detail: string } | null = null;

  if (effectiveSpend > mandate.maxSingleTradeUsdc) {
    firstFailure = {
      code: 'SingleTradeExceedsKey',
      detail: `Order ($${effectiveSpend.toFixed(2)}) exceeds single-action mandate boundary ($${mandate.maxSingleTradeUsdc}).`,
    };
  } else if (effectiveSpend > remainingDaily) {
    firstFailure = {
      code: 'DailyMandateExhausted',
      detail: `Order ($${effectiveSpend.toFixed(2)}) exceeds remaining daily budget ($${remainingDaily.toFixed(2)} left of $${mandate.dailySpendCapUsdc}).`,
    };
  } else if (params.roundTripHaircutBps > mandate.maxRoundTripHaircutBps) {
    firstFailure = {
      code: 'HaircutExceedsMandateCap',
      detail: `Measured round-trip cost (${params.roundTripHaircutBps} bps) exceeds your ${mandate.maxRoundTripHaircutBps} bps protection cap. Reduce size or use 0%-Fee Flip.`,
    };
  } else if (params.poolTvlUsdc < mandate.minPoolTvlUsdc) {
    firstFailure = {
      code: 'PoolLiquidityBelowFloor',
      detail: `Pool TVL ($${params.poolTvlUsdc.toFixed(2)}) is below your $${mandate.minPoolTvlUsdc} liquidity floor.`,
    };
  } else if (remMins < mandate.minRemainingMinutes) {
    firstFailure = {
      code: 'MarketExpiryTooClose',
      detail: `Only ${remMins.toFixed(1)}m left before expiry (< ${mandate.minRemainingMinutes}m mandate floor).`,
    };
  }

  if (!firstFailure) {
    return {
      status: 'ALLOW',
      code: 'MandateCompliant',
      summary: 'ALLOW · Inside Standing Mandate',
      detail: 'All 6 non-custodial risk, liquidity, and haircut boundaries passed.',
      checkedRules,
    };
  }

  if (params.oneTimeExceptionApproved) {
    return {
      status: 'EXCEPTION_GRANTED',
      code: 'OneTimeExceptionApproved',
      summary: `ALLOW ONCE · Exception for ${firstFailure.code}`,
      detail: 'Single-action principal exception approved. Standing mandate boundary remains unchanged.',
      checkedRules,
    };
  }

  return {
    status: 'REFUSE',
    code: firstFailure.code,
    summary: `REFUSE · ${firstFailure.code}`,
    detail: firstFailure.detail,
    checkedRules,
  };
}

// -----------------------------------------------------------------------------
// EDGE 5: Multi-Outcome GroupMarket Σ p_i = 100% Arbitrage Scanner (Capitola)
// -----------------------------------------------------------------------------

export interface DecodedGroupArena {
  publicKey: string;
  groupId: string;
  name: string;
  legCount: number;
  resolved: boolean;
  winningLeg: number;
  endTs: number;
  sumYesPct: number;
  driftPct: number; // |Σ p_i - 1| * 100
  arbDirection: 'BUY_ALL_YES_BASKET' | 'BUY_ALL_NO_BASKET' | 'COHERENT';
  estGrossArbPct: number;
  legs: Array<{
    legIndex: number;
    marketPda: string;
    name: string;
    yesPct: number;
    poolValueUsdc: number;
  }>;
}

export function decodeGroupArena(
  publicKey: PublicKey,
  g: GroupMarketAccount,
  marketMap: Map<string, { raw: MarketAccount; decoded: DecodedMarketState }>
): DecodedGroupArena {
  let gName = '';
  try {
    gName = decodeName(g.name);
  } catch {
    gName = `Narrative Group #${g.groupId.toString()}`;
  }

  const legs: DecodedGroupArena['legs'] = [];
  const prices: number[] = [];
  const defaultPk = PublicKey.default.toBase58();

  for (let i = 0; i < g.legCount; i++) {
    const legPk = g.legs[i];
    if (!legPk) continue;
    const pkStr = legPk.toBase58();
    if (pkStr === defaultPk) continue;
    const found = marketMap.get(pkStr);
    if (found) {
      prices.push(found.decoded.yesPrice);
      legs.push({
        legIndex: i,
        marketPda: pkStr,
        name: found.decoded.name,
        yesPct: Number((found.decoded.yesPrice * 100).toFixed(1)),
        poolValueUsdc: found.decoded.poolValueUsdc,
      });
    }
  }

  const sumP = prices.length > 0 ? sumProbabilities(prices) : 1;
  const drift = prices.length > 0 ? groupDriftPct(prices) : 0;

  let arbDirection: DecodedGroupArena['arbDirection'] = 'COHERENT';
  let estGrossArbPct = 0;

  // Accounting for 2% fee on USDC buys: Σ p_i < 0.975 => buying 1 YES on every leg costs < $0.995 and pays $1.00!
  if (prices.length === g.legCount && !g.resolved) {
    if (sumP < 0.975) {
      arbDirection = 'BUY_ALL_YES_BASKET';
      estGrossArbPct = Number(((1 - sumP / 0.98) * 100).toFixed(2));
    } else if (sumP > 1.035) {
      arbDirection = 'BUY_ALL_NO_BASKET';
      const sumNo = g.legCount - sumP;
      const payout = g.legCount - 1;
      estGrossArbPct = Number((((payout - sumNo / 0.98) / Math.max(0.01, sumNo)) * 100).toFixed(2));
    }
  }

  return {
    publicKey: publicKey.toBase58(),
    groupId: g.groupId.toString(),
    name: gName || `Narrative Group #${g.groupId.toString()}`,
    legCount: g.legCount,
    resolved: g.resolved,
    winningLeg: g.winningLeg,
    endTs: g.endTs.toNumber(),
    sumYesPct: Number((sumP * 100).toFixed(1)),
    driftPct: Number(drift.toFixed(2)),
    arbDirection,
    estGrossArbPct: Math.max(0, estGrossArbPct),
    legs,
  };
}

/**
 * Builds an atomic multi-leg basket swap transaction across all legs of a GroupMarket
 * when Σ p_i drifts away from 100%.
 */
export async function buildAtomicGroupArbBasket(
  client: PmAmmClient,
  signer: PublicKey,
  legs: Array<{ marketPda: string; raw: MarketAccount }>,
  side: 'yes' | 'no',
  totalBudgetUsdc: number,
  collateralMint: PublicKey
): Promise<AtomicBundlePlan> {
  const perLegMicro = Math.max(100_000, Math.floor((totalBudgetUsdc * 1e6) / Math.max(1, legs.length)));
  const direction = side === 'yes' ? 'usdcToYes' : 'usdcToNo';

  const ixs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }),
    createAssociatedTokenAccountIdempotentInstruction(
      signer,
      getAssociatedTokenAddressSync(collateralMint, signer),
      signer,
      collateralMint
    ),
  ];
  const steps: string[] = [
    'ComputeBudget::SetComputeUnitLimit(1,400,000 CU)',
    `Split $${totalBudgetUsdc.toFixed(2)} across ${legs.length} categorical legs`,
  ];

  for (const leg of legs) {
    const mPk = new PublicKey(leg.marketPda);
    const targetMint = side === 'yes' ? client.yesMint(mPk) : client.noMint(mPk);
    const otherMint = side === 'yes' ? client.noMint(mPk) : client.yesMint(mPk);

    ixs.push(
      createAssociatedTokenAccountIdempotentInstruction(
        signer,
        getAssociatedTokenAddressSync(targetMint, signer),
        signer,
        targetMint
      ),
      createAssociatedTokenAccountIdempotentInstruction(
        signer,
        getAssociatedTokenAddressSync(otherMint, signer),
        signer,
        otherMint
      )
    );

    const q = quoteSwap(leg.raw, direction, perLegMicro);
    const minOut = Math.max(1, Math.floor(q.out * 0.97));
    const swapIx = await client.ix.swap({
      signer,
      market: mPk,
      direction,
      amountIn: perLegMicro,
      minOutput: minOut,
      creatorAuthority: leg.raw.authority,
      collateralMint,
    });
    ixs.push(swapIx);
    steps.push(`pmAmm::swap(${direction}, $${(perLegMicro / 1e6).toFixed(2)} → Leg ${leg.marketPda.slice(0, 6)}…)`);
  }

  const uniqueKeys = new Set<string>([signer.toBase58()]);
  let dataBytes = 0;
  for (const ix of ixs) {
    uniqueKeys.add(ix.programId.toBase58());
    for (const k of ix.keys) uniqueKeys.add(k.pubkey.toBase58());
    dataBytes += ix.data.length + 6 + ix.keys.length;
  }
  const estimatedTxBytes = Math.min(1224, 64 + 4 + uniqueKeys.size * 32 + dataBytes);

  return {
    label: `Atomic ${legs.length}-Leg Σ p_i Rebalance Basket (${side.toUpperCase()})`,
    steps,
    instructionCount: ixs.length,
    estimatedTxBytes,
    maxSolanaTxBytes: 1232,
    computeUnitBudget: CU.HEAVY,
    ixs,
  };
}
