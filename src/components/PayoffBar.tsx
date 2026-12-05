'use client';

import { ShieldCheck, TriangleAlert } from 'lucide-react';

interface PayoffBarProps {
  /** Absolute $ at risk if the guard / stop fills. */
  maxLossUsd: number;
  /** Absolute $ if the take-profit / harvest target fills. */
  maxProfitUsd: number;
  /** Optional note under the bar (e.g. breakeven or guard description). */
  note?: string;
  /** Dim the numbers that do not apply to this engine. */
  compact?: boolean;
}

/**
 * Pre-trade payoff visual: "how much can I lose vs win" in one glance, before
 * the user clicks Execute. Used by perps, binary and pm-AMM tickets alike.
 */
export function PayoffBar({ maxLossUsd, maxProfitUsd, note, compact = false }: PayoffBarProps) {
  const loss = Math.max(0, maxLossUsd);
  const profit = Math.max(0, maxProfitUsd);
  const total = loss + profit;
  const lossPct = total > 0 ? (loss / total) * 100 : 50;
  const rr = loss > 0 ? profit / loss : profit > 0 ? Infinity : 0;
  const healthy = rr >= 1.2;

  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-y-1 font-mono text-[10px]">
        <span className="uppercase tracking-wider text-slate-400">Max loss</span>
        <span className="inline-flex items-center gap-1 font-bold text-slate-300">
          <ShieldCheck className={`h-3 w-3 ${healthy ? 'text-[#14F195]' : 'text-amber-400'}`} />
          {Number.isFinite(rr) ? `${rr.toFixed(2)}x reward / risk` : 'open-ended upside'}
        </span>
        <span className="uppercase tracking-wider text-slate-400">Target profit</span>
      </div>

      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full bg-gradient-to-r from-rose-600 to-rose-400 transition-all duration-300"
          style={{ width: `${lossPct}%` }}
        />
        <div
          className="h-full bg-gradient-to-r from-[#14F195] to-[#00F0FF] transition-all duration-300"
          style={{ width: `${100 - lossPct}%` }}
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] font-bold tabular-nums">
        <span className="text-rose-300">−${loss.toFixed(2)}</span>
        <span className="text-[#14F195]">+${profit.toFixed(2)}</span>
      </div>

      {!compact && (
        <div className="mt-1 flex items-start gap-1 text-[10px] leading-relaxed text-slate-400">
          {!healthy && profit > 0 ? (
            <>
              <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
              <span>
                Reward is smaller than the risk. Widen the take-profit, tighten the stop, or size down.
              </span>
            </>
          ) : (
            <span>{note ?? 'This is the exact payoff your armed guard will enforce.'}</span>
          )}
        </div>
      )}
      {compact && note && <p className="mt-1 text-[10px] text-slate-400">{note}</p>}
    </div>
  );
}
