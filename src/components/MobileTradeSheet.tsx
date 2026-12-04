'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface MobileTradeSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

/**
 * Bottom-sheet container for the order ticket on phones/tablets.
 * Desktop keeps the sticky right rail, so this is `lg:hidden` by design.
 */
const DESKTOP_QUERY = '(min-width: 1024px)';

export function MobileTradeSheet({ open, onClose, title = 'Trade ticket', children }: MobileTradeSheetProps) {
  // Desktop has its own sticky ticket rail. Rendering the sheet there used to
  // lock body scroll through a CSS-hidden overlay, which froze the whole page.
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(DESKTOP_QUERY);
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Lock body scroll + close on Escape while the sheet is up
  useEffect(() => {
    if (!open || isDesktop) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, isDesktop]);

  if (!open || isDesktop) return null;

  return (
    <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="sp-sheet absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-3xl border-t border-[#00F0FF]/25 bg-[#0B0A16] shadow-[0_-20px_60px_rgba(0,0,0,0.7)]">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-t-3xl border-b border-white/10 bg-[#0B0A16]/95 px-4 py-2.5 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-1.5 w-8 shrink-0 rounded-full bg-white/25" aria-hidden="true" />
            <span className="truncate font-mono text-[11px] font-bold uppercase tracking-wider text-slate-200">
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade ticket"
            className="rounded-lg border border-white/15 p-1.5 text-slate-300 active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-3 pb-24 pt-3">{children}</div>
      </div>
    </div>
  );
}
