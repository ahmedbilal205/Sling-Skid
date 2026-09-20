import { addAfterEffect, useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { usePresentationStore } from './presentationStore';
import { getGameRuntimeState, stepGameRuntime } from '../store/gameStore';
import { getAudioDiagnostics } from '../audio/gameAudio';
import { usePerformanceStore } from './quality';
// Conditional loading keeps the replay driver out of production bundles.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const driveAudioReplay = __DEV__ ? (require('../audio/devAudioDriver') as typeof import('../audio/devAudioDriver')).driveAudioReplay : null;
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
    driveAudioReplay?.();
    stepGameRuntime(delta);
    if (__DEV__) {
      const d = diagnostic.current;
      const state = getGameRuntimeState();
      if (d.runId !== state.runId) { d.runId = state.runId; d.elapsed = 0; d.frames = 0; d.logged = false; d.warmup = 3; }
      if (d.warmup > 0) d.warmup -= Math.min(delta, 1);
      else if (state.phase !== 'paused' && (!d.logged || state.phase === 'playing')) {
        d.elapsed += delta; d.frames++;
        if (d.elapsed >= (d.logged ? 30 : 12)) {
          d.logged = true;
          console.info('[Sling Skid] Frame sample', JSON.stringify({ phase: state.phase, runId: state.runId,
            seconds: Math.round(state.elapsed), turns: state.turnsCompleted, segments: state.segments.length,
            fps: Math.round(d.frames / d.elapsed), geometries: gl.info.memory.geometries, textures: gl.info.memory.textures,
            audio: getAudioDiagnostics(), quality: state.settings.quality, autoLow: usePerformanceStore.getState().degraded }));
          d.elapsed = 0; d.frames = 0;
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
