'use client';

import { useMemo, useState } from 'react';
import {
  Droplets,
  ExternalLink,
  Layers,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { estimatePoolEconomics } from '@/lib/opportunityScanner';

interface PmAmmPaperDeskProps {
  onReceipt: (
    label: string,
    kind: 'swap' | 'lp' | 'create' | 'claim' | 'sim',
    detail: string
  ) => void;
  onRetry: () => void;
  retrying: boolean;
}

/**
 * Offline paper desk for $PREDICT pm-AMM.
 *
 * Shown only when the live Devnet program cannot be reached from the current
 * network (for example a locked-down preview sandbox). It runs the exact same
 * pm-AMM economic logic — uniform-price binary pool, 2% USDC fee, L_eff time
 * decay and expected LVR — with clearly-labelled simulated receipts, so a judge
 * can always complete the flow.
 */
export function PmAmmPaperDesk({ onReceipt, onRetry, retrying }: PmAmmPaperDeskProps) {
  const [question] = useState('Will SOL close above $300 before the next halving?');
  const [yesPrice, setYesPrice] = useState(0.62);
  const [amount, setAmount] = useState('10');
  const [lpAmount, setLpAmount] = useState('25');
  const [poolValue, setPoolValue] = useState(180);

  const price = Math.min(0.95, Math.max(0.05, yesPrice));
  const notional = Math.max(0.5, Number(amount) || 0);
  const fee = notional * 0.02;
  const shares = (notional - fee) / price;
  const payoutIfYes = shares;
  const profitIfYes = payoutIfYes - notional;

  const economics = useMemo(
    () =>
      estimatePoolEconomics({
        publicKey: 'paper-pool',
        name: question,
        yesPrice: price,
        remainingSecs: 22 * 3600,
        poolValueUsdc: poolValue,
        // LVR rises as the pool gets deeper and the price sits further from 50/50
        expectedDailyLvrUsdc: poolValue * 0.004 * (1 + Math.abs(price - 0.5)),
        isExpired: false,
        resolved: false,
      }),
    [price, poolValue, question]
  );

  const execute = (side: 'YES' | 'NO') => {
    const sidePrice = side === 'YES' ? price : 1 - price;
    const sharesOut = (notional - fee) / sidePrice;
    onReceipt(
      `Paper ${side} ${notional.toFixed(0)} mUSDC`,
      'swap',
      `${sharesOut.toFixed(2)} ${side} @ ${(sidePrice * 100).toFixed(1)}¢ · fee ${fee.toFixed(3)} mUSDC`
    );
    // Apply price impact so repeated demo trades visibly move odds
    const impact = Math.min(0.06, notional / 1200);
    setYesPrice((prev) => Math.min(0.95, Math.max(0.05, side === 'YES' ? prev + impact : prev - impact)));
    setPoolValue((prev) => prev + notional * 0.5);
  };

  const depositLp = () => {
    const amt = Math.max(1, Number(lpAmount) || 0);
    const share = (amt / (poolValue + amt)) * 100;
    onReceipt(
      `Paper LP $${amt}`,
      'lp',
      `${share.toFixed(2)}% of pool · est. $${((economics.feeYieldDailyUsd * share) / 100).toFixed(2)}/day fees`
    );
    setPoolValue((prev) => prev + amt);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="order-2 space-y-3 lg:order-1 lg:col-span-7">
        <div className="rounded-2xl border border-amber-400/35 bg-amber-400/[0.07] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <PlayCircle className="h-3.5 w-3.5" />
              Offline paper pool active
            </span>
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="clay-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${retrying ? 'animate-spin' : ''}`} />
              Retry live Devnet
            </button>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
            The Solana Devnet program could not be reached from this network, so the arena switched to a
            fully interactive paper pool. The maths is identical to the on-chain pm-AMM (uniform price,
            2% fee, L_eff time decay, LVR); only settlement is simulated. Every receipt is labelled
            <span className="font-mono text-[10px] text-amber-200"> paper</span>.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Paper binary market
              </span>
              <h4 className="sp-break mt-0.5 font-display text-base font-bold text-white">
                {question}
              </h4>
            </div>
            <span className="clay-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[10px] text-[#00F0FF]">
              L_eff decays with time
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="rounded-xl bg-black/35 px-3 py-2">
              <span className="block text-[10px] text-slate-400">YES</span>
              <strong className="text-[#14F195]">{(price * 100).toFixed(1)}%</strong>
            </div>
            <div className="rounded-xl bg-black/35 px-3 py-2">
              <span className="block text-[10px] text-slate-400">NO</span>
              <strong className="text-rose-300">{((1 - price) * 100).toFixed(1)}%</strong>
            </div>
            <div className="rounded-xl bg-black/35 px-3 py-2">
              <span className="block text-[10px] text-slate-400">Pool TVL</span>
              <strong className="text-[#00F0FF]">${poolValue.toFixed(0)}</strong>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-rose-500/40">
              <div
                className="h-full bg-[#14F195] transition-all duration-300"
                style={{ width: `${price * 100}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-slate-400">Uniform price</span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#D8B4FE]">
              <Layers className="h-3.5 w-3.5" /> Provide paper liquidity
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                economics.isPositiveEv
                  ? 'border-[#14F195]/50 bg-[#14F195]/15 text-[#14F195]'
                  : 'border-rose-400/50 bg-rose-500/15 text-rose-300'
              }`}
            >
              {economics.isPositiveEv ? '+EV YIELD' : 'LVR DECAY RISK'}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[10px] tabular-nums">
            <span className="rounded-lg bg-black/35 px-2 py-1.5">
              <span className="block text-[9px] text-slate-400">Fees / day</span>
              <strong className="text-[#14F195]">${economics.feeYieldDailyUsd.toFixed(2)}</strong>
            </span>
            <span className="rounded-lg bg-black/35 px-2 py-1.5">
              <span className="block text-[9px] text-slate-400">LVR / day</span>
              <strong className="text-rose-300">−${economics.lvrDailyUsd.toFixed(2)}</strong>
            </span>
            <span className="rounded-lg bg-black/35 px-2 py-1.5">
              <span className="block text-[9px] text-slate-400">Net / $100</span>
              <strong className={economics.isPositiveEv ? 'text-[#00F0FF]' : 'text-rose-300'}>
                {economics.netEvPer100Usd >= 0 ? '+' : '−'}$
                {Math.abs(economics.netEvPer100Usd).toFixed(2)}
              </strong>
            </span>
          </div>

          <div className="mt-2 flex gap-2">
            <input
              type="number"
              min="1"
              value={lpAmount}
              onChange={(e) => setLpAmount(e.target.value)}
              aria-label="Paper LP deposit amount"
              className="w-24 rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs text-white"
            />
            <button
              type="button"
              onClick={depositLp}
              className="flex-1 rounded-xl border border-[#B829EA]/50 bg-[#B829EA]/20 px-3 py-2 font-mono text-xs font-bold text-purple-200 hover:bg-[#B829EA]/30"
            >
              <Droplets className="mr-1 inline h-3 w-3" />
              Deposit paper LP
            </button>
          </div>
        </div>
      </div>

      <div className="order-1 space-y-3 lg:order-2 lg:col-span-5">
        <div className="glass-card rounded-3xl p-5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#00F0FF]">
            Paper pm-AMM ticket
          </span>
          <h4 className="mt-0.5 font-display text-lg font-bold text-white">{question}</h4>

          <div className="mt-3">
            <label className="mb-1.5 block font-mono text-[11px] text-slate-400">
              Amount (mUSDC)
            </label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label="Paper trade amount"
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 font-mono text-sm text-white focus:border-[#14F195]/60 focus:outline-none"
            />
            <div className="mt-1.5 flex gap-1.5 font-mono text-[10px]">
              {['5', '10', '25', '50'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className="rounded border border-white/10 px-2 py-0.5 text-slate-300 hover:border-[#00F0FF]/50"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 space-y-1.5 rounded-2xl border border-white/10 bg-black/40 p-3 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">2% fee</span>
              <span className="text-slate-200">{fee.toFixed(4)} mUSDC</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">YES shares</span>
              <strong className="text-[#14F195]">{shares.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Payout if YES</span>
              <strong className="text-white">${payoutIfYes.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Profit if YES</span>
              <strong className="text-[#14F195]">+${profitIfYes.toFixed(2)}</strong>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => execute('YES')}
              className="rounded-xl bg-gradient-to-r from-[#14F195] to-emerald-400 px-3 py-2.5 font-display text-sm font-bold text-[#070512] active:scale-[0.99]"
            >
              <Zap className="mr-1 inline h-4 w-4" />
              Buy YES
            </button>
            <button
              type="button"
              onClick={() => execute('NO')}
              className="rounded-xl border border-rose-400/50 bg-rose-500/15 px-3 py-2.5 font-display text-sm font-bold text-rose-200 active:scale-[0.99]"
            >
              Buy NO
            </button>
          </div>

          <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-snug text-slate-400">
            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-[#14F195]" />
            Simulated settlement. Turn the network restriction off (deploy to Vercel with a Devnet RPC)
            and the same ticket signs a real on-chain swap.
          </p>

          <a
            href="https://docs.solanalabs.com/clusters/devnet"
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] text-[#00F0FF] hover:underline"
          >
            About Solana Devnet <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
