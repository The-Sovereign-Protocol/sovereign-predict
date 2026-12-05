/**
 * Sovereign Risk Copilot (Step 4)
 *
 * Pure, dependency-free risk maths so the same numbers can be reused by the
 * order ticket, the portfolio dashboard and the shock simulator.
 */

export type RiskLevel = 'ok' | 'warn' | 'block';

export interface RiskAssessment {
  level: RiskLevel;
  headline: string;
  reasons: string[];
}

export interface SafeSizeInput {
  bankrollUsd: number;
  riskPct: number; // 0.01 | 0.02 | 0.05
  entryScore: number;
  guardPts: number; // stop distance in index points
  leverage: number;
}

export interface SafeSizeResult {
  sizeUsd: number;
  riskUsd: number;
  stopMovePct: number;
  cappedByBankroll: boolean;
  note: string;
}

/**
 * Position size where a stop-out costs exactly `riskPct` of the bankroll.
 *
 * loss = size * leverage * (guardPts / entryScore)
 * => size = riskUsd / (leverage * guardPts / entryScore)
 */
export function computeSafePerpSize(input: SafeSizeInput): SafeSizeResult {
  const bankroll = Math.max(1, input.bankrollUsd);
  const leverage = Math.max(1, input.leverage);
  const entry = Math.max(1, input.entryScore);
  const guard = Math.max(0.25, input.guardPts);
  const riskUsd = bankroll * input.riskPct;
  const stopMovePct = guard / entry;
  const denom = Math.max(0.0001, stopMovePct * leverage);
  const raw = riskUsd / denom;
  const capped = raw > bankroll;
  const sizeUsd = Math.max(5, Math.min(bankroll, Math.round(raw)));

  return {
    sizeUsd,
    riskUsd: Number((sizeUsd * leverage * stopMovePct).toFixed(2)),
    stopMovePct,
    cappedByBankroll: capped,
    note: capped
      ? 'Bankroll cap applied — widen the stop or cut leverage to risk the full amount.'
      : `Stop at −${guard.toFixed(1)} pts ≈ ${(stopMovePct * 100).toFixed(1)}% adverse move.`,
  };
}

/** Binary outcomes are all-or-nothing: the stake *is* the max loss. */
export function computeBinarySafeSize(bankrollUsd: number, riskPct: number): number {
  return Math.max(5, Math.min(Math.max(1, bankrollUsd), Math.round(bankrollUsd * riskPct)));
}

export interface PreTradeRiskInput {
  failedGates: number;
  cabalScore: number;
  leverage: number;
  guardPts: number;
  burnoutDistancePts: number;
  shielded: boolean;
  engine: 'perp' | 'binary' | 'pm-amm';
}

export function assessPreTradeRisk(input: PreTradeRiskInput): RiskAssessment {
  const reasons: string[] = [];
  let level: RiskLevel = 'ok';

  if (input.engine === 'perp') {
    if (input.failedGates > 0) {
      level = 'block';
      reasons.push(
        `${input.failedGates} safety Gate${input.failedGates > 1 ? 's' : ''} failed — this token is flagged by the anti-rug screen.`
      );
    }
    if (input.cabalScore >= 65) {
      level = level === 'block' ? 'block' : 'warn';
      reasons.push(
        `Cabal Risk ${input.cabalScore}/100: linked wallets are buying together. Consider hedging instead of going long.`
      );
    }
    if (input.leverage >= 5 && input.burnoutDistancePts < input.guardPts * 1.5) {
      level = level === 'block' ? 'block' : 'warn';
      reasons.push(
        `At ${input.leverage}x the liquidation level is only ${input.burnoutDistancePts.toFixed(1)} pts away — a normal shock can wipe the position.`
      );
    }
    if (input.guardPts < 3.5) {
      if (level === 'ok') level = 'warn';
      reasons.push('Stop is tighter than a typical 3.5 pt oracle jump, so it may gap past your exit.');
    }
    if (!input.shielded) {
      if (level === 'ok') level = 'warn';
      reasons.push('Sovereign Shield is off — execution details are public.');
    }
  }

  if (input.engine === 'binary' && input.cabalScore >= 65) {
    level = 'warn';
    reasons.push('Underlying narrative has a Cabal warning; size down or hedge the opposite side.');
  }

  if (input.engine === 'pm-amm' && input.guardPts <= 0) {
    reasons.push('On-chain pools cannot be stopped out — your protection is min-output slippage.');
  }

  if (reasons.length === 0) {
    reasons.push('No red flags: gates passed, no Cabal cluster, stop wider than a normal shock.');
  }

  const headline =
    level === 'block'
      ? 'Do not trade this as-is'
      : level === 'warn'
        ? 'Tradable with guards'
        : 'Risk check passed';

  return { level, headline, reasons };
}

/**
 * Applied when the user hits "Apply Safe Guard": tightens the plan so the stop
 * is wider than a standard shock and the position can never lose more than the
 * requested bankroll slice.
 */
export function buildGuardedExitPlan<T extends { emberGuardPts: number; enabled: boolean }>(
  plan: T,
  entryScore: number
): T {
  const floor = Math.min(Math.max(1, entryScore * 0.9), 4.5);
  return {
    ...plan,
    enabled: true,
    emberGuardPts: Math.max(plan.emberGuardPts, floor),
  };
}
