import { addAfterEffect, useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { usePresentationStore } from './presentationStore';
import { getGameRuntimeState, stepGameRuntime } from '../store/gameStore';
import { usePerformanceStore } from './quality';
export default function GameLoop() {
  useEffect(() => {
    let ready = false;
    const unsubscribe = addAfterEffect(() => {
      if (!ready) { ready = true; usePresentationStore.getState().setReady(true); }
    });
    return () => { unsubscribe(); usePresentationStore.getState().setReady(false); };
  }, []);
  const diagnostic = useRef({ elapsed: 0, frames: 0, logged: false, runId: -1, warmup: 3 });
  const sample = useRef({ elapsed: 0, frames: 0, slowWindows: 0 });
  useFrame(({ gl }, delta) => {
    stepGameRuntime(delta);
    if (__DEV__) {
      const d = diagnostic.current;
      const state = getGameRuntimeState();
      if (d.runId !== state.runId) { d.runId = state.runId; d.elapsed = 0; d.frames = 0; d.logged = false; d.warmup = 3; }
      if (d.warmup > 0) d.warmup -= Math.min(delta, 1);
      else if (!d.logged && state.phase !== 'paused') {
        d.elapsed += delta; d.frames++;
        if (d.elapsed >= 12) {
          d.logged = true;
          const renderer = gl as unknown as { info: { render: { drawCalls: number; triangles: number }; memory: { geometries: number } } };
          console.info('[Sling Skid] Frame sample', JSON.stringify({ phase: state.phase, fps: Math.round(d.frames / d.elapsed),
            geometries: renderer.info.memory.geometries, quality: state.settings.quality, autoLow: usePerformanceStore.getState().degraded }));
        }
      }
    }
    const s = sample.current;
    if (!['playing', 'menu'].includes(getGameRuntimeState().phase)) { s.elapsed = 0; s.frames = 0; return; }
    s.elapsed += delta; s.frames++;
    if (s.elapsed < 2) return;
    s.slowWindows = s.elapsed / s.frames > 1 / 45 ? s.slowWindows + 1 : 0;
    if (s.slowWindows >= 3) usePerformanceStore.getState().degrade();
    s.elapsed = 0; s.frames = 0;
  }, -100);
  return null;
}
