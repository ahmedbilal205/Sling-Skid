import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { getGameRuntimeState } from '../store/gameStore';
import type { GameEvent } from '../store/types';
/** Every consumer has its own cursor. Events survive throttled UI publications. */
export function useGameEvents(onEvent: (event: GameEvent) => void) {
  const cursor = useRef(0);
  const callback = useRef(onEvent);
  useLayoutEffect(() => { callback.current = onEvent; }, [onEvent]);
  useFrame(() => {
    for (const event of getGameRuntimeState().events) {
      if (event.id <= cursor.current) continue;
      cursor.current = event.id;
      callback.current(event);
    }
  }, -20);
}
