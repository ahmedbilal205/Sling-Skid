import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/gameStore';

/** Keep geometry and instance buffers intact when only the hidden tail changes. */
export function useVisibleTrack() {
  return useGameStore(useShallow(s => s.segments.slice(Math.max(0, s.currentSegmentIndex - 2), s.currentSegmentIndex + 10)));
}
