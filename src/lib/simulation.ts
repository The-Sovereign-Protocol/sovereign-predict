'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { closePaperPosition as closePure, openPaperPosition as openPure } from './simulationCore';

export const SIMULATION_LABEL = 'Simulation Mode (paper trading)' as const;
export const SIMULATION_BANNER = 'SIMULATION — trades are not on-chain' as const;
export const SIMULATION_STORAGE_KEY = 'sp-simulation-paper-v1';

export type PaperMarketKind = 'TOKEN_USD' | 'POLY_YES' | 'POLY_NO';

export interface PaperPosition {
  id: string;
  kind: PaperMarketKind;
  marketId: string;
  symbol: string;
  question: string;
  /** Token quantity for TOKEN_USD; YES/NO shares for Polymarket paper positions. */
  quantity: number;
  /** USD per token, or USD per outcome share. */
  entryPrice: number;
  costUsdc: number;
  openedAt: number;
  simulated: true;
}

export interface PaperState {
  enabled: boolean;
  startingBalanceUsdc: number;
  cashUsdc: number;
  positions: PaperPosition[];
  createdAt: number;
}

const DEFAULT_STATE: PaperState = {
  enabled: false,
  startingBalanceUsdc: 10_000,
  cashUsdc: 10_000,
  positions: [],
  createdAt: 0,
};

function sanitize(raw: unknown): PaperState {
  if (!raw || typeof raw !== 'object') return DEFAULT_STATE;
  const value = raw as Partial<PaperState>;
  const starting = Number(value.startingBalanceUsdc);
  const cash = Number(value.cashUsdc);
  return {
    enabled: value.enabled === true,
    startingBalanceUsdc:
      Number.isFinite(starting) && starting > 0 ? starting : DEFAULT_STATE.startingBalanceUsdc,
    cashUsdc: Number.isFinite(cash) && cash >= 0 ? cash : DEFAULT_STATE.cashUsdc,
    positions: Array.isArray(value.positions)
      ? value.positions.filter(
          (p): p is PaperPosition =>
            Boolean(p) &&
            p.simulated === true &&
            typeof p.id === 'string' &&
            typeof p.marketId === 'string' &&
            Number.isFinite(p.quantity) &&
            Number.isFinite(p.entryPrice)
        )
      : [],
    createdAt: Number(value.createdAt) || 0,
  };
}

interface SimulationContextValue {
  state: PaperState;
  setEnabled: (enabled: boolean) => void;
  setStartingBalance: (amount: number) => void;
  resetPaper: () => void;
  openPaperPosition: (input: {
    kind: PaperMarketKind;
    marketId: string;
    symbol: string;
    question: string;
    quantity: number;
    price: number;
  }) => { ok: boolean; error?: string };
  closePaperPosition: (id: string, markPrice: number) => void;
}

const SimulationContext = createContext<SimulationContextValue | null>(null);

export function SimulationProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PaperState>(DEFAULT_STATE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SIMULATION_STORAGE_KEY);
      if (raw) setState(sanitize(JSON.parse(raw)));
    } catch {
      // A corrupt local paper state starts from the visible paper balance.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(SIMULATION_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be unavailable in private windows; in-memory state still works.
    }
  }, [state, loaded]);

  const setEnabled = useCallback((enabled: boolean) => {
    setState((prev) => ({ ...prev, enabled }));
  }, []);

  const setStartingBalance = useCallback((amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    setState((prev) => ({
      ...prev,
      startingBalanceUsdc: amount,
      cashUsdc: amount,
      positions: [],
      createdAt: Date.now(),
    }));
  }, []);

  const resetPaper = useCallback(() => {
    setState((prev) => ({
      ...prev,
      cashUsdc: prev.startingBalanceUsdc,
      positions: [],
      createdAt: Date.now(),
    }));
  }, []);

  const openPaperPosition = useCallback(
    (input: {
      kind: PaperPosition['kind'];
      marketId: string;
      symbol: string;
      question: string;
      quantity: number;
      price: number;
    }) => {
      const result = openPure(state, input);
      if (result.ok) setState(result.state);
      return { ok: result.ok, error: result.error };
    },
    [state]
  );

  const closePaperPosition = useCallback((id: string, markPrice: number) => {
    setState((prev) => closePure(prev, id, markPrice).state);
  }, []);

  const value = useMemo(
    () => ({
      state,
      setEnabled,
      setStartingBalance,
      resetPaper,
      openPaperPosition,
      closePaperPosition,
    }),
    [state, setEnabled, setStartingBalance, resetPaper, openPaperPosition, closePaperPosition]
  );

  return React.createElement(SimulationContext.Provider, { value }, children);
}

export function useSimulation(): SimulationContextValue {
  const ctx = useContext(SimulationContext);
  if (!ctx) throw new Error('useSimulation must be used inside SimulationProvider');
  return ctx;
}

export { markPriceFor } from './simulationCore';
