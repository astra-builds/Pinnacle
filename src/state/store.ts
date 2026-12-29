import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { loadRecords } from '../data/repository.ts';
import { applyLens, matches } from '../domain/lens.ts';
import { buildModel, type Model } from '../domain/model.ts';
import { planDraft, type DraftLine } from '../domain/plan.ts';
import type { Lens, SkuModel, SkuRecord } from '../domain/types.ts';

export interface PlacedOrder {
  reference: string;
  units: number;
  total: number;
}

interface State {
  lens: Lens;
  /** Quantities the owner set by hand. 0 means "leave this out". */
  overrides: Record<string, number>;
  budget: number | null;
  added: SkuRecord[];
  drawer: string | null;
  palette: boolean;
  placed: PlacedOrder | null;
  setLens: (patch: Lens) => void;
  clearLens: () => void;
  setQty: (code: string, qty: number) => void;
  setBudget: (budget: number) => void;
  resetOrder: () => void;
  setPlaced: (placed: PlacedOrder | null) => void;
  addColourway: (records: SkuRecord[]) => void;
  openSku: (code: string | null) => void;
  setPalette: (open: boolean) => void;
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      lens: {},
      overrides: {},
      budget: null,
      added: [],
      drawer: null,
      palette: false,
      placed: null,
      setLens: (patch) => set((s) => ({ lens: applyLens(s.lens, patch, getModel(s.added).skus) })),
      clearLens: () => set({ lens: {} }),
      setQty: (code, qty) => set((s) => ({ overrides: { ...s.overrides, [code]: Math.max(0, qty) }, placed: null })),
      setBudget: (budget) => set({ budget, placed: null }),
      resetOrder: () => set({ overrides: {}, budget: null, placed: null }),
      setPlaced: (placed) => set({ placed }),
      addColourway: (records) => set((s) => ({ added: [...s.added, ...records] })),
      openSku: (drawer) => set({ drawer }),
      setPalette: (palette) => set({ palette }),
    }),
    {
      name: 'pinnacle',
      partialize: (s) => ({ overrides: s.overrides, budget: s.budget, added: s.added, placed: s.placed }),
    },
  ),
);

let cache: { added: SkuRecord[]; model: Model } | null = null;

function getModel(added: SkuRecord[]): Model {
  if (cache?.added !== added) cache = { added, model: buildModel([...loadRecords(), ...added]) };
  return cache.model;
}

export function useModel(): Model {
  return getModel(useStore((s) => s.added));
}

/** SKUs matching the lens. */
export function useInView(): SkuModel[] {
  const model = useModel();
  const lens = useStore((s) => s.lens);
  return useMemo(() => model.skus.filter((s) => matches(s, lens)), [model, lens]);
}

export type { DraftLine };

export function useDraft() {
  const model = useModel();
  const overrides = useStore((s) => s.overrides);
  const stored = useStore((s) => s.budget);

  return useMemo(
    () => ({ ...planDraft(model, overrides, stored), edited: Object.keys(overrides).length > 0 || stored !== null }),
    [model, overrides, stored],
  );
}
