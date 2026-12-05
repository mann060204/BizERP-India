'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';

export type DrawerSizeMode = 'closed' | 'normal' | 'expanded' | 'minimized';

interface EstimationDrawerContextValue {
  mode: DrawerSizeMode;
  isOpen: boolean;
  editingEstimateId: string | null;
  openDrawer: (estimateId?: string | null) => void;
  closeDrawer: () => void;
  minimizeDrawer: () => void;
  toggleExpandDrawer: () => void;
  restoreDrawer: () => void;
  toggleDrawer: () => void;
  setEditingEstimateId: (id: string | null) => void;
  liveSummary: { customerName: string; grandTotal: number };
  setLiveSummary: (s: { customerName: string; grandTotal: number }) => void;
}

const EstimationDrawerContext = createContext<EstimationDrawerContextValue | null>(null);

export function EstimationDrawerProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<DrawerSizeMode>('closed');
  const [lastExpanded, setLastExpanded] = useState<'normal' | 'expanded'>('normal');
  const [editingEstimateId, setEditingEstimateId] = useState<string | null>(null);
  const [liveSummary, setLiveSummary] = useState({ customerName: 'New Estimate', grandTotal: 0 });

  const openDrawer = useCallback((estimateId?: string | null) => {
    if (estimateId !== undefined) setEditingEstimateId(estimateId);
    setMode((prev) => (prev === 'closed' || prev === 'minimized' ? lastExpanded : prev));
  }, [lastExpanded]);

  const closeDrawer = useCallback(() => {
    setMode('closed');
  }, []);

  const minimizeDrawer = useCallback(() => {
    setMode((prev) => {
      if (prev === 'normal' || prev === 'expanded') setLastExpanded(prev);
      return 'minimized';
    });
  }, []);

  const toggleExpandDrawer = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'expanded' ? 'normal' : 'expanded';
      setLastExpanded(next);
      return next;
    });
  }, []);

  const restoreDrawer = useCallback(() => {
    setMode(lastExpanded);
  }, [lastExpanded]);

  const toggleDrawer = useCallback(() => {
    setMode((prev) => (prev === 'closed' ? lastExpanded : 'closed'));
  }, [lastExpanded]);

  return (
    <EstimationDrawerContext.Provider
      value={{
        mode,
        isOpen: mode !== 'closed',
        editingEstimateId,
        openDrawer,
        closeDrawer,
        minimizeDrawer,
        toggleExpandDrawer,
        restoreDrawer,
        toggleDrawer,
        setEditingEstimateId,
        liveSummary,
        setLiveSummary,
      }}
    >
      {children}
    </EstimationDrawerContext.Provider>
  );
}

export function useEstimationDrawer() {
  const ctx = useContext(EstimationDrawerContext);
  if (!ctx) {
    throw new Error('useEstimationDrawer must be used inside EstimationDrawerProvider');
  }
  return ctx;
}
