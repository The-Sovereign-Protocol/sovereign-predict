'use client';

import { Check, ChevronRight, PlayCircle, X } from 'lucide-react';

export type QuickStartStep = 1 | 2 | 3;

interface QuickStartGuideProps {
  /** Highest step the user has completed (0 = none). */
  completed: number;
  onRunStep: (step: QuickStartStep) => void;
  onDismiss: () => void;
  activeStep: QuickStartStep | null;
}

const STEPS: Array<{ id: QuickStartStep; title: string; detail: string }> = [
  {
    id: 1,
    title: 'Pick a high-conviction signal',
    detail: 'Loads the best Gate-passing setup into the ticket.',
  },
  {
    id: 2,
    title: 'Preview risk & shock test',
    detail: 'See max loss vs target before you commit.',
  },
  {
    id: 3,
    title: '1-click shielded trade',
    detail: 'Safe size + stop armed automatically.',
  },
];

/**
 * Dismissible 3-step Judge Demo bar. Every step is executable — nothing is
 * decorative, so a first-time judge can reach a filled ticket in ~15 seconds.
 */
export function QuickStartGuide({
  completed,
  onRunStep,
  onDismiss,
  activeStep,
}: QuickStartGuideProps) {
  return (
    <div className="sp-fade-in relative overflow-hidden rounded-2xl border border-[#00F0FF]/30 bg-gradient-to-r from-[#08202a]/95 via-[#0b1020]/95 to-[#1b0f2b]/95 p-3 sm:p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PlayCircle className="h-4 w-4 shrink-0 text-[#14F195]" />
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
              Judge Demo · 3 steps to a live trade
            </p>
            <p className="text-[10px] text-slate-400">
              No signup, no wallet needed. Every button below actually runs.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss quick start"
          className="rounded-lg border border-white/10 p-1 text-slate-400 transition hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 grid gap-1.5 sm:grid-cols-3">
        {STEPS.map((step) => {
          const done = completed >= step.id;
          const active = activeStep === step.id;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => onRunStep(step.id)}
              className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.99] ${
                done
                  ? 'border-[#14F195]/45 bg-[#14F195]/10'
                  : 'border-white/10 bg-black/30 hover:border-[#00F0FF]/45'
              } ${active ? 'ring-1 ring-[#00F0FF]/60' : ''}`}
            >
              <span
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                  done ? 'bg-[#14F195] text-[#07070D]' : 'bg-white/10 text-slate-200'
                }`}
              >
                {done ? <Check className="h-3 w-3" /> : step.id}
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold leading-tight text-white">
                  {step.title}
                </span>
                <span className="mt-0.5 block text-[10px] leading-snug text-slate-400">
                  {step.detail}
                </span>
              </span>
              <ChevronRight className="ml-auto mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
