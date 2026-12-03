'use client';

import Link from 'next/link';
import { HelpCircle } from 'lucide-react';
import { TermKey, TermTheme, getTerm } from '@/config/terms';

interface TermBadgeProps {
  termKey: TermKey;
  theme?: TermTheme;
  className?: string;
  showIcon?: boolean;
}

export function TermBadge({
  termKey,
  theme = 'fire',
  className = '',
  showIcon = true,
}: TermBadgeProps) {
  const term = getTerm(termKey, theme);

  return (
    <span className={`group relative inline-flex items-center gap-1 ${className}`}>
      <span className="border-b border-dotted border-slate-500/70 transition group-hover:border-cyan-400">
        {term.label}
      </span>
      {showIcon && (
        <HelpCircle className="h-3 w-3 shrink-0 text-slate-400 transition group-hover:text-cyan-400" />
      )}
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-lg border border-slate-700 bg-[#0F1520] p-2.5 text-left text-[11px] leading-relaxed text-slate-200 opacity-0 shadow-2xl transition-all group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100"
      >
        <span className="mb-1 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-400">
          <span>{term.label}</span>
          <Link href={`/glossary#${term.key}`} className="underline hover:text-emerald-400">
            Glossary →
          </Link>
        </span>
        <span className="block text-slate-200">{term.definition}</span>
        <span className="mt-1.5 block border-t border-slate-800 pt-1 font-mono text-[10px] text-slate-400">
          Ex: {term.example}
        </span>
      </span>
    </span>
  );
}
