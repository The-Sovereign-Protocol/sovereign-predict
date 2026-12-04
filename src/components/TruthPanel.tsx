'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ExternalLink, Radio, Cpu } from 'lucide-react';

type Status = 'onchain' | 'live-data' | 'simulated';

interface Row {
  module: string;
  status: Status;
  data: string;
  execution: string;
  note?: string;
}

const ROWS: Row[] = [
  {
    module: 'pm-AMM',
    status: 'onchain',
    data: 'Solana devnet program GV1FM…N16y',
    execution: 'On-chain swap, signed by your wallet',
    note: 'The only module where money actually moves. Every fill has a signature you can open on Solscan.',
  },
  {
    module: 'Pump.fun screener',
    status: 'live-data',
    data: 'DexScreener + PumpPortal live feed',
    execution: 'Paper fill — no order is sent anywhere',
    note: 'Prices, market caps and buyer counts are real. Pressing "Bet" records a simulated position.',
  },
  {
    module: 'Smart Money',
    status: 'live-data',
    data: 'Live token feed',
    execution: 'Paper fill',
    note: 'Wallet flow is real data, but the co-buy "cluster" graph and the Cabal Risk score are generated locally, not observed on-chain.',
  },
  {
    module: 'Poly Arb',
    status: 'live-data',
    data: 'Polymarket Gamma API (live odds)',
    execution: 'Paper fill — no Polymarket order',
    note: 'Both legs are priced from live odds; the spread you see is real, the execution is not.',
  },
  {
    module: 'Binary (LMSR)',
    status: 'simulated',
    data: 'Markets seeded in the app',
    execution: 'Local AMM maths, nothing signed',
    note: 'Prices come from a local LMSR curve over seeded questions.',
  },
  {
    module: 'Perps',
    status: 'simulated',
    data: 'Index prices from the attention feed',
    execution: 'No venue, no position',
    note: 'There is no perpetual futures venue behind this book.',
  },
];

const STATUS_META: Record<Status, { label: string; color: string; bg: string }> = {
  onchain: { label: 'ON-CHAIN', color: '#14F195', bg: 'rgba(20,241,149,0.12)' },
  'live-data': { label: 'LIVE DATA · PAPER FILL', color: '#00F0FF', bg: 'rgba(0,240,255,0.10)' },
  simulated: { label: 'SIMULATED', color: '#FBBF24', bg: 'rgba(251,191,36,0.12)' },
};

export function TruthPanel({ lastTx }: { lastTx?: string | null }) {
  const [open, setOpen] = useState(false);
  const onchain = ROWS.filter((r) => r.status === 'onchain').length;

  return (
    <div className="glass-card rounded-2xl p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#14F195]/40 bg-[#14F195]/10">
            <Radio className="h-4 w-4 text-[#14F195]" />
          </span>
          <span>
            <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
              What is actually real
            </span>
            <span className="block text-xs font-bold text-white">
              {onchain} of {ROWS.length} modules settle on-chain · the rest are labelled paper
            </span>
          </span>
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="mt-3 space-y-2">
          {ROWS.map((row) => {
            const meta = STATUS_META[row.status];
            return (
              <div key={row.module} className="rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-white">{row.module}</span>
                  <span
                    className="rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider"
                    style={{ color: meta.color, borderColor: `${meta.color}59`, backgroundColor: meta.bg }}
                  >
                    {meta.label}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] leading-relaxed text-slate-400">
                  <span className="text-slate-500">data · </span>
                  {row.data}
                  <br />
                  <span className="text-slate-500">execution · </span>
                  {row.execution}
                </p>
                {row.note && (
                  <p className="mt-1 text-[10px] leading-snug text-slate-500">{row.note}</p>
                )}
              </div>
            );
          })}

          <div className="rounded-xl border border-[#14F195]/25 bg-[#14F195]/[0.06] p-3">
            <p className="flex items-start gap-1.5 text-[10px] leading-snug text-[#14F195]/90">
              <Cpu className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                Nothing above is hidden by a fake signature. Paper fills say <strong>paper · not on-chain</strong>{' '}
                in the trade record; on-chain fills carry a clickable devnet signature.
              </span>
            </p>
            {lastTx ? (
              <a
                href={`https://solscan.io/tx/${lastTx}?cluster=devnet`}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#14F195]"
              >
                Last on-chain proof <ExternalLink className="h-2.5 w-2.5" />
              </a>
            ) : (
              <p className="mt-1.5 flex items-center gap-1 font-mono text-[10px] text-amber-300">
                <AlertTriangle className="h-2.5 w-2.5" /> No devnet transaction recorded in this session yet.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
