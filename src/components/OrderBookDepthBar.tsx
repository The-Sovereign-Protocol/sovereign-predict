'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { OrderBookDepthSnapshot } from '@/lib/screener/orderBookDepth';

export function OrderBookDepthBar({ depth }: { depth: OrderBookDepthSnapshot }) {
  const [open, setOpen] = useState(false);
  const bidPct = depth.bidImbalancePct;
  const askPct = 100 - bidPct;

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
          <Layers className="h-3.5 w-3.5 text-[#00F0FF]" />
          <span>Order Depth</span>
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              depth.pressureVerdict === 'Bid Support'
                ? 'bg-[#14F195]/15 text-[#14F195]'
                : depth.pressureVerdict === 'Ask Pressure'
                  ? 'bg-rose-500/15 text-rose-400'
                  : 'bg-white/10 text-slate-300'
            }`}
          >
            {depth.pressureVerdict} ({bidPct}%/{askPct}%)
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
          <span>Spread {depth.spreadBps}bp</span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </div>
      </button>

      {/* Clean Bid/Ask Imbalance Bar */}
      <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div className="bg-[#14F195] transition-all" style={{ width: `${bidPct}%` }} />
        <div className="bg-rose-500 transition-all" style={{ width: `${askPct}%` }} />
      </div>

      {open && (
        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-white/10 pt-2 font-mono text-[11px] tabular-nums">
          <div className="space-y-1">
            <div className="text-[10px] text-[#14F195]">Bids (Impact)</div>
            {depth.bids.slice(0, 3).map((b, i) => (
              <div key={i} className="flex justify-between text-slate-300">
                <span className="text-[#14F195]">{b.priceLabel}</span>
                <span>
                  ${b.sizeUsd} · {b.impactBps}bp
                </span>
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <div className="text-[10px] text-rose-400">Asks (Impact)</div>
            {depth.asks.slice(0, 3).map((a, i) => (
              <div key={i} className="flex justify-between text-slate-300">
                <span className="text-rose-400">{a.priceLabel}</span>
                <span>
                  ${a.sizeUsd} · {a.impactBps}bp
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
