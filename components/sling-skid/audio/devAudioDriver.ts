/** Development-only real-time input replay. Never imported by production controls. */
import { getGameRuntimeState, releaseSlingRuntime, startGameRuntime, triggerSlingRuntime } from '../store/gameStore';
import { normalizeAngle } from '../track/roadMath';
let active = false, runId = -1, replaySeed = 42;
export function startAudioReplay(seed = 42) { if (!__DEV__) return; startGameRuntime(seed); runId = getGameRuntimeState().runId; replaySeed = seed; active = true; }
export function stopAudioReplay() {
  if (active && getGameRuntimeState().runId === runId) releaseSlingRuntime(false);
  active = false;
}
export function getAudioReplayStatus() {
  const state = getGameRuntimeState();
  return { active: active && state.runId === runId, seed: replaySeed, elapsed: state.runId === runId ? state.elapsed : 0 };
}
export function driveAudioReplay() {
  if (!__DEV__ || !active) return;
  const s = getGameRuntimeState();
  if (s.runId !== runId || s.phase === 'gameOver' || s.phase === 'crashing' || s.elapsed > 600) { stopAudioReplay(); return; }
  if (s.phase !== 'playing') return;
  const arc = s.segments[s.activeArcIndex];
  if (!arc || arc.type !== 'arc' || s.pathS < arc.startS) { if (s.inputHeld) releaseSlingRuntime(); return; }
  const exit = s.segments[s.activeArcIndex + 1];
  const target = arc.endHeading - Math.atan2(s.lateralOffset, exit?.type === 'straight' ? exit.length : 30);
  const left = normalizeAngle(target - s.heading) * arc.direction;
  if (left > s.speed / arc.radius / 120) { if (!s.inputHeld) triggerSlingRuntime(); }
  else if (s.inputHeld) releaseSlingRuntime();
}
