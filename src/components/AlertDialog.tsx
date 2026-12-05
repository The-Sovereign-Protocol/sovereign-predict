'use client';

import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect } from 'react';

export interface AlertAction {
  label: string;
  href?: string;
  onClick?: () => void;
  tone?: 'primary' | 'ghost';
}

export interface AlertSpec {
  kind: 'error' | 'info' | 'success';
  title: string;
  message: string;
  detail?: string;
  actions?: AlertAction[];
}

/**
 * Blocking popup for trade failures.
 *
 * Inline banners sit above the fold while you are looking at the execute button,
 * so a rejected swap read as "nothing happened". Anything that stops an on-chain
 * fill now surfaces here, in front of the thumb that pressed the button.
 */
export function AlertDialog({ alert, onClose }: { alert: AlertSpec | null; onClose: () => void }) {
  useEffect(() => {
    if (!alert) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [alert, onClose]);

  if (!alert) return null;

  const isError = alert.kind === 'error';
  const isSuccess = alert.kind === 'success';
  const Icon = isError ? AlertTriangle : isSuccess ? CheckCircle2 : Info;
  const accent = isError ? '#FB7185' : isSuccess ? '#14F195' : '#00F0FF';

  return (
    <div
      className="fixed inset-0 z-[140] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label={alert.title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-white/12 bg-[#0B0F18] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[0_24px_80px_rgba(0,0,0,0.65)] sm:rounded-3xl sm:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: `${accent}1F`, border: `1px solid ${accent}59` }}
          >
            <Icon className="h-4.5 w-4.5" style={{ color: accent }} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-bold leading-snug text-white">{alert.title}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-300">{alert.message}</p>
            {alert.detail && (
              <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[10px] leading-relaxed text-slate-400">
                {alert.detail}
              </pre>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss"
            className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
          {(alert.actions ?? [{ label: 'Got it', tone: 'primary' as const }]).map((action) =>
            action.href ? (
              <a
                key={action.label}
                href={action.href}
                target={action.href.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer"
                onClick={onClose}
                className={`flex-1 rounded-xl px-3 py-2.5 text-center font-mono text-xs font-bold active:scale-[0.98] ${
                  action.tone === 'ghost'
                    ? 'border border-white/15 text-slate-300'
                    : 'text-[#070512]'
                }`}
                style={action.tone === 'ghost' ? undefined : { backgroundColor: accent }}
              >
                {action.label}
              </a>
            ) : (
              <button
                key={action.label}
                type="button"
                onClick={() => {
                  action.onClick?.();
                  onClose();
                }}
                className={`flex-1 rounded-xl px-3 py-2.5 font-mono text-xs font-bold active:scale-[0.98] ${
                  action.tone === 'ghost'
                    ? 'border border-white/15 text-slate-300'
                    : 'text-[#070512]'
                }`}
                style={action.tone === 'ghost' ? undefined : { backgroundColor: accent }}
              >
                {action.label}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
