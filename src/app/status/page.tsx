'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';

interface FeedProbe {
  id: string;
  name: string;
  endpoint: string;
  ok: boolean;
  latencyMs: number;
  httpStatus: number | null;
  error: string | null;
  lastSuccessAt: number | null;
  checkedAt: number;
  note: string;
}

interface StatusPayload {
  ok: boolean;
  checkedAt: number;
  feeds: FeedProbe[];
  note: string;
  environment: {
    heliusMainnetConfigured: boolean;
    heliusDevnetConfigured: boolean;
  };
}

function formatTime(ts: number | null): string {
  if (!ts) return 'No successful fetch recorded';
  return `${new Date(ts).toLocaleTimeString()} (${Math.max(0, Math.floor((Date.now() - ts) / 1000))}s ago)`;
}

export default function FeedStatusPage() {
  const [payload, setPayload] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`/api/status HTTP ${res.status}`);
      setPayload((await res.json()) as StatusPayload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status probe failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div className="min-h-screen bg-[#07070D] text-slate-100">
      <main className="mx-auto max-w-[1100px] space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-xs text-slate-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Terminal
            </Link>
            <div>
              <h1 className="font-display text-xl font-bold text-white">Live Feed Status</h1>
              <p className="font-mono text-[11px] text-slate-400">
                Real server-side probes · no cached "healthy" badge
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="clay-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-mono text-xs text-[#00F0FF] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Probe now
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 font-mono text-xs text-rose-200">
            Status endpoint failed: {error}
          </div>
        )}

        <div className="grid gap-3">
          {(payload?.feeds ?? []).map((feed) => (
            <article key={feed.id} className="glass-card rounded-2xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    {feed.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-[#14F195]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-300" />
                    )}
                    <h2 className="font-mono text-sm font-bold text-white">{feed.name}</h2>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
                        feed.ok
                          ? 'bg-[#14F195]/15 text-[#14F195]'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {feed.ok ? 'OK' : 'FAIL'}
                    </span>
                  </div>
                  <p className="mt-1 break-all font-mono text-[10px] text-slate-500">
                    {feed.endpoint}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">{feed.note}</p>
                </div>
                <div className="text-right font-mono text-[10px] text-slate-400">
                  <p>
                    Latency:{' '}
                    <span className="text-slate-200">{feed.latencyMs}ms</span>
                  </p>
                  <p>
                    HTTP:{' '}
                    <span className="text-slate-200">{feed.httpStatus ?? '—'}</span>
                  </p>
                  <p>
                    Last success:{' '}
                    <span className={feed.lastSuccessAt ? 'text-[#14F195]' : 'text-amber-300'}>
                      {formatTime(feed.lastSuccessAt)}
                    </span>
                  </p>
                </div>
              </div>
              {feed.error && (
                <p className="mt-2 rounded-lg border border-rose-400/20 bg-rose-500/5 px-3 py-2 font-mono text-[10px] text-rose-200">
                  {feed.error}
                </p>
              )}
            </article>
          ))}
          {!payload && !error && (
            <div className="glass-card rounded-2xl p-8 text-center font-mono text-xs text-slate-400">
              Probing live sources…
            </div>
          )}
        </div>

        {payload && (
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4 font-mono text-[10px] leading-relaxed text-slate-400">
            <p>{payload.note}</p>
            <p className="mt-1">
              Mainnet RPC env configured:{' '}
              {payload.environment.heliusMainnetConfigured ? 'yes' : 'no'} · Devnet RPC env
              configured: {payload.environment.heliusDevnetConfigured ? 'yes' : 'no'}
            </p>
            <p className="mt-1">
              Execution boundary: this page checks read-only HTTP/JSON-RPC reachability. It does not
              sign or send transactions.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}