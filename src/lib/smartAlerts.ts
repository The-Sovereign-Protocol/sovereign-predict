export type BuiltInAlertKind =
  | 'velocity_breakout'
  | 'divergence'
  | 'near_burnout'
  | 'exhaustion'
  | 'funding_extreme'
  | 'cabal_warning'
  | 'alpha_confluence'
  | 'custom';

export type CustomMetric = 'mindshare_score' | 'yes_odds' | 'funding_8h' | 'curve_pct' | 'buy_sell_ratio';
export type CustomOperator = '>' | '<' | '>=' | '<=';

export interface SmartAlertRule {
  id: string;
  assetKey: string; // ticker or mint or 'GLOBAL'
  assetLabel: string;
  kind: BuiltInAlertKind;
  name: string;
  enabled: boolean;
  soundEnabled: boolean;
  telegramEnabled: boolean;
  browserPushEnabled: boolean;
  cooldownSeconds: number;
  minDurationSeconds: number;
  lastTriggeredAt?: number;
  conditionMetSince?: number;
  // Kind-specific thresholds
  scoreDeltaPts?: number;
  windowHours?: number;
  thresholdValue?: number;
  customMetric?: CustomMetric;
  customOperator?: CustomOperator;
}

export interface FiredAlertEvent {
  id: string;
  ruleId: string;
  assetLabel: string;
  kind: BuiltInAlertKind;
  title: string;
  whyFired: string[];
  firedAt: string;
  severity: 'info' | 'alpha' | 'warning';
  telegramSent?: boolean;
}

export interface AlertEvaluationContext {
  assetKey: string;
  assetLabel: string;
  score: number;
  scoreDeltaPts: number;
  oiRising: boolean;
  githubDeltaPct: number;
  xChatterDeltaPct: number;
  fundingRate8h: number;
  momentumDelta: number;
  yesOddsPct?: number;
  curvePct?: number;
  buySellRatio?: number;
  burnoutDistancePct?: number; // e.g. 14 means 14% away from burnout
  cabalScore?: number;
  alphaConfluence?: boolean;
}

export const BUILT_IN_ALERT_TEMPLATES: Array<{
  kind: BuiltInAlertKind;
  name: string;
  description: string;
  defaultThreshold: number;
  defaultDurationSec: number;
  defaultCooldownSec: number;
}> = [
  {
    kind: 'velocity_breakout',
    name: 'Velocity Breakout',
    description: 'Score +N pts in M hours AND Open Interest rising',
    defaultThreshold: 6,
    defaultDurationSec: 10,
    defaultCooldownSec: 120,
  },
  {
    kind: 'divergence',
    name: 'GitHub / X Divergence',
    description: 'GitHub commit velocity up while X chatter stays flat (early builder alpha)',
    defaultThreshold: 12,
    defaultDurationSec: 15,
    defaultCooldownSec: 180,
  },
  {
    kind: 'near_burnout',
    name: 'Near Burnout',
    description: 'Score moves within 20% of your Burnout forced-close level',
    defaultThreshold: 20,
    defaultDurationSec: 0,
    defaultCooldownSec: 60,
  },
  {
    kind: 'exhaustion',
    name: 'Exhaustion',
    description: 'Mindshare Score >= 90 with slowing momentum (crowded top warning)',
    defaultThreshold: 90,
    defaultDurationSec: 10,
    defaultCooldownSec: 180,
  },
  {
    kind: 'funding_extreme',
    name: 'Funding Extreme',
    description: '8h funding rate above threshold — crowded one-sided trade',
    defaultThreshold: 0.035,
    defaultDurationSec: 15,
    defaultCooldownSec: 240,
  },
];

export function playAlertChime(severity: 'info' | 'alpha' | 'warning' = 'alpha'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs =
      severity === 'warning'
        ? [520, 390, 310]
        : severity === 'alpha'
          ? [660, 880, 1100]
          : [587.33, 783.99];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'warning' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.08 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.24);
    });
  } catch {
    // ignore browser audio blocks
  }
}

