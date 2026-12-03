'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Search } from 'lucide-react';
import { ALL_TERM_KEYS, TERMS_REGISTRY } from '@/config/terms';

export function GlossaryView() {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_TERM_KEYS.map((k) => TERMS_REGISTRY[k]).filter((t) => {
      if (!q) return true;
      return (
        t.fireLabel.toLowerCase().includes(q) ||
        t.definition.toLowerCase().includes(q) ||
        t.whereUsed.toLowerCase().includes(q)
      );
    });
  }, [query]);

  return (
    <div className="min-h-screen text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07070D]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[60px] max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="clay-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-xs text-slate-300 hover:text-[#00F0FF]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Terminal
            </Link>
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-cyan-400" />
              <h1 className="font-mono text-sm font-bold text-white">
                Sovereign Protocol Glossary
              </h1>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-slate-300">
              Single source of truth generated from{' '}
              <code className="rounded bg-[#0F1520] px-1.5 py-0.5 font-mono text-xs text-cyan-300">
                src/config/terms.ts
              </code>
              . Click any anchor to copy or bookmark directly.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search terms…"
              className="w-full rounded-xl border border-[#1E293B] bg-[#0F1520] py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-500/50"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((item) => {
            return (
              <article
                key={item.key}
                id={item.key}
                className="glass-card scroll-mt-20 rounded-2xl p-4 transition hover:border-[#00F0FF]/45"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <a
                    href={`#${item.key}`}
                    className="font-mono text-sm font-bold text-cyan-300 hover:underline"
                  >
                    {item.fireLabel}
                  </a>
                </div>
                <p className="text-xs leading-relaxed text-slate-200">{item.definition}</p>
                <div className="mt-3 space-y-1 border-t border-[#1E293B] pt-2 font-mono text-[10px] text-slate-400">
                  <div>
                    <span className="text-slate-500">Where used:</span> {item.whereUsed}
                  </div>
                  <div>
                    <span className="text-emerald-400">Example:</span> {item.example}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
