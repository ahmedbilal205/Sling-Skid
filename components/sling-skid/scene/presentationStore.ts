import { create } from 'zustand';
export const usePresentationStore = create<{
  assetAttempt: number;
  retryAssets: () => void;
  roadsideStatus: 'loading' | 'ready' | 'error';
  garageOpen: boolean;
  ready: boolean; setReady: (ready: boolean) => void;
  carStatus: 'loading' | 'ready' | 'error'; setCarStatus: (status: 'loading' | 'ready' | 'error') => void;
  buildingsStatus: 'loading' | 'ready' | 'error'; setBuildingsStatus: (status: 'loading' | 'ready' | 'error') => void;
  slingStatus: 'loading' | 'ready' | 'error'; setSlingStatus: (status: 'loading' | 'ready' | 'error') => void;
  treesStatus: 'loading' | 'ready' | 'error'; setTreesStatus: (status: 'loading' | 'ready' | 'error') => void;
}>(set => ({
  assetAttempt: 0, roadsideStatus: 'loading', garageOpen: false,
  retryAssets: () => set(s => ({ assetAttempt: s.assetAttempt + 1 })),
  ready: false, setReady: ready => set({ ready }),
  carStatus: 'loading', setCarStatus: carStatus => set({ carStatus }),
  buildingsStatus: 'loading', setBuildingsStatus: buildingsStatus => set({ buildingsStatus }),
  slingStatus: 'loading', setSlingStatus: slingStatus => set({ slingStatus }),
  treesStatus: 'loading', setTreesStatus: treesStatus => set({ treesStatus }),
}));
