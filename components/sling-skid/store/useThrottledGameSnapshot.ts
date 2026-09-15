import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useGameStore, type GameState } from './gameStore';

function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== 'object' ||
    a === null ||
    typeof b !== 'object' ||
    b === null
  ) {
    return false;
  }

  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  const bKeys = Object.keys(bRecord);

  if (aKeys.length !== bKeys.length) return false;

  return aKeys.every((key) => Object.is(aRecord[key], bRecord[key]));
}

export function useThrottledGameSnapshot<T>(
  selector: (state: GameState) => T,
  fps = 10,
): T {
  const selectorRef = useRef(selector);
  const [value, setValue] = useState(() => selector(useGameStore.getState()));
  const valueRef = useRef(value);
  const dirtyRef = useRef(false);

  useLayoutEffect(() => { selectorRef.current = selector; }, [selector]);

  useEffect(() => {
    const unsubscribe = useGameStore.subscribe((next, previous) => {
      dirtyRef.current = true;
      if (next.phase !== previous.phase || next.runId !== previous.runId) {
        const selected = selectorRef.current(next);
        valueRef.current = selected;
        setValue(selected);
        dirtyRef.current = false;
      }
    });
    const interval = setInterval(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;

      const next = selectorRef.current(useGameStore.getState());
      if (shallowEqual(valueRef.current, next)) return;

      valueRef.current = next;
      setValue(next);
    }, 1000 / fps);

    return () => {
      clearInterval(interval);
      unsubscribe();
    };
  }, [fps]);

  return value;
}
