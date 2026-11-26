import { getGameRuntimeState } from '../store/gameStore';
import type { GameEvent } from '../store/types';
import { queuedAnchor } from '../track/roadMath';
import { createAudioBackend } from './audioBackend';
import { AudioController } from './AudioController';
import type { CueId } from './audioTypes';
import type { AudioComparison } from './audioComparison';
import { requestGameHaptic, setHapticsForeground } from './gameHaptics';
let controller: AudioController | null = null;
let owners = 0;
let foreground = true;
let comparison: { driver: AudioComparison; audio: AudioController; ready: boolean; paused: boolean;
  eventId: number; hostRunId: number; hostPhase: string } | null = null;
export function prepareGameAudio() {
  owners++;
  if (!controller) {
    controller = new AudioController(createAudioBackend());
    controller.setForeground(foreground);
    controller.update(getGameRuntimeState());
    void controller.prepare().catch(error => console.warn('[Sling Skid] Audio unavailable.', error));
  }
  let released = false;
  return () => {
    if (released) return; released = true;
    if (--owners > 0) return;
    stopAudioComparison(); controller?.dispose(); controller = null;
  };
}
export function unlockGameAudio() { (comparison?.audio ?? controller)?.unlock(); }
export function resetGameAudio() { stopAudioComparison(); controller?.reset(); }
export function syncGameAudio(delta = 0) {
  const state = getGameRuntimeState(), session = comparison;
  if (!session) { controller?.update(state, delta); return; }
  if (!foreground || !state.settings.sound || state.runId !== session.hostRunId || state.phase !== session.hostPhase) {
    stopAudioComparison(); controller?.update(state, delta); return;
  }
  if (!session.ready || !session.audio.diagnostics().unlocked) return;
  if (session.paused) { session.audio.update({ ...session.driver.sample(state.settings), phase: 'paused' }); return; }
  session.driver.advance(delta, state.settings, ({ state: sample, delta: dt, events }) => {
    session.audio.update(sample, dt);
    for (const event of events) session.audio.event({ ...event, id: ++session.eventId, runId: sample.runId, time: sample.elapsed, x: 0, z: 0 }, sample);
  });
  // Volume changes also take effect on a zero-delta subscription update.
  if (delta <= 0) session.audio.update(session.driver.sample(state.settings));
  if (session.driver.finished) stopAudioComparison();
}
export function handleGameAudioEvent(event: GameEvent) {
  if (comparison || !controller) return false;
  const state = getGameRuntimeState();
  if (event.type === 'queueCatch') {
    const queued = queuedAnchor(state);
    // Skip a canceled press or a catch close enough to hear the actual latch.
    if (queued?.id !== event.turnId || queued.startS - state.pathS < state.speed * .18) return false;
  }
  return controller.event(event, state);
}
export function setGameAudioForeground(active: boolean) {
  foreground = active;
  setHapticsForeground(active);
  if (!active) stopAudioComparison();
  controller?.setForeground(active);
}
export function playUiSound() { unlockGameAudio(); syncGameAudio(); (comparison?.audio ?? controller)?.cue('click', 1, true); requestGameHaptic(1, true); }
export function playProgressSound(cue: 'personalBest' | 'chapter' | 'results') { syncGameAudio(); controller?.cue(cue); }
export function playMechanicalCue(id: 'clasp' | 'propImpact', strength: number) {
  if (!comparison) controller?.cue(id,strength);
}
export function auditionGameSound(cue: CueId) {
  if (__DEV__) { unlockGameAudio(); syncGameAudio(); (comparison?.audio ?? controller)?.cue(cue, 1, true); }
}
/** Same policy/backend as the game, with its own event cursor and no gameplay writes. */
export function startAudioComparison() {
  if (!__DEV__ || !foreground || !getGameRuntimeState().settings.sound) return;
  stopAudioComparison();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AudioComparison } = require('./audioComparison') as typeof import('./audioComparison');
  const state = getGameRuntimeState(), audio = new AudioController(createAudioBackend());
  const session = { driver: new AudioComparison(), audio, ready: false, paused: false, eventId: 0,
    hostRunId: state.runId, hostPhase: state.phase };
  comparison = session; controller?.setForeground(false); audio.update(session.driver.sample(state.settings));
  // prepare creates the browser audio context synchronously; unlock remains inside the gesture.
  const preparation = audio.prepare(); audio.unlock();
  void preparation.then(() => { if (comparison === session) session.ready = true; })
    .catch(error => { if (comparison === session) { console.warn('[Sling Skid] Comparison unavailable.', error); stopAudioComparison(); } });
}
export function pauseAudioComparison(paused: boolean) {
  if (!__DEV__ || !comparison) return;
  comparison.paused = paused;
  if (!paused) comparison.audio.unlock();
  comparison.audio.update({ ...comparison.driver.sample(getGameRuntimeState().settings), ...(paused ? { phase: 'paused' as const } : {}) });
}
export function stopAudioComparison() {
  if (!comparison) return;
  const audio = comparison.audio; comparison = null; audio.dispose();
  controller?.setForeground(foreground); controller?.update(getGameRuntimeState());
}
export function getAudioDiagnostics() {
  const diagnostics = (comparison?.audio ?? controller)?.diagnostics();
  return { loaded: 0, failed: 0, voices: 0, loops: 0, activeEffects: 0, eventsPlayed: 0, maxEventDelayMs: 0,
    unlocked: false, musicBpm: 110, busGains: {} as Record<string, number>, tireState: 'rolling', tireIntensity: 0,
    ...diagnostics,
    comparison: comparison ? { active: true, ready: comparison.ready, paused: comparison.paused,
      elapsed: comparison.driver.elapsed, duration: 48, section: comparison.driver.section }
      : { active: false, ready: false, paused: false, elapsed: 0, duration: 48, section: 'Idle' } };
}
