'use client';

import {
  ArrowRight,
  Crosshair,
  Droplets,
  GitCompareArrows,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { RadarOpportunity } from '@/lib/opportunityScanner';

interface OpportunityRadarProps {
  opportunities: RadarOpportunity[];
  loading?: boolean;
  onSelect: (opp: RadarOpportunity) => void;
  onRescan?: () => void;
  /** Shown when the live pm-AMM tier could not be reached (e.g. sandbox RPC). */
  pmAmmHint?: string | null;
}

const ICONS = {
  attention: Sparkles,
  arb: GitCompareArrows,
  lp: Droplets,
} as const;

const ACCENTS = {
  emerald: {
    border: 'border-[#14F195]/35 hover:border-[#14F195]/70',
    text: 'text-[#14F195]',
    chip: 'bg-[#14F195]/15 text-[#14F195] border-[#14F195]/35',
    glow: 'shadow-[0_0_26px_rgba(20,241,149,0.10)]',
  },
  cyan: {
    border: 'border-[#00F0FF]/35 hover:border-[#00F0FF]/70',
    text: 'text-[#00F0FF]',
    chip: 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/35',
    glow: 'shadow-[0_0_26px_rgba(0,240,255,0.10)]',
  },
  magenta: {
    border: 'border-[#B829EA]/35 hover:border-[#B829EA]/70',
    text: 'text-[#e5a8ff]',
    chip: 'bg-[#B829EA]/15 text-[#e5a8ff] border-[#B829EA]/35',
    glow: 'shadow-[0_0_26px_rgba(184,41,234,0.12)]',
  },
} as const;

export function OpportunityRadar({
  opportunities,
  loading = false,
  onSelect,
  onRescan,
  pmAmmHint,
}: OpportunityRadarProps) {
  return (
    <section
      aria-label="Best setups right now"
      className="glass-card rounded-2xl p-3.5 sm:p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10">
            <Radar className="h-4 w-4 text-[#00F0FF]" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-mono text-xs font-bold uppercase tracking-wider text-white">
              Best Setups Right Now
            </h2>
            <p className="truncate text-[10px] text-slate-400">
              One scanner · Attention alpha · Prediction arb · pm-AMM liquidity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[9px] text-slate-300 sm:inline">
            Net EV after fees
          </span>
          {onRescan && (
            <button
              type="button"
              onClick={onRescan}
              disabled={loading}
              className="clay-pill inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Rescan
            </button>
          )}
        </div>
      </div>

      {loading && opportunities.length === 0 ? (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[148px] animate-pulse rounded-xl border border-white/10 bg-white/[0.03]"
            />
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-black/30 p-4 font-mono text-[11px] text-slate-400">
          No setup clears the net-EV bar this second. Hit <strong className="text-slate-200">Rescan</strong> —
          the scanner only shows edges that survive fees and slippage.
        </div>
      ) : (
        <div className="sp-rail no-scrollbar gap-2.5 pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
          {opportunities.map((opp, index) => {
            const Icon = ICONS[opp.kind];
            const accent = ACCENTS[opp.accent];
            return (
              <button
                key={opp.id}
                type="button"
                onClick={() => onSelect(opp)}
                className={`group flex w-[86%] cursor-pointer flex-col justify-between rounded-xl border bg-black/30 p-3 text-left transition active:scale-[0.99] sm:w-auto ${accent.border} ${accent.glow}`}
              >
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${accent.chip}`}
                    >
                      <Icon className="h-2.5 w-2.5" />
                      {opp.eyebrow}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-slate-500">
                      #{index + 1}
                    </span>
                  </div>

                  <h3 className="sp-break line-clamp-2 text-[13px] font-bold leading-snug text-white">
                    {opp.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                    {opp.subtitle}
                  </p>
                </div>

                <div className="mt-2.5">
                  <div className="mb-1.5 flex items-center gap-2 font-mono text-[9px]">
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <Crosshair className="h-2.5 w-2.5 text-slate-500" />
                      Conviction {Math.round(opp.conviction)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <ShieldCheck className="h-2.5 w-2.5 text-slate-500" />
                      Safety {Math.round(opp.safety)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-[11px] font-bold ${accent.text}`}>
                      {opp.evLabel}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold text-white transition group-hover:gap-1.5">
                      {opp.actionLabel}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {pmAmmHint && (
        <p className="mt-2 rounded-lg border border-[#B829EA]/25 bg-[#B829EA]/[0.06] px-2.5 py-1.5 font-mono text-[10px] text-[#e5a8ff]">
          {pmAmmHint}
        </p>
      )}
    </section>
  );
}
