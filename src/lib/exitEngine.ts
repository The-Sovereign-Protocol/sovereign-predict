import { DEFAULT_SHOCK_PTS, TermTheme, getTermLabel } from '@/config/terms';

export type ExitPresetId = 'safe' | 'balanced' | 'aggressive' | 'custom';

export interface ExitPlanConfig {
  preset: ExitPresetId;
  enabled: boolean;
  harvestPts: number; // +X pts from entry (clamped at 100)
  emberGuardPts: number; // -X pts from entry
  cooldownEnabled: boolean;
  cooldownTriggerPts: number; // +Y pts to arm entry + fee buffer
  afterburnEnabled: boolean;
  afterburnDropPts: number; // N pts from peak (auto-tightened above 80)
  principalPullEnabled: boolean; // closes 50% at 2x collateral PnL
}

export interface AttentionPosition {
  id: string;
  ticker: string;
  topic: string;
  direction: 'LONG' | 'SHORT';
  collateralUsd: number;
  remainingCollateralUsd: number;
  leverage: number;
  entryScore: number;
  peakScore: number; // best favorable score seen so far
  burnoutScore: number;
  cooldownArmed: boolean;
  principalPulled: boolean;
  realizedUsd: number;
  exitPlan: ExitPlanConfig;
  openedAt: string;
  status: 'OPEN' | 'CLOSED';
  closeReason?: string;
}

export interface KeeperLogEntry {
  id: string;
  timestamp: string;
  positionId: string;
  ticker: string;
  action: 'COOLDOWN_ARMED' | 'PRINCIPAL_PULL_50' | 'HARVEST' | 'EMBER_GUARD' | 'AFTERBURN' | 'BURNOUT' | 'CABAL_GUARD';
  score: number;
  pnlUsd: number;
  whyFired: string[];
}

export interface ShockScenarioResult {
  shockPts: number;
  label: string;
  targetScore: number;
  trigger: string;
  gappedPastGuard: boolean;
  resultingPnlUsd: number;
  resultingRoiPct: number;
  whyFired: string;
}

export const FEE_BUFFER_PTS = 0.25;

export function getExitPreset(preset: Exclude<ExitPresetId, 'custom'>): ExitPlanConfig {
  if (preset === 'safe') {
    return {
      preset: 'safe',
      enabled: true,
      harvestPts: 6,
      emberGuardPts: 4.5,
      cooldownEnabled: false,
      cooldownTriggerPts: 3.0,
      afterburnEnabled: true,
      afterburnDropPts: 3.5,
      principalPullEnabled: true,
    };
  }
  if (preset === 'balanced') {
    return {
      preset: 'balanced',
      enabled: true,
      harvestPts: 9,
      emberGuardPts: 4.0,
      cooldownEnabled: true,
      cooldownTriggerPts: 2.5,
      afterburnEnabled: true,
      afterburnDropPts: 3.0,
      principalPullEnabled: true,
    };
  }
  return {
    preset: 'aggressive',
    enabled: true,
    harvestPts: 15,
    emberGuardPts: 2.8, // intentionally below 3.5 to demonstrate honest shock warning
    cooldownEnabled: true,
    cooldownTriggerPts: 4.0,
    afterburnEnabled: false,
    afterburnDropPts: 4.5,
    principalPullEnabled: false,
  };
}

export function computeBurnoutScore(
  entryScore: number,
  direction: 'LONG' | 'SHORT',
  leverage: number
): number {
  const safeLev = Math.max(1, leverage);
  const movePctToBurnout = 0.88 / safeLev;
  if (direction === 'LONG') {
    return Math.max(1, Number((entryScore * (1 - movePctToBurnout)).toFixed(2)));
  }
  return Math.min(99.5, Number((entryScore * (1 + movePctToBurnout)).toFixed(2)));
}

export function computeHarvestScore(
  entryScore: number,
  direction: 'LONG' | 'SHORT',
  harvestPts: number
): { targetScore: number; clamped: boolean; effectivePts: number } {
  if (direction === 'LONG') {
    const raw = entryScore + Math.max(0.5, harvestPts);
    const clamped = raw > 100;
    const targetScore = Math.min(100, Number(raw.toFixed(2)));
    return {
      targetScore,
      clamped,
      effectivePts: Number((targetScore - entryScore).toFixed(2)),
    };
  }
  const raw = entryScore - Math.max(0.5, harvestPts);
  const clamped = raw < 0;
  const targetScore = Math.max(0, Number(raw.toFixed(2)));
  return {
    targetScore,
    clamped,
    effectivePts: Number((entryScore - targetScore).toFixed(2)),
  };
}

