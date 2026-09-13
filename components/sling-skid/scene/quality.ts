import { create } from 'zustand';
import { useGameStore } from '../store/gameStore';
export const usePerformanceStore = create<{ degraded: boolean; degrade: () => void }>(set => ({
  degraded: false, degrade: () => set({ degraded: true }),
}));
export function useLowQuality() {
  const preference = useGameStore(s => s.settings.quality);
  const degraded = usePerformanceStore(s => s.degraded);
  return preference === 'low' || (preference === 'auto' && degraded);
}
