import { create } from 'zustand';
import { GameEngine } from './gameEngine';
import type { GameRuntimeState, GameSettings, LessonId, TrackSegment, Vec2 } from './types';
import { hydrateProfile, observeProgress, saveSettings, isRunBest } from '../profile/profileStore';
import { isRecordLandmarkStraight, selectRecordParking, type RecordParking } from '../scene/recordParking';
import { goldCatchReady, goldReleaseReady, overdriveReleaseReady } from '../track/exitLine';
import { LESSONS } from '../track/practiceRoad';
import { stationPosition } from '../track/stationPlacement';
export type { GameRuntimeState } from './types';
export interface GameState extends GameRuntimeState {
  systemMotionRequired: boolean;
  recordParking: RecordParking | null;
  startGame: (seed?: number) => void;
  startPractice: (lessonId?: LessonId) => void;
  replayRoad: () => void;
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
let recordParking: RecordParking | null = null;
let passedScene: { parking: RecordParking; segments: TrackSegment[] } | null = null;
function applySettings() { engine.setSettings({ ...preferredSettings, reducedMotion: preferredSettings.reducedMotion || systemReducedMotion }); }
export function setSystemReducedMotion(value: boolean) { systemReducedMotion = value; applySettings(); publish(); }
export async function prepareProfile() { preferredSettings = await hydrateProfile(); applySettings(); publish(); }
let publishElapsed = 0;
function publish() {
  // Clone mutable leaves so React selectors compare real snapshots.
  const s = engine.state;
  useGameStore.setState({ ...s, recordParking, systemMotionRequired: systemReducedMotion, swing: { ...s.swing }, previousPose: { ...s.previousPose }, practice: { ...s.practice }, edgeRecovery: { ...s.edgeRecovery } });
  publishElapsed = 0;
}
export const getGameRuntimeState = () => engine.state;
export const getGameRenderPose = () => engine.renderPose();
export const getParkedDust = () => recordParking?.dustSide ?? 0;
let replayMarker: number | null = null;
export const getReplayMarker = () => replayMarker;
export function startGameRuntime(seed?: number) {
  replayMarker = null; recordParking = null; passedScene = null;
  observeProgress(engine.state, true);
  engine.start(seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0));
  observeProgress(engine.state);
  publish();
}
export function startPracticeRuntime(lessonId: LessonId = 0) {
  replayMarker = null; recordParking = null; passedScene = null;
  observeProgress(engine.state, true); engine.startPractice(lessonId); observeProgress(engine.state); publish();
}
export function selectResultAction({ phase, mode, practice }: Pick<GameRuntimeState, 'phase' | 'mode' | 'practice'>): { label: string; lessonId?: LessonId } | null {
  if (phase === 'crashing' || phase === 'gameOver') {
    return mode === 'endless' ? { label: 'Retry' } : { label: 'Retry lesson', lessonId: practice.lessonId };
  }
  if (phase !== 'practiceComplete' || mode !== 'practice') return null;
  if (!practice.completed) return { label: 'Retry lesson', lessonId: practice.lessonId };
  const next = practice.lessonId + 1;
  return next < LESSONS.length ? { label: 'Next lesson', lessonId: next as LessonId } : { label: 'Let’s roll' };
}
export function startResultActionRuntime() {
  const action = selectResultAction(engine.state);
  if (!action) return;
  if (action.lessonId === undefined) startGameRuntime();
  else startPracticeRuntime(action.lessonId);
}
export function endGameRuntime() { engine.crash('roadEdge'); observeProgress(engine.state); publish(); }
export function triggerSlingRuntime() { engine.hold(); publish(); }
export function releaseSlingRuntime(allowReward = true) { engine.release(allowReward); publish(); }
export function pauseGameRuntime() { engine.pause(); publish(); }
export function resumeGameRuntime() { engine.resume(); publish(); }
export function stepGameRuntime(dt: number) {
  const phase = engine.state.phase;
  const segments = engine.state.segments;
  const road = segments[engine.state.currentSegmentIndex];
  const events = engine.state.events;
  const lastTurn = engine.state.lastTurn;
  const releaseReady = engine.state.swing.releaseReady;
  const goldCatch = goldCatchReady(engine.state);
  const goldReady = goldReleaseReady(engine.state);
  const extensionReady = overdriveReleaseReady(engine.state);
  const speedGain = engine.state.speed - engine.state.paceSpeed;
  engine.advance(dt);
  const s = engine.state;
  if (phase === 'playing' && s.mode === 'endless' && road.id !== s.segments[s.currentSegmentIndex].id &&
    isRecordLandmarkStraight(road, s.seed)) {
    // The renderer and streaming engine can move on. Keep just one bounded
    // road window for the landmark the player has actually driven past.
    const index = s.segments.indexOf(road);
    if (index >= 0) {
      const parking = selectRecordParking({ ...s, currentSegmentIndex: index });
      if (parking.landmark) passedScene = { parking, segments: s.segments };
    }
  }
  observeProgress(engine.state);
  publishElapsed += Math.min(dt, 0.1);
  // An award is confirmed at the exit. Its speed applies on the next step.
  // Publish actual acceleration and the return to pace between regular snapshots.
  const nextGain = s.speed - s.paceSpeed;
  const speedBeat = nextGain - speedGain >= .5 || (speedGain > 0 && nextGain === 0);
  if (publishElapsed >= 0.1 || phase !== engine.state.phase || releaseReady !== engine.state.swing.releaseReady
    || goldCatch !== goldCatchReady(s) || goldReady !== goldReleaseReady(s) || extensionReady !== overdriveReleaseReady(s)
    || segments !== s.segments || events !== s.events || lastTurn !== s.lastTurn || speedBeat) publish();
}
export function getActiveHookTarget(state: Pick<GameRuntimeState, 'segments' | 'swing' | 'activeArcIndex'>): Vec2 | null {
  const index = state.swing.anchorIndex >= 0 ? state.swing.anchorIndex : state.activeArcIndex;
  const segment = state.segments[index];
  return segment?.type === 'arc' ? stationPosition(segment) : null;
}
export const useGameStore = create<GameState>(() => ({ ...engine.state, recordParking: null, systemMotionRequired: false,
  replayRoad: () => {
    const furthest = Math.max(replayMarker ?? 0, engine.state.furthestPathS);
    startGameRuntime(engine.state.seed); replayMarker = furthest;
  },
  startGame: startGameRuntime, startPractice: startPracticeRuntime, endGame: endGameRuntime, triggerSling: triggerSlingRuntime,
  releaseSling: releaseSlingRuntime, pauseGame: pauseGameRuntime, resumeGame: resumeGameRuntime,
  returnToMenu: () => {
    replayMarker = null;
    const s = engine.state;
    observeProgress(s, true);
    recordParking = s.phase !== 'menu' && s.mode === 'endless' && isRunBest(s) ? selectRecordParking(s) : null;
    let menuSegments = s.segments;
    if (recordParking && passedScene && (!recordParking.landmark ||
      (passedScene.parking.place === recordParking.place &&
        (passedScene.parking.landmark?.priority ?? 0) > recordParking.landmark.priority))) {
      menuSegments = passedScene.segments;
      recordParking = { ...passedScene.parking, dustSide: recordParking.dustSide };
    }
    passedScene = null;
    engine.menu();
    if (recordParking) {
      const { segmentIndex, pose, pathS } = recordParking;
      Object.assign(engine.state, {
        segments: menuSegments, currentSegmentIndex: segmentIndex, pathS, carX: pose.x, carZ: pose.z,
        heading: pose.heading, roadHeading: pose.heading, previousPose: pose,
        nextArcIndex: menuSegments.findIndex((segment, index) => index > segmentIndex && segment.type === 'arc'),
      });
    }
    observeProgress(engine.state); publish();
  },
  setSettings: patch => { preferredSettings = saveSettings(patch); applySettings(); publish(); }, tick: stepGameRuntime,
}));
