'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, ExternalLink, Info, Loader2, X } from 'lucide-react';

export type ToastKind = 'pending' | 'success' | 'error' | 'info';

export interface ToastLink {
  href: string;
  label: string;
}

interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
  /** Proof link — e.g. the Solscan page for a confirmed signature. */
  link?: ToastLink;
}

interface ToastApi {
  /** Start a spinner toast and keep it until `settle` is called. */
  pending: (title: string, detail?: string) => string;
  /** Replace a pending toast with a final state. */
  settle: (
    id: string,
    kind: Exclude<ToastKind, 'pending'>,
    title: string,
    detail?: string,
    link?: ToastLink
  ) => void;
  success: (title: string, detail?: string, link?: ToastLink) => string;
  error: (title: string, detail?: string) => string;
  info: (title: string, detail?: string, link?: ToastLink) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const AUTO_DISMISS: Record<Exclude<ToastKind, 'pending'>, number> = {
  success: 4200,
  info: 5000,
  error: 7000,
};

/**
 * Every trade click gets an answer. Without this the execution button looked
 * dead for a second or two, so people tapped it repeatedly and opened several
 * positions. Toasts are the acknowledgement channel: pending → settled.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    setMounted(true);
    const map = timers.current;
    return () => {
      map.forEach((t) => clearTimeout(t));
      map.clear();
      setMounted(false);
    };
  }, []);

  const clearTimer = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer]
  );

  const push = useCallback(
    (item: Omit<ToastItem, 'id'>) => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...item, id }]);
      if (item.kind !== 'pending') {
        const timer = setTimeout(() => dismiss(id), AUTO_DISMISS[item.kind]);
        timers.current.set(id, timer);
      }
      return id;
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      pending: (title, detail) => push({ kind: 'pending', title, detail }),
      settle: (id, kind, title, detail, link) => {
        clearTimer(id);
        setToasts((prev) =>
          prev.map((t) => (t.id === id ? { ...t, kind, title, detail, link } : t))
        );
        const timer = setTimeout(() => dismiss(id), AUTO_DISMISS[kind]);
        timers.current.set(id, timer);
      },
      success: (title, detail, link) => push({ kind: 'success', title, detail, link }),
      error: (title, detail) => push({ kind: 'error', title, detail }),
      info: (title, detail, link) => push({ kind: 'info', title, detail, link }),
      dismiss,
    }),
    [push, clearTimer, dismiss]
  );

  const tone: Record<ToastKind, string> = {
    pending: 'border-[#00F0FF]/40 bg-[#0B1220] text-cyan-100',
    success: 'border-[#14F195]/45 bg-[#0B1A16] text-[#14F195]',
    error: 'border-rose-400/45 bg-[#1A0B12] text-rose-200',
    info: 'border-white/15 bg-[#0B0A16] text-slate-200',
  };

  const overlay =
    mounted &&
    createPortal(
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-[90] flex flex-col items-center gap-2 px-3 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:items-end lg:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-3 py-2.5 shadow-2xl backdrop-blur-md ${tone[toast.kind]}`}
            role={toast.kind === 'error' ? 'alert' : 'status'}
          >
            <span className="mt-0.5 shrink-0">
              {toast.kind === 'pending' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : toast.kind === 'success' ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : toast.kind === 'error' ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <Info className="h-4 w-4" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-bold leading-snug">{toast.title}</span>
              {toast.detail && (
                <span className="mt-0.5 block break-all text-[10.5px] leading-snug opacity-80">
                  {toast.detail}
                </span>
              )}
              {toast.link && (
                <a
                  href={toast.link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 rounded-md border border-current/30 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold underline decoration-dotted"
                >
                  {toast.link.label} <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md p-0.5 opacity-60 transition hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>,
      document.body
    );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {overlay}
    </ToastContext.Provider>
  );
}

const NOOP: ToastApi = {
  pending: () => '',
  settle: () => {},
  success: () => '',
  error: () => '',
  info: () => '',
  dismiss: () => {},
};

/** Safe outside the provider (e.g. during SSR of a shared component). */
export function useToast(): ToastApi {
  return useContext(ToastContext) ?? NOOP;
}
