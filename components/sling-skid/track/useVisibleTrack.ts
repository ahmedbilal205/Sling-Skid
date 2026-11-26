import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/gameStore';
import { visibleTrackSegments } from './visibleScenery';

/** Keep geometry and instance buffers intact when only the hidden tail changes. */
export function useVisibleTrack() {
  return useGameStore(useShallow(visibleTrackSegments));
}
