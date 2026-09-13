import { create } from 'zustand';
export const usePresentationStore = create<{ ready: boolean; setReady: (ready: boolean) => void }>(set => ({
  ready: false, setReady: ready => set({ ready }),
}));