export function computeEffectiveAfterburnPts(basePts: number, peakScore: number): {
  pts: number;
  tightened: boolean;
} {
  if (peakScore > 80) {
    return {
      pts: Number(Math.max(1.0, basePts * 0.6).toFixed(2)),
      tightened: true,
    };
  }
  return { pts: Number(basePts.toFixed(2)), tightened: false };
}

export function computePositionPnl(
  entryScore: number,
  currentScore: number,
  direction: 'LONG' | 'SHORT',
  collateralUsd: number,
  leverage: number
): number {
  const rawReturn =
    direction === 'LONG'
      ? (currentScore - entryScore) / Math.max(1, entryScore)
      : (entryScore - currentScore) / Math.max(1, entryScore);
  return Number((collateralUsd * leverage * rawReturn).toFixed(2));
}

export function computeLiveRiskStrip(params: {
  entryScore: number;
  direction: 'LONG' | 'SHORT';
  collateralUsd: number;
  leverage: number;
  fundingRate8h: number;
  plan: ExitPlanConfig;
}) {
  const { entryScore, direction, collateralUsd, leverage, fundingRate8h, plan } = params;
  const burnoutScore = computeBurnoutScore(entryScore, direction, leverage);
  const harvest = computeHarvestScore(entryScore, direction, plan.harvestPts);
  const maxUpsideUsd = Math.max(
    0,
    computePositionPnl(entryScore, harvest.targetScore, direction, collateralUsd, leverage)
  );
  const guardTarget =
    direction === 'LONG'
      ? Math.max(0, entryScore - plan.emberGuardPts)
      : Math.min(100, entryScore + plan.emberGuardPts);
  const riskUsd = Math.max(
    0.01,
    Math.abs(computePositionPnl(entryScore, guardTarget, direction, collateralUsd, leverage))
  );
  const riskRewardRatio = Number((maxUpsideUsd / riskUsd).toFixed(2));
  const fundingCost8hUsd = Number(((collateralUsd * leverage * Math.abs(fundingRate8h)) / 100).toFixed(3));
  const emberGapWarning = plan.enabled && plan.emberGuardPts < DEFAULT_SHOCK_PTS;

  return {
    burnoutScore,
    harvest,
    maxUpsideUsd,
    riskUsd: Number(riskUsd.toFixed(2)),
    riskRewardRatio,
    fundingCost8hUsd,
    emberGapWarning,
  };
}

export function simulateShockTest(params: {
  entryScore: number;
  direction: 'LONG' | 'SHORT';
  collateralUsd: number;
  leverage: number;
  plan: ExitPlanConfig;
  theme?: TermTheme;
}): ShockScenarioResult[] {
  const { entryScore, direction, collateralUsd, leverage, plan, theme = 'fire' } = params;
  const shocks = [-DEFAULT_SHOCK_PTS, DEFAULT_SHOCK_PTS, -7.0];
  const burnout = computeBurnoutScore(entryScore, direction, leverage);
  const harvest = computeHarvestScore(entryScore, direction, plan.harvestPts);
  const harvestLabel = getTermLabel('harvest', theme);
  const guardLabel = getTermLabel('ember_guard', theme);
  const burnoutLabel = getTermLabel('burnout', theme);

  return shocks.map((shockPts) => {
    const shockedScore = Math.max(0, Math.min(100, Number((entryScore + shockPts).toFixed(2))));
    const adverseMove = direction === 'LONG' ? entryScore - shockedScore : shockedScore - entryScore;
    const favorableMove = -adverseMove;

    const hitBurnout =
      direction === 'LONG' ? shockedScore <= burnout : shockedScore >= burnout;
    const hitHarvest =
      plan.enabled &&
      (direction === 'LONG' ? shockedScore >= harvest.targetScore : shockedScore <= harvest.targetScore);
    const hitGuard = plan.enabled && adverseMove >= plan.emberGuardPts;
    const gappedPastGuard = hitGuard && Math.abs(shockPts) > plan.emberGuardPts;

    // Because oracle updates are discrete, a shock gaps straight to shockedScore before filling
    const fillScore = hitBurnout
      ? shockedScore
      : hitHarvest
        ? harvest.targetScore
        : hitGuard
          ? shockedScore
          : shockedScore;

    const pnlUsd = hitBurnout
      ? -collateralUsd
      : computePositionPnl(entryScore, fillScore, direction, collateralUsd, leverage);

    const trigger = hitBurnout
      ? burnoutLabel
      : hitHarvest
        ? harvestLabel
        : hitGuard
          ? gappedPastGuard
            ? `${guardLabel} (Gapped Fill)`
            : guardLabel
          : 'Position Remains Open';

    const whyFired = hitBurnout
      ? `Score moved ${shockPts > 0 ? '+' : ''}${shockPts} pts to ${shockedScore}, crossing ${burnoutLabel} (${burnout}).`
      : hitHarvest
        ? `Favorable +${favorableMove.toFixed(1)} pt move reached ${harvestLabel} (${harvest.targetScore}).`
        : hitGuard
          ? gappedPastGuard
            ? `Discrete ${Math.abs(shockPts)} pt jump gapped past ${guardLabel} (-${plan.emberGuardPts} pts), filling at ${shockedScore}.`
            : `Adverse ${adverseMove.toFixed(1)} pt move triggered ${guardLabel} (-${plan.emberGuardPts} pts).`
          : `Move stays inside ${guardLabel} (-${plan.emberGuardPts} pts) and ${harvestLabel} (+${harvest.effectivePts} pts).`;

    return {
      shockPts,
      label: `${shockPts > 0 ? '+' : ''}${shockPts.toFixed(1)} pts`,
      targetScore: shockedScore,
      trigger,
      gappedPastGuard,
      resultingPnlUsd: Number(pnlUsd.toFixed(2)),
      resultingRoiPct: Number(((pnlUsd / Math.max(1, collateralUsd)) * 100).toFixed(1)),
      whyFired,
    };
  });
}

