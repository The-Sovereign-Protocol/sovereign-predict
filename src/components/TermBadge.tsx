'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { HelpCircle } from 'lucide-react';
import { TermKey, TermTheme, getTerm } from '@/config/terms';

interface TermBadgeProps {
  termKey: TermKey;
  theme?: TermTheme;
  className?: string;
  showIcon?: boolean;
  /** Render the plain-English translation inline (e.g. "Harvest · Take Profit"). */
  showPlain?: boolean;
}

export function TermBadge({
  termKey,
  theme = 'fire',
  className = '',
  showIcon = true,
  showPlain = false,
}: TermBadgeProps) {
  const term = getTerm(termKey, theme);
  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('center');
  const anchorRef = useRef<HTMLSpanElement>(null);

  // Tap/click outside or press Escape to dismiss (mobile-friendly)
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: MouseEvent | TouchEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('touchstart', dismiss, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', dismiss);
      document.removeEventListener('touchstart', dismiss);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open && anchorRef.current) {
      const rect = anchorRef.current.getBoundingClientRect();
      // Keep the popover inside the viewport on small phones
      if (rect.left < 168) setAlign('left');
      else if (window.innerWidth - rect.right < 168) setAlign('right');
      else setAlign('center');
    }
    setOpen((v) => !v);
  };

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={anchorRef}
      className={`group relative inline-flex items-center gap-1 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${term.label} — ${term.plain}. Tap for definition.`}
        onClick={(e) => {
          // Inside a <label> (e.g. Exit Plan) a click would otherwise toggle the
          // adjacent checkbox when the user only wanted the definition.
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            toggle();
          }
        }}
        className="inline-flex cursor-help items-center gap-1 border-b border-dotted border-slate-500/70 transition hover:border-cyan-400 focus:border-cyan-400 focus:outline-none"
      >
        {term.label}
        {showPlain && (
          <span className="font-sans text-[9px] font-medium normal-case tracking-normal text-slate-500">
            · {term.plain}
          </span>
        )}
        {showIcon && (
          <HelpCircle className="h-3 w-3 shrink-0 text-slate-400 transition group-hover:text-cyan-400" />
        )}
      </span>

      <span
        role="tooltip"
        className={`absolute bottom-full z-[80] mb-2 w-[min(18rem,calc(100vw-2rem))] rounded-lg border border-slate-700 bg-[#0F1520] p-2.5 text-left text-[11px] leading-relaxed text-slate-200 shadow-2xl transition-all ${alignClass} ${
          open ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      >
        <span className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-400">
          <span>{term.label}</span>
          <Link
            href={`/glossary#${term.key}`}
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 underline hover:text-emerald-400"
          >
            Glossary →
          </Link>
        </span>
        <span className="mb-1 block rounded bg-emerald-500/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-emerald-300">
          In plain English: {term.plain}
        </span>
        <span className="block text-slate-200">{term.definition}</span>
        <span className="mt-1.5 block border-t border-slate-800 pt-1 font-mono text-[10px] text-slate-400">
          Ex: {term.example}
        </span>
      </span>
    </span>
  );
}