export function evaluateAlertRule(
  rule: SmartAlertRule,
  ctx: AlertEvaluationContext,
  nowMs: number = Date.now()
): { fired: boolean; updatedRule: SmartAlertRule; event?: FiredAlertEvent } {
  if (!rule.enabled) return { fired: false, updatedRule: rule };
  if (rule.assetKey !== 'GLOBAL' && rule.assetKey !== ctx.assetKey) {
    return { fired: false, updatedRule: rule };
  }

  // Per-alert cooldown prevents alert spam (Module 2.4)
  if (rule.lastTriggeredAt && nowMs - rule.lastTriggeredAt < rule.cooldownSeconds * 1000) {
    return { fired: false, updatedRule: rule };
  }

  let matched = false;
  const whyFired: string[] = [];
  let severity: 'info' | 'alpha' | 'warning' = 'alpha';

  switch (rule.kind) {
    case 'velocity_breakout': {
      const ptsReq = rule.scoreDeltaPts ?? 6;
      const hrs = rule.windowHours ?? 4;
      if (ctx.scoreDeltaPts >= ptsReq && ctx.oiRising) {
        matched = true;
        whyFired.push(
          `Score surged +${ctx.scoreDeltaPts.toFixed(1)} pts in ${hrs}h (>= +${ptsReq} pts)`,
          `Open Interest is actively rising`
        );
      }
      break;
    }
    case 'divergence': {
      const minGh = rule.thresholdValue ?? 12;
      if (ctx.githubDeltaPct >= minGh && Math.abs(ctx.xChatterDeltaPct) <= 4) {
        matched = true;
        whyFired.push(
          `GitHub dev activity up +${ctx.githubDeltaPct.toFixed(1)}% (>= +${minGh}%)`,
          `X chatter flat (${ctx.xChatterDeltaPct >= 0 ? '+' : ''}${ctx.xChatterDeltaPct.toFixed(1)}%) — uncrowded signal`
        );
      }
      break;
    }
    case 'near_burnout': {
      const distLimit = rule.thresholdValue ?? 20;
      if (ctx.burnoutDistancePct !== undefined && ctx.burnoutDistancePct <= distLimit) {
        matched = true;
        severity = 'warning';
        whyFired.push(
          `Active position is within ${ctx.burnoutDistancePct.toFixed(1)}% of Burnout forced-close (<= ${distLimit}%)`
        );
      }
      break;
    }
    case 'exhaustion': {
      const minScore = rule.thresholdValue ?? 90;
      if (ctx.score >= minScore && ctx.momentumDelta <= 0.4) {
        matched = true;
        severity = 'warning';
        whyFired.push(
          `Mindshare Score at ${ctx.score.toFixed(1)} (>= ${minScore})`,
          `Momentum slowing (${ctx.momentumDelta >= 0 ? '+' : ''}${ctx.momentumDelta.toFixed(2)} pts/tick)`
        );
      }
      break;
    }
    case 'funding_extreme': {
      const maxFund = rule.thresholdValue ?? 0.035;
      if (Math.abs(ctx.fundingRate8h) >= maxFund) {
        matched = true;
        severity = 'warning';
        whyFired.push(
          `8h funding rate ${ctx.fundingRate8h >= 0 ? '+' : ''}${ctx.fundingRate8h.toFixed(4)}% exceeds ${maxFund}% threshold`,
          `Trade is heavily one-sided / crowded`
        );
      }
      break;
    }
    case 'cabal_warning': {
      if ((ctx.cabalScore ?? 0) >= 65) {
        matched = true;
        severity = 'warning';
        whyFired.push(`Cabal Cluster score ${ctx.cabalScore}/100 detected on ${ctx.assetLabel}`);
      }
      break;
    }
    case 'alpha_confluence': {
      if (ctx.alphaConfluence) {
        matched = true;
        severity = 'alpha';
        whyFired.push(
          `Passed all 5 Pump.fun safety Gates`,
          `High 5-Pillar score + Organic Co-Buy confirmed`
        );
      }
      break;
    }
    case 'custom': {
      const metric = rule.customMetric ?? 'mindshare_score';
      const op = rule.customOperator ?? '>=';
      const target = rule.thresholdValue ?? 80;
      const actual =
        metric === 'mindshare_score'
          ? ctx.score
          : metric === 'yes_odds'
            ? (ctx.yesOddsPct ?? ctx.score)
            : metric === 'funding_8h'
              ? ctx.fundingRate8h
              : metric === 'curve_pct'
                ? (ctx.curvePct ?? 0)
                : (ctx.buySellRatio ?? 0);

      matched =
        op === '>'
          ? actual > target
          : op === '<'
            ? actual < target
            : op === '>='
              ? actual >= target
              : actual <= target;

      if (matched) {
        whyFired.push(
          `Condition ${metric} (${actual.toFixed(2)}) ${op} ${target}`,
          `Sustained for >= ${rule.minDurationSeconds}s`
        );
      }
      break;
    }
  }

  if (!matched) {
    return {
      fired: false,
      updatedRule: { ...rule, conditionMetSince: undefined },
    };
  }

  // Minimum duration filter cuts 1-tick noise (Module 2.3)
  const metSince = rule.conditionMetSince ?? nowMs;
  if (nowMs - metSince < rule.minDurationSeconds * 1000) {
    return {
      fired: false,
      updatedRule: { ...rule, conditionMetSince: metSince },
    };
  }

  const event: FiredAlertEvent = {
    id: `alert-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    ruleId: rule.id,
    assetLabel: ctx.assetLabel,
    kind: rule.kind,
    title: `${rule.name} · ${ctx.assetLabel}`,
    whyFired,
    firedAt: new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    severity,
  };

  return {
    fired: true,
    updatedRule: {
      ...rule,
      lastTriggeredAt: nowMs,
      conditionMetSince: undefined,
    },
    event,
  };
}