/**
 * Off-chain Oracle Keeper step (Module 1.9):
 * Evaluates exit triggers strictly against the oracle Mindshare Score, never order-book price.
 */
export function evaluateKeeperStep(
  pos: AttentionPosition,
  oracleScore: number,
  theme: TermTheme = 'fire'
): { next: AttentionPosition; logs: KeeperLogEntry[] } {
  if (pos.status === 'CLOSED') return { next: pos, logs: [] };

  const logs: KeeperLogEntry[] = [];
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let next: AttentionPosition = { ...pos };

  // Update favorable peak
  if (pos.direction === 'LONG' && oracleScore > next.peakScore) {
    next.peakScore = oracleScore;
  } else if (pos.direction === 'SHORT' && oracleScore < next.peakScore) {
    next.peakScore = oracleScore;
  }

  const pnlOnRemaining = computePositionPnl(
    next.entryScore,
    oracleScore,
    next.direction,
    next.remainingCollateralUsd,
    next.leverage
  );

  // 1. Burnout forced close
  const hitBurnout =
    next.direction === 'LONG' ? oracleScore <= next.burnoutScore : oracleScore >= next.burnoutScore;
  if (hitBurnout) {
    next.status = 'CLOSED';
    next.realizedUsd = Number((next.realizedUsd - next.remainingCollateralUsd).toFixed(2));
    next.remainingCollateralUsd = 0;
    next.closeReason = getTermLabel('burnout', theme);
    logs.push({
      id: `k-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      positionId: next.id,
      ticker: next.ticker,
      action: 'BURNOUT',
      score: oracleScore,
      pnlUsd: next.realizedUsd,
      whyFired: [
        `Oracle score ${oracleScore.toFixed(2)} crossed ${getTermLabel('burnout', theme)} threshold (${next.burnoutScore.toFixed(2)})`,
      ],
    });
    return { next, logs };
  }

  if (!next.exitPlan.enabled) {
    return { next, logs };
  }

  // 2. Principal Pull at 2x collateral
  if (
    next.exitPlan.principalPullEnabled &&
    !next.principalPulled &&
    pnlOnRemaining >= next.remainingCollateralUsd * 2
  ) {
    const halfCollateral = Number((next.remainingCollateralUsd * 0.5).toFixed(2));
    const halfPnl = Number((pnlOnRemaining * 0.5).toFixed(2));
    next.principalPulled = true;
    next.remainingCollateralUsd = halfCollateral;
    next.realizedUsd = Number((next.realizedUsd + halfPnl).toFixed(2));
    logs.push({
      id: `k-${Date.now()}-pp`,
      timestamp: now,
      positionId: next.id,
      ticker: next.ticker,
      action: 'PRINCIPAL_PULL_50',
      score: oracleScore,
      pnlUsd: halfPnl,
      whyFired: [
        `Open PnL ($${pnlOnRemaining.toFixed(2)}) reached >= 2x collateral`,
        `Closed 50% automatically via ${getTermLabel('principal_pull', theme)}`,
      ],
    });
  }

  // 3. Cooldown arm check (+Y pts moves Ember Guard to entry + fee buffer)
  const favorablePts =
    next.direction === 'LONG' ? oracleScore - next.entryScore : next.entryScore - oracleScore;
  if (next.exitPlan.cooldownEnabled && !next.cooldownArmed && favorablePts >= next.exitPlan.cooldownTriggerPts) {
    next.cooldownArmed = true;
    logs.push({
      id: `k-${Date.now()}-cd`,
      timestamp: now,
      positionId: next.id,
      ticker: next.ticker,
      action: 'COOLDOWN_ARMED',
      score: oracleScore,
      pnlUsd: pnlOnRemaining,
      whyFired: [
        `Score gain (+${favorablePts.toFixed(2)} pts) >= ${getTermLabel('cooldown', theme)} trigger (+${next.exitPlan.cooldownTriggerPts} pts)`,
        `${getTermLabel('ember_guard', theme)} moved to entry + ${FEE_BUFFER_PTS} pt fee buffer`,
      ],
    });
  }

  // 4. Harvest target check
  const harvest = computeHarvestScore(next.entryScore, next.direction, next.exitPlan.harvestPts);
  const hitHarvest =
    next.direction === 'LONG' ? oracleScore >= harvest.targetScore : oracleScore <= harvest.targetScore;
  if (hitHarvest) {
    const closePnl = computePositionPnl(
      next.entryScore,
      oracleScore,
      next.direction,
      next.remainingCollateralUsd,
      next.leverage
    );
    next.status = 'CLOSED';
    next.realizedUsd = Number((next.realizedUsd + closePnl).toFixed(2));
    next.remainingCollateralUsd = 0;
    next.closeReason = getTermLabel('harvest', theme);
    logs.push({
      id: `k-${Date.now()}-hv`,
      timestamp: now,
      positionId: next.id,
      ticker: next.ticker,
      action: 'HARVEST',
      score: oracleScore,
      pnlUsd: next.realizedUsd,
      whyFired: [
        `Oracle score ${oracleScore.toFixed(2)} reached ${getTermLabel('harvest', theme)} target (${harvest.targetScore.toFixed(2)})`,
      ],
    });
    return { next, logs };
  }

  // 5. Afterburn peak-follow check (auto-tightens when peak > 80)
  if (next.exitPlan.afterburnEnabled) {
    const eff = computeEffectiveAfterburnPts(next.exitPlan.afterburnDropPts, next.peakScore);
    const dropFromPeak =
      next.direction === 'LONG' ? next.peakScore - oracleScore : oracleScore - next.peakScore;
    if (dropFromPeak >= eff.pts) {
      const closePnl = computePositionPnl(
        next.entryScore,
        oracleScore,
        next.direction,
        next.remainingCollateralUsd,
        next.leverage
      );
      next.status = 'CLOSED';
      next.realizedUsd = Number((next.realizedUsd + closePnl).toFixed(2));
      next.remainingCollateralUsd = 0;
      next.closeReason = getTermLabel('afterburn', theme);
      logs.push({
        id: `k-${Date.now()}-ab`,
        timestamp: now,
        positionId: next.id,
        ticker: next.ticker,
        action: 'AFTERBURN',
        score: oracleScore,
        pnlUsd: next.realizedUsd,
        whyFired: [
          `Score dropped ${dropFromPeak.toFixed(2)} pts from peak ${next.peakScore.toFixed(2)} (limit ${eff.pts} pts${eff.tightened ? ' · auto-tightened >80' : ''})`,
        ],
      });
      return { next, logs };
    }
  }

  // 6. Ember Guard check (entry + buffer if Cooldown armed, else -emberGuardPts)
  const guardStop = next.cooldownArmed
    ? next.direction === 'LONG'
      ? next.entryScore + FEE_BUFFER_PTS
      : next.entryScore - FEE_BUFFER_PTS
    : next.direction === 'LONG'
      ? next.entryScore - next.exitPlan.emberGuardPts
      : next.entryScore + next.exitPlan.emberGuardPts;

  const hitGuard = next.direction === 'LONG' ? oracleScore <= guardStop : oracleScore >= guardStop;
  if (hitGuard) {
    const closePnl = computePositionPnl(
      next.entryScore,
      oracleScore,
      next.direction,
      next.remainingCollateralUsd,
      next.leverage
    );
    next.status = 'CLOSED';
    next.realizedUsd = Number((next.realizedUsd + closePnl).toFixed(2));
    next.remainingCollateralUsd = 0;
    next.closeReason = next.cooldownArmed
      ? `${getTermLabel('ember_guard', theme)} (${getTermLabel('cooldown', theme)})`
      : getTermLabel('ember_guard', theme);
    logs.push({
      id: `k-${Date.now()}-eg`,
      timestamp: now,
      positionId: next.id,
      ticker: next.ticker,
      action: 'EMBER_GUARD',
      score: oracleScore,
      pnlUsd: next.realizedUsd,
      whyFired: [
        `Oracle score ${oracleScore.toFixed(2)} breached ${next.closeReason} at ${guardStop.toFixed(2)}`,
      ],
    });
  }

  return { next, logs };
}
