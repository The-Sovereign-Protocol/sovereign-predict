import type { PaperPosition, PaperState } from './simulation';

export interface PaperOpenInput {
  kind: PaperPosition['kind'];
  marketId: string;
  symbol: string;
  question: string;
  quantity: number;
  price: number;
}

export interface PaperMutationResult {
  state: PaperState;
  ok: boolean;
  error?: string;
}

/** Pure paper-fill transition. A current live quote is mandatory. */
export function openPaperPosition(
  state: PaperState,
  input: PaperOpenInput,
  now = Date.now()
): PaperMutationResult {
  if (!state.enabled) {
    return { state, ok: false, error: 'Simulation Mode (paper trading) is off' };
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return { state, ok: false, error: 'Quantity must be positive' };
  }
  if (!Number.isFinite(input.price) || input.price <= 0) {
    return { state, ok: false, error: 'A live quote is required for a paper fill' };
  }
  const costUsdc = input.quantity * input.price;
  if (costUsdc > state.cashUsdc) {
    return { state, ok: false, error: 'Insufficient paper USDC' };
  }

  const position: PaperPosition = {
    id: `paper-${now}-${input.marketId.slice(0, 8)}`,
    kind: input.kind,
    marketId: input.marketId,
    symbol: input.symbol,
    question: input.question,
    quantity: input.quantity,
    entryPrice: input.price,
    costUsdc,
    openedAt: now,
    simulated: true,
  };

  return {
    ok: true,
    state: {
      ...state,
      cashUsdc: Number((state.cashUsdc - costUsdc).toFixed(6)),
      positions: [position, ...state.positions],
    },
  };
}

/** Pure close transition. Missing live marks are rejected, never replaced. */
export function closePaperPosition(
  state: PaperState,
  id: string,
  markPrice: number
): PaperMutationResult {
  if (!Number.isFinite(markPrice) || markPrice <= 0) {
    return { state, ok: false, error: 'A current live mark is required to close' };
  }
  const position = state.positions.find((p) => p.id === id);
  if (!position) return { state, ok: false, error: 'Paper position not found' };
  const proceeds = position.quantity * markPrice;
  return {
    ok: true,
    state: {
      ...state,
      cashUsdc: Number((state.cashUsdc + proceeds).toFixed(6)),
      positions: state.positions.filter((p) => p.id !== id),
    },
  };
}

/** Mark from live quotes only. */
export function markPriceFor(
  position: PaperPosition,
  live: { tokenPriceUsd?: number; yesPrice?: number; noPrice?: number }
): number | null {
  if (position.kind === 'TOKEN_USD') {
    return typeof live.tokenPriceUsd === 'number' && live.tokenPriceUsd > 0
      ? live.tokenPriceUsd
      : null;
  }
  if (position.kind === 'POLY_YES') {
    return typeof live.yesPrice === 'number' && live.yesPrice > 0 ? live.yesPrice : null;
  }
  return typeof live.noPrice === 'number' && live.noPrice > 0 ? live.noPrice : null;
}