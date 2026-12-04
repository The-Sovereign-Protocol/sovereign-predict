/**
 * Binary outcome protection (Step 4.5)
 *
 * LMSR binary positions are all-or-nothing, so a per-position stop/take-profit
 * is expressed in cents of contract price rather than points of index score.
 */

export interface BinaryGuardConfig {
  enabled: boolean;
  takeProfitCents: number;
  stopLossCents: number;
}

export const DEFAULT_BINARY_GUARD: BinaryGuardConfig = {
  enabled: true,
  takeProfitCents: 20,
  stopLossCents: 10,
};

export type BinaryGuardTrigger = 'TAKE_PROFIT' | 'STOP_LOSS';

/**
 * @param avgPrice entry price in [0,1]
 * @param markPrice current marginal price in [0,1]
 */
export function evaluateBinaryGuard(
  avgPrice: number,
  markPrice: number,
  config: BinaryGuardConfig
): BinaryGuardTrigger | null {
  if (!config.enabled) return null;
  const deltaCents = (markPrice - avgPrice) * 100;
  if (deltaCents >= config.takeProfitCents) return 'TAKE_PROFIT';
  if (deltaCents <= -config.stopLossCents) return 'STOP_LOSS';
  return null;
}

export function guardDistanceToTrigger(
  avgPrice: number,
  markPrice: number,
  config: BinaryGuardConfig
): { toTakeProfitCents: number; toStopCents: number } {
  const deltaCents = (markPrice - avgPrice) * 100;
  return {
    toTakeProfitCents: Number((config.takeProfitCents - deltaCents).toFixed(1)),
    toStopCents: Number((deltaCents + config.stopLossCents).toFixed(1)),
  };
}

export const BINARY_GUARD_LABEL: Record<BinaryGuardTrigger, string> = {
  TAKE_PROFIT: 'Auto take-profit',
  STOP_LOSS: 'Auto stop-loss',
};
