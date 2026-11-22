export interface Vec2 { x: number; z: number }
interface SegmentBase {
  /** Stable for the life of a run, including after pruning. */
  id: number;
  /** Number of generated bends through this segment, retained when the tail is pruned. */
  bendCount?: number;
  startS: number;
  start: Vec2;
  startHeading: number;
  end: Vec2;
  endHeading: number;
}
export interface StraightSegment extends SegmentBase { type: 'straight'; length: number }
export interface ArcSegment extends SegmentBase {
  type: 'arc'; center: Vec2; radius: number; sweepAngle: number; direction: 1 | -1;
}
export type TrackSegment = StraightSegment | ArcSegment;
export type GamePhase = 'menu' | 'playing' | 'paused' | 'crashing' | 'gameOver' | 'practiceComplete';
export type LessonId = 0 | 1 | 2;
export interface PracticeState { lessonId: LessonId; successfulTurns: number; creditedTurnId: number; completed: boolean }
export interface EdgeRecovery { turnId: number; skimTime: number; recoveryTime: number; armed: boolean; awarded: boolean }
export type SwingQuality = 'none' | 'perfect' | 'good' | 'weak';
export type SwingLineState = 'neutral' | 'loading' | 'drifting';
export interface SwingState {
  engaged: boolean;
  anchorIndex: number;
  turnId: number;
  tension: number;
  zoneProgress: number;
  cornerProgress: number;
  turnTime: number;
  centralTime: number;
  chargedTime: number;
  releaseCandidate: boolean;
  releaseWindow: boolean;
  releaseReady: boolean;
  chargedCueSent: boolean;
  readyCueSent: boolean;
  slip: number;
  radialError: number;
  lineState: SwingLineState;
  quality: SwingQuality;
}
export interface TurnResult {
  turnId: number;
  quality: Exclude<SwingQuality, 'none'>;
  points: number;
  exitAngle: number;
  centralRatio: number;
  slingshot: boolean;
}
type EventPayload =
  | { type: 'start' | 'attach' | 'burst' }
  | { type: 'release'; tension: number; canceled: boolean }
  | { type: 'charged' | 'releaseReady'; turnId: number }
  | { type: 'turn'; result: TurnResult }
  | { type: 'closeCall'; turnId: number; points: number }
  | { type: 'practiceComplete'; lessonId: LessonId; success: boolean }
  | { type: 'crash'; cause: 'inside' | 'outside' | 'roadEdge' };
export type GameEvent = EventPayload & { id: number; runId: number; time: number; x: number; z: number };
export type GameEventPayload = EventPayload;
export interface GameSettings {
  sound: boolean;
  effectsEnabled: boolean;
  musicEnabled: boolean;
  sfxVolume: number;
  musicVolume: number;
  haptics: boolean;
  reducedMotion: boolean;
  exitGuide: boolean;
  quality: 'auto' | 'high' | 'low';
}
export interface CarPose { x: number; z: number; heading: number }
export interface GameRuntimeState {
  phase: GamePhase;
  runId: number;
  seed: number;
  mode: 'endless' | 'practice';
  practice: PracticeState;
  elapsed: number;
  carX: number;
  carZ: number;
  heading: number;
  roadHeading: number;
  /** Actual angular velocity from the held sling, radians per second. */
  turnRate: number;
  velX: number;
  velZ: number;
  previousPose: CarPose;
  pathS: number;
  lateralOffset: number;
  lateralVelocity: number;
  inputHeld: boolean;
  hasPulledIn: boolean;
  speed: number;
  paceSpeed: number;
  distance: number;
  score: number;
  combo: number;
  multiplier: number;
  turnsCompleted: number;
  perfectTurns: number;
  goodTurns: number;
  closeCalls: number;
  edgeRecovery: EdgeRecovery;
  slingshots: number;
  bestCombo: number;
  swing: SwingState;
  segments: TrackSegment[];
  currentSegmentIndex: number;
  nextArcIndex: number;
  activeArcIndex: number;
  activeArcZone: number;
  burstRemaining: number;
  edgeWarning: number;
  crashCause: 'inside' | 'outside' | 'roadEdge' | null;
  crashElapsed: number;
  resumeCountdown: number;
  lastTurn: TurnResult | null;
  lastScoredTurnId: number;
  events: GameEvent[];
  settings: GameSettings;
}
