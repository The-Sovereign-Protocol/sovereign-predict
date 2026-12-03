'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Bell,
  BookOpen,
  KeyRound,
  Plus,
  Shield,
} from 'lucide-react';
import { OgPassStatus, hasOgAccess } from '@/lib/ogPass';

const WalletMultiButtonDynamic = dynamic(
  async () => (await import('@solana/wallet-adapter-react-ui')).WalletMultiButton,
  {
    ssr: false,
    loading: () => (
      <div className="h-9 w-28 animate-pulse rounded-xl border border-cyan-400/30 bg-white/5" />
    ),
  }
);

export type HeaderTab = 'screener' | 'binary' | 'perps' | 'portfolio';

interface HeaderBarProps {
  activeTab: HeaderTab;
  onSelectTab: (tab: HeaderTab) => void;
  balanceUsd: number;
  onOpenDeposit: () => void;
  shieldedMode: boolean;
  onToggleShielded: () => void;
  activeAlertsCount: number;
  unreadEventsCount: number;
  onOpenAlerts: () => void;
  ogStatus: OgPassStatus;
  onOpenOgModal: () => void;
}

export function HeaderBar({
  activeTab,
  onSelectTab,
  balanceUsd,
  onOpenDeposit,
  shieldedMode,
  onToggleShielded,
  activeAlertsCount,
  unreadEventsCount,
  onOpenAlerts,
  ogStatus,
  onOpenOgModal,
}: HeaderBarProps) {
  const ogUnlocked = hasOgAccess(ogStatus);

  const tabs: Array<{ id: HeaderTab; label: string }> = [
    { id: 'screener', label: 'Screener' },
    { id: 'binary', label: 'Markets' },
    { id: 'perps', label: 'Perps' },
    { id: 'portfolio', label: 'Portfolio' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07070D]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[60px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Sovereign Predict Brand + Clean Non-Clipped Nav */}
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <div className="relative h-9 w-9 overflow-hidden rounded-xl border border-[#00F0FF]/45 bg-[#0D0B1A] shadow-[0_0_20px_rgba(0,240,255,0.2)] transition-transform group-hover:scale-105">
              <img
                src="/images/logo-square.png"
                alt="Sovereign Predict"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-sm font-bold tracking-[0.08em] text-white">
                SOVEREIGN PREDICT
              </span>
              <span className="hidden rounded-full border border-[#14F195]/35 bg-[#14F195]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#14F195] xl:inline-flex">
                DEVNET
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  activeTab === tab.id
                    ? 'border border-[#00F0FF]/45 bg-[#00F0FF]/15 text-[#00F0FF]'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <Link
              href="/glossary"
              className="hidden items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-[#00F0FF] sm:inline-flex"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#B829EA]" />
              <span>Glossary</span>
            </Link>
          </nav>
        </div>

        {/* Right: Clean Compact Controls — Zero Clipping */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Smart Alerts Bell */}
          <button
            type="button"
            onClick={onOpenAlerts}
            title="Smart Pattern Alerts"
            className="relative inline-flex h-9 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 font-mono text-xs text-slate-200 transition hover:border-[#00F0FF]/40 active:scale-95"
          >
            <Bell className="h-3.5 w-3.5 text-amber-400" />
            <span className="tabular-nums">{activeAlertsCount}</span>
            {unreadEventsCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#14F195] px-1 font-mono text-[9px] font-bold text-black">
                {unreadEventsCount}
              </span>
            )}
          </button>

          {/* Balance + Deposit */}
          <button
            type="button"
            onClick={onOpenDeposit}
            title="Available Balance & Devnet Faucet"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 font-mono text-xs font-bold text-white transition hover:border-[#00F0FF]/45 active:scale-95 tabular-nums"
          >
            <span>${balanceUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
            <Plus className="h-3.5 w-3.5 text-[#00F0FF]" />
          </button>

          {/* Shielded Mode Toggle */}
          <button
            type="button"
            onClick={onToggleShielded}
            title={shieldedMode ? 'Sovereign Shield Active (Click to disable)' : 'Enable Sovereign Shield'}
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 ${
              shieldedMode
                ? 'border-[#14F195]/50 bg-[#14F195]/15 text-[#14F195]'
                : 'border-white/10 bg-white/[0.04] text-slate-400 hover:text-white'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Shield {shieldedMode ? 'ON' : 'OFF'}</span>
          </button>

          {/* OG Pass */}
          <button
            type="button"
            onClick={onOpenOgModal}
            title="Sovereign OG Pass Utility"
            className={`hidden h-9 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 md:inline-flex ${
              ogUnlocked
                ? 'border-[#B829EA]/60 bg-[#B829EA]/20 text-[#e5a8ff]'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-[#B829EA]/50'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{ogUnlocked ? 'OG Active' : 'OG Pass'}</span>
          </button>

          <WalletMultiButtonDynamic className="sp-wallet-btn" />
        </div>
      </div>
    </header>
  );
}
