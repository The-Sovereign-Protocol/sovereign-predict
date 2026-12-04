'use client';

import { Compass, Layers, LineChart, Ticket, Wallet } from 'lucide-react';

export type MobileNavKey = 'discover' | 'markets' | 'pmamm' | 'portfolio';

interface MobileBottomNavProps {
  active: MobileNavKey;
  onSelect: (key: MobileNavKey) => void;
  openPositions: number;
  unrealizedPnlUsd: number;
  onOpenTicket: () => void;
  ticketOpen: boolean;
}

const ITEMS: Array<{ id: MobileNavKey; label: string; Icon: typeof Compass }> = [
  { id: 'discover', label: 'Discover', Icon: Compass },
  { id: 'markets', label: 'Markets', Icon: LineChart },
  { id: 'pmamm', label: 'pm-AMM', Icon: Layers },
  { id: 'portfolio', label: 'Portfolio', Icon: Wallet },
];

/**
 * Thumb-zone navigation for phones. Keeps the primary execution surfaces one
 * tap away instead of forcing users to scroll to the bottom of a 12-col grid.
 */
export function MobileBottomNav({
  active,
  onSelect,
  openPositions,
  unrealizedPnlUsd,
  onOpenTicket,
  ticketOpen,
}: MobileBottomNavProps) {
  const pnlPositive = unrealizedPnlUsd >= 0;

  return (
    <>
      {/* Floating ticket / live PnL pill */}
      {!ticketOpen && openPositions > 0 && (
        <button
          type="button"
          onClick={onOpenTicket}
          className="sp-safe-bottom-offset fixed left-1/2 z-40 inline-flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-full border border-[#00F0FF]/45 bg-[#0B1020]/95 px-3.5 py-2 font-mono text-[11px] font-bold text-white shadow-[0_8px_26px_rgba(0,240,255,0.25)] backdrop-blur lg:hidden"
          aria-label="Open trade ticket"
        >
          <Ticket className="h-3.5 w-3.5 text-[#00F0FF]" />
          {openPositions > 0 ? (
            <span className={pnlPositive ? 'text-[#14F195]' : 'text-rose-300'}>
              {pnlPositive ? '+' : '−'}${Math.abs(unrealizedPnlUsd).toFixed(2)}
            </span>
          ) : (
            <span>Trade ticket</span>
          )}
          {openPositions > 0 && (
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-200">
              {openPositions} open
            </span>
          )}
        </button>
      )}

      <nav
        aria-label="Primary"
        className="sp-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#07070D]/95 backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {ITEMS.map(({ id, label, Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-semibold transition active:scale-95 ${
                  isActive ? 'text-[#00F0FF]' : 'text-slate-400'
                }`}
              >
                {isActive && (
                  <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-[#00F0FF]" />
                )}
                <Icon className="h-[18px] w-[18px]" />
                <span>{label}</span>
                {id === 'portfolio' && openPositions > 0 && (
                  <span className="absolute right-[24%] top-1.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#14F195] px-1 font-mono text-[8px] font-bold text-[#07070D]">
                    {openPositions}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
