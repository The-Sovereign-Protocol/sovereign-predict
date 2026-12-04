'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Flame, Lock, Zap } from 'lucide-react';
import { DEFAULT_SHOCK_PTS, TermTheme } from '@/config/terms';
import {
  ExitPlanConfig,
  computeEffectiveAfterburnPts,
  computeLiveRiskStrip,
  getExitPreset,
  simulateShockTest,
} from '@/lib/exitEngine';
import { TermBadge } from './TermBadge';

interface ExitPlanPanelProps {
  theme: TermTheme;
  entryScore: number;
  direction: 'LONG' | 'SHORT';
  collateralUsd: number;
  leverage: number;
  fundingRate8h: number;
  plan: ExitPlanConfig;
  onChangePlan: (plan: ExitPlanConfig) => void;
  ogUnlocked: boolean;
  onOpenOgModal: () => void;
}

export function ExitPlanPanel({
  theme,
  entryScore,
  direction,
  collateralUsd,
  leverage,
  fundingRate8h,
  plan,
  onChangePlan,
  ogUnlocked,
  onOpenOgModal,
}: ExitPlanPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [showShockResults, setShowShockResults] = useState(false);

  const strip = computeLiveRiskStrip({
    entryScore,
    direction,
    collateralUsd,
    leverage,
    fundingRate8h,
    plan,
  });

  const afterburnInfo = computeEffectiveAfterburnPts(plan.afterburnDropPts, entryScore);
  const shockScenarios = showShockResults
    ? simulateShockTest({ entryScore, direction, collateralUsd, leverage, plan, theme })
    : [];

  return (
    <div className="space-y-2.5">
      {/* Module 1.7: Live Info Strip */}
      <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-[#1E293B] bg-[#080B11] p-2 font-mono text-[10px] tabular-nums">
        <div>
          <div className="text-slate-400">
            <TermBadge termKey="burnout" theme={theme} showIcon={false} />
          </div>
          <div className="font-bold text-rose-400">{strip.burnoutScore.toFixed(1)}</div>
        </div>
        <div>
          <div className="text-slate-400">Max Upside</div>
          <div className="font-bold text-emerald-400">
            +{strip.harvest.effectivePts.toFixed(1)}p (${strip.maxUpsideUsd.toFixed(0)})
          </div>
        </div>
        <div>
          <div className="text-slate-400">Risk / Reward</div>
          <div className="font-bold text-cyan-300">{strip.riskRewardRatio.toFixed(2)}x</div>
        </div>
        <div>
          <div className="text-slate-400">8h Funding</div>
          <div className="font-bold text-slate-200">-${strip.fundingCost8hUsd.toFixed(2)}</div>
        </div>
      </div>

      {/* Module 1.1: Collapsible Exit Plan */}
      <div className="rounded-lg border border-[#1E293B] bg-[#080B11]">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2 text-left"
        >
          <div className="flex items-center gap-2">
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-200">
              Exit Plan
            </span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] uppercase text-cyan-300">
              {plan.preset}
            </span>
          </div>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        {expanded && (
          <div className="space-y-2.5 border-t border-[#1E293B] p-3 text-xs">
            {/* Plain-English legend so no one needs the glossary mid-trade */}
            <div className="rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] px-2 py-1.5 text-[10px] leading-relaxed text-emerald-200/90">
              <strong className="text-emerald-300">In plain English:</strong> Harvest = take profit ·
              Ember Guard = stop loss · Burnout = liquidation
            </div>

            {/* 1-Click Presets */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="grid flex-1 grid-cols-3 gap-1.5">
                {(['safe', 'balanced', 'aggressive'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangePlan(getExitPreset(preset))}
                    className={`rounded-md border px-2 py-1 font-mono text-[10px] font-bold uppercase transition ${
                      plan.preset === preset
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300'
                        : 'border-[#1E293B] bg-[#0F1520] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
                <input
                  type="checkbox"
                  checked={plan.enabled}
                  onChange={(e) => onChangePlan({ ...plan, enabled: e.target.checked })}
                  className="accent-emerald-400"
                />
                Arm
              </label>
            </div>

            {/* 1.2 Harvest + 1.3 Ember Guard */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-md border border-[#1E293B] bg-[#0F1520] p-2">
                <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-300">
                  <TermBadge termKey="harvest" theme={theme} />
                  <span className="text-emerald-400 tabular-nums">
                    → {strip.harvest.targetScore.toFixed(1)}
                    {strip.harvest.clamped ? ' (max)' : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[10px] text-slate-400">+</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="60"
                    value={plan.harvestPts}
                    onChange={(e) =>
                      onChangePlan({
                        ...plan,
                        preset: 'custom',
                        harvestPts: Math.max(0.5, Number(e.target.value) || 0.5),
                      })
                    }
                    className="w-full bg-transparent font-mono text-xs font-bold text-white outline-none tabular-nums"
                  />
                  <span className="font-mono text-[10px] text-slate-500">pts</span>
                </div>
              </div>

              <div className="rounded-md border border-[#1E293B] bg-[#0F1520] p-2">
                <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-300">
                  <TermBadge termKey="ember_guard" theme={theme} />
                  <span className="text-rose-400 tabular-nums">
                    →{' '}
                    {(direction === 'LONG'
                      ? Math.max(0, entryScore - plan.emberGuardPts)
                      : Math.min(100, entryScore + plan.emberGuardPts)
                    ).toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[10px] text-slate-400">-</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="40"
                    value={plan.emberGuardPts}
                    onChange={(e) =>
                      onChangePlan({
                        ...plan,
                        preset: 'custom',
                        emberGuardPts: Math.max(0.5, Number(e.target.value) || 0.5),
                      })
                    }
                    className="w-full bg-transparent font-mono text-xs font-bold text-white outline-none tabular-nums"
                  />
                  <span className="font-mono text-[10px] text-slate-500">pts</span>
                </div>
              </div>
            </div>

            {/* Honest Shock Warning (Module 1.3) */}
            {strip.emberGapWarning && (
              <div className="flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  May not fill in time on a <TermBadge termKey="shock" theme={theme} showIcon={false} /> ({DEFAULT_SHOCK_PTS} pts)
                </span>
              </div>
            )}

            {/* 1.4 Cooldown + 1.5 Afterburn + 1.6 Principal Pull */}
            <div className="space-y-1.5 rounded-md border border-[#1E293B] bg-[#0F1520] p-2 font-mono text-[10px]">
              <label className="flex items-center justify-between gap-2 text-slate-300">
                <span className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plan.cooldownEnabled}
                    onChange={(e) =>
                      onChangePlan({ ...plan, preset: 'custom', cooldownEnabled: e.target.checked })
                    }
                    className="accent-emerald-400"
                  />
                  <TermBadge termKey="cooldown" theme={theme} />
                </span>
                <span className="text-slate-400 tabular-nums">
                  Arm at +{plan.cooldownTriggerPts} pts
                </span>
              </label>

              <div className="flex items-center justify-between gap-2 text-slate-300">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plan.afterburnEnabled}
                    onChange={(e) =>
                      onChangePlan({ ...plan, preset: 'custom', afterburnEnabled: e.target.checked })
                    }
                    className="accent-emerald-400"
                  />
                  <TermBadge termKey="afterburn" theme={theme} />
                </label>
                <div className="flex items-center gap-1 tabular-nums">
                  <span className="text-slate-400">-{afterburnInfo.pts}p from peak</span>
                  {afterburnInfo.tightened && (
                    <span className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-300">
                      tight &gt;80
                    </span>
                  )}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 text-slate-300">
                <span className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plan.principalPullEnabled}
                    onChange={(e) =>
                      onChangePlan({
                        ...plan,
                        preset: 'custom',
                        principalPullEnabled: e.target.checked,
                      })
                    }
                    className="accent-emerald-400"
                  />
                  <TermBadge termKey="principal_pull" theme={theme} />
                </span>
                <span className="text-emerald-400">Close 50% @ 2x PnL</span>
              </label>
            </div>

            {/* 1.8 Shock Test Pre-Trade Simulator (OG Pass gated) */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!ogUnlocked) {
                    onOpenOgModal();
                    return;
                  }
                  setShowShockResults((v) => !v);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-[11px] font-bold text-cyan-300 transition hover:bg-cyan-500/20"
              >
                {ogUnlocked ? <Zap className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5 text-amber-400" />}
                <TermBadge termKey="shock_test" theme={theme} showIcon={false} />
                {!ogUnlocked && <span className="text-[9px] text-amber-300">(OG Pass)</span>}
              </button>
            </div>

            {showShockResults && ogUnlocked && (
              <div className="space-y-1.5 rounded-md border border-cyan-500/30 bg-[#070B12] p-2">
                <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                  Pre-Trade Oracle Shock Simulation
                </div>
                {shockScenarios.map((sc) => (
                  <div
                    key={sc.label}
                    className="rounded border border-[#1E293B] bg-[#0F1520] p-1.5 font-mono text-[10px] tabular-nums"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">
                        {sc.label} → {sc.targetScore.toFixed(1)}
                      </span>
                      <span
                        className={`font-bold ${
                          sc.resultingPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {sc.resultingPnlUsd >= 0 ? '+' : ''}${sc.resultingPnlUsd.toFixed(2)} (
                        {sc.resultingRoiPct}%)
                      </span>
                    </div>
                    <div className="text-[10px] font-medium text-cyan-300">{sc.trigger}</div>
                    <div className="text-[10px] text-slate-400">{sc.whyFired}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
