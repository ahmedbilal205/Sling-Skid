import { create } from 'zustand';
import { GameEngine } from './gameEngine';
import type { GameRuntimeState, GameSettings, Vec2 } from './types';
export type { GameRuntimeState } from './types';
export interface GameState extends GameRuntimeState {
  startGame: (seed?: number) => void;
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
let publishElapsed = 0;
function publish() {
  // Clone mutable leaves so React selectors compare real snapshots.
  const s = engine.state;
  useGameStore.setState({ ...s, swing: { ...s.swing }, previousPose: { ...s.previousPose } });
  publishElapsed = 0;
}
export const getGameRuntimeState = () => engine.state;
export const getGameRenderPose = () => engine.renderPose();
export function startGameRuntime(seed?: number) {
  engine.start(seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0));
  publish();
}
export function endGameRuntime() { engine.crash('roadEdge'); publish(); }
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
  publishElapsed += Math.min(dt, 0.1);
  if (publishElapsed >= 0.1 || phase !== engine.state.phase || releaseReady !== engine.state.swing.releaseReady
    || segments !== engine.state.segments || events !== engine.state.events) publish();
}
export function getActiveHookTarget(state: Pick<GameRuntimeState, 'segments' | 'swing' | 'activeArcIndex'>): Vec2 | null {
  const index = state.swing.anchorIndex >= 0 ? state.swing.anchorIndex : state.activeArcIndex;
  const segment = state.segments[index];
  return segment?.type === 'arc' ? segment.center : null;
}
export const useGameStore = create<GameState>(() => ({ ...engine.state,
  startGame: startGameRuntime, endGame: endGameRuntime, triggerSling: triggerSlingRuntime,
  releaseSling: releaseSlingRuntime, pauseGame: pauseGameRuntime, resumeGame: resumeGameRuntime,
  returnToMenu: () => { engine.menu(); publish(); },
  setSettings: patch => { engine.setSettings(patch); publish(); }, tick: stepGameRuntime,
}));
