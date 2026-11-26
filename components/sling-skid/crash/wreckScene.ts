import { Wreck } from './wreck';
import type { GameRuntimeState } from '../store/types';
import type { RoadsideItem } from '../track/roadsidePlacement';

// Frame -50 prepares the aftermath before car, marks and scenery consume the same pose.
let current: Wreck | null = null;
let run = -1, elapsed = 0;
export function updateWreck(state: GameRuntimeState, props: RoadsideItem[], delta = 0) {
  if (run !== state.runId) { current = null; elapsed = 0; run = state.runId; }
  if (!state.crashContact) return;
  current ??= new Wreck(state.crashContact, props.filter(p => Math.hypot(p.x-state.carX,p.z-state.carZ) < 65));
  if (state.phase === 'paused') return;
  elapsed = state.phase === 'gameOver' ? Math.max(state.crashElapsed,elapsed + Math.min(delta,.05)) : state.crashElapsed;
  current.advanceTo(state.settings.reducedMotion ? 2 : elapsed);
}
export function getWreck(runId: number) { return run === runId ? current : null; }
