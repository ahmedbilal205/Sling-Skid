import { create } from 'zustand';
export const usePresentationStore = create<{
  ready: boolean; setReady: (ready: boolean) => void;
  carStatus: 'loading' | 'ready' | 'error'; setCarStatus: (status: 'loading' | 'ready' | 'error') => void;
  buildingsStatus: 'loading' | 'ready' | 'error'; setBuildingsStatus: (status: 'loading' | 'ready' | 'error') => void;
  slingStatus: 'loading' | 'ready' | 'error'; setSlingStatus: (status: 'loading' | 'ready' | 'error') => void;
  treesStatus: 'loading' | 'ready' | 'error'; setTreesStatus: (status: 'loading' | 'ready' | 'error') => void;
}>(set => ({
  ready: false, setReady: ready => set({ ready }),
  carStatus: 'loading', setCarStatus: carStatus => set({ carStatus }),
  buildingsStatus: 'loading', setBuildingsStatus: buildingsStatus => set({ buildingsStatus }),
  slingStatus: 'loading', setSlingStatus: slingStatus => set({ slingStatus }),
  treesStatus: 'loading', setTreesStatus: treesStatus => set({ treesStatus }),
}));
