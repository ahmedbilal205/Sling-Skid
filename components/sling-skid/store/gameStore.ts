import { create } from 'zustand';
import { GameEngine } from './gameEngine';
import type { GameRuntimeState, GameSettings, LessonId, Vec2 } from './types';
import { hydrateProfile, observeProgress, saveSettings } from '../profile/profileStore';
export type { GameRuntimeState } from './types';
export interface GameState extends GameRuntimeState {
  systemMotionRequired: boolean;
  startGame: (seed?: number) => void;
  startPractice: (lessonId?: LessonId) => void;
  endGame: () => void;
  triggerSling: () => void;
  releaseSling: (allowReward?: boolean) => void;
  pauseGame: () => void;
  resumeGame: () => void;
  returnToMenu: () => void;
  setSettings: (settings: Partial<GameSettings>) => void;
  tick: (dt: number) => void;
}
const engine = new GameEngine(2026);
let preferredSettings = { ...engine.state.settings };
let systemReducedMotion = false;
function applySettings() { engine.setSettings({ ...preferredSettings, reducedMotion: preferredSettings.reducedMotion || systemReducedMotion }); }
export function setSystemReducedMotion(value: boolean) { systemReducedMotion = value; applySettings(); publish(); }
export async function prepareProfile() { preferredSettings = await hydrateProfile(); applySettings(); publish(); }
let publishElapsed = 0;
function publish() {
  // Clone mutable leaves so React selectors compare real snapshots.
  const s = engine.state;
  useGameStore.setState({ ...s, systemMotionRequired: systemReducedMotion, swing: { ...s.swing }, previousPose: { ...s.previousPose }, practice: { ...s.practice }, edgeRecovery: { ...s.edgeRecovery } });
  publishElapsed = 0;
}
export const getGameRuntimeState = () => engine.state;
export const getGameRenderPose = () => engine.renderPose();
export function startGameRuntime(seed?: number) {
  observeProgress(engine.state, true);
  engine.start(seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0));
  observeProgress(engine.state);
  publish();
}
export function startPracticeRuntime(lessonId: LessonId = 0) {
  observeProgress(engine.state, true); engine.startPractice(lessonId); observeProgress(engine.state); publish();
}
export function endGameRuntime() { engine.crash('roadEdge'); observeProgress(engine.state); publish(); }
export function triggerSlingRuntime() { engine.hold(); publish(); }
export function releaseSlingRuntime(allowReward = true) { engine.release(allowReward); publish(); }
export function pauseGameRuntime() { engine.pause(); publish(); }
export function resumeGameRuntime() { engine.resume(); publish(); }
export function stepGameRuntime(dt: number) {
  const phase = engine.state.phase;
  const segments = engine.state.segments;
  const events = engine.state.events;
  const releaseReady = engine.state.swing.releaseReady;
  engine.advance(dt);
  observeProgress(engine.state);
  publishElapsed += Math.min(dt, 0.1);
  if (publishElapsed >= 0.1 || phase !== engine.state.phase || releaseReady !== engine.state.swing.releaseReady
    || segments !== engine.state.segments || events !== engine.state.events) publish();
}
export function getActiveHookTarget(state: Pick<GameRuntimeState, 'segments' | 'swing' | 'activeArcIndex'>): Vec2 | null {
  const index = state.swing.anchorIndex >= 0 ? state.swing.anchorIndex : state.activeArcIndex;
  const segment = state.segments[index];
  return segment?.type === 'arc' ? segment.center : null;
}
export const useGameStore = create<GameState>(() => ({ ...engine.state, systemMotionRequired: false,
  startGame: startGameRuntime, startPractice: startPracticeRuntime, endGame: endGameRuntime, triggerSling: triggerSlingRuntime,
  releaseSling: releaseSlingRuntime, pauseGame: pauseGameRuntime, resumeGame: resumeGameRuntime,
  returnToMenu: () => { observeProgress(engine.state, true); engine.menu(); observeProgress(engine.state); publish(); },
  setSettings: patch => { preferredSettings = saveSettings(patch); applySettings(); publish(); }, tick: stepGameRuntime,
}));
