export type ExitAim = 'none' | 'outside' | 'inside' | 'clear';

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
export interface StraightSegment extends SegmentBase {
  type: 'straight';
  length: number;
  /** The link's position in a short sequence of bends. */
  quickSwitch?: 1 | 2;
  /** Both anchors are on the same side of this short connector. */
  sameDirection?: true;
  /** Optional exit-line target measured in metres along and across the straight. */
  goldLine?: { distance: number; lateral: number; halfWidth: number; catchDistance: number };
}
export interface ArcSegment extends SegmentBase {
  type: 'arc'; center: Vec2; radius: number; sweepAngle: number; direction: 1 | -1;
  /** The seeded bend profile, before the radius is sized for the expected pace. */
  profile?: 'gentle' | 'sweeper' | 'sharp';
  /** This bend receives an opposite-side catch from a short connector. */
  reversalEntry?: true;
}
export type TrackSegment = StraightSegment | ArcSegment;
export type GamePhase = 'menu' | 'playing' | 'paused' | 'crashing' | 'gameOver' | 'practiceComplete';
export type LessonId = 0 | 1 | 2;
export interface PracticeState { lessonId: LessonId; successfulTurns: number; creditedTurnId: number; completed: boolean }
export interface EdgeRecovery {
  turnId: number;
  skimTime: number;
  recoveryTime: number;
  armed: boolean;
  awarded: boolean;
  closestClearance: number;
  closestWheel: number;
}
export type SwingQuality = 'none' | 'perfect' | 'good' | 'weak';
export type SwingLineState = 'neutral' | 'loading' | 'drifting';
export interface SwingState {
  engaged: boolean;
  attachmentCount: number;
  anchorIndex: number;
  turnId: number;
  tension: number;
  zoneProgress: number;
  cornerProgress: number;
  turnTime: number;
  centralTime: number;
  /** Time under load, normalized to the reference speed at high pace. */
  chargedTime: number;
  /** One short push from the cable, before the exit is verified. Kept until the turn changes. */
  releaseKick?: { remaining: number; speedRatio: number };
  releaseCandidate: boolean;
  releaseWindow: boolean;
  releaseReady: boolean;
  exitAim: ExitAim;
  missedRelease: ExitAim;
  releasedAt: number | null;
  releasedDistance: number;
  recoveryCatch: boolean;
  earlyRecoveryCatch?: true;
  goldAttempt?: true;
  chargedCueSent: boolean;
  readyCueSent: boolean;
  regripReadyCue: boolean;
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
  /** Added power for a verified ordinary launch that aims down the centre. */
  launchPrecision: number;
  centredCarry?: true;
  overdrive: boolean;
  overdriveExtended: boolean;
  comebackOverdrive?: true;
  /** Flat bonus for starting Overdrive from the launch streak. */
  overdrivePoints?: number;
  linkedLaunch: boolean;
  linkedRecoveryCarry?: true;
  tripleLink: boolean;
  recoveryCatch?: true;
  earlyRecoveryCatch?: true;
  recoverySlingshot?: true;
  comebackLaunch?: true;
  goldAttempt?: true;
  missedOverdrive?: true;
  /** A late, deliberate lift ended a one-launch streak on a Good or Perfect turn. */
  missedSecondLaunch?: true;
}
type EventPayload =
  | { type: 'start' }
  | { type: 'queueCatch'; turnId: number }
  | { type: 'attach'; turnId: number; recovery?: true; carryLoad?: number }
  | { type: 'burst'; linked?: true; precision?: number; launchStep?: 1 | 2; recovered?: true; comeback?: true }
  | { type: 'overdrive'; extended?: true; tripleLink?: true; comeback?: true }
  | { type: 'release'; turnId: number; tension: number; charged: boolean; canceled: boolean; aligned?: true; kick?: true }
  | { type: 'charged'; turnId: number }
  | { type: 'releaseReady'; turnId: number; regrip?: true }
  | { type: 'carry'; turnId: number; entryTurnId: number; recovered?: true }
  | { type: 'turn'; result: TurnResult }
  | { type: 'closeCall'; turnId: number; points: number; wheel: CrashContact['wheel']; side: number; from: Vec2; point: Vec2 }
  | { type: 'goldLine'; turnId: number; segmentId: number; points: number; overdrive: boolean }
  | { type: 'goldNearMiss'; segmentId: number; lateral: number }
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
export interface CrashContact extends CarPose {
  wheel: 'front left' | 'front right' | 'rear left' | 'rear right';
  point: Vec2;
  path: Vec2[];
  velocity: Vec2;
  turnRate: number;
  lateralSpeed: number;
  side: number;
  correction: 'grab' | 'earlier' | 'later' | 'previousEarlier' | 'previousLater' | null;
}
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
  furthestPathS: number;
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
  launchChain: number;
  bestLaunchChain: number;
  overdrives: number;
  overdriveExtensions: number;
  comebackOverdrives: number;
  linkedLaunches: number;
  tripleLinks: number;
  goldLines: number;
  closestGoldMiss: number | null;
  lastGoldLineId: number;
  goldKickRemaining: number;
  overdriveActive: boolean;
  edgeWarning: number;
  crashCause: 'inside' | 'outside' | 'roadEdge' | null;
  crashContact: CrashContact | null;
  carriedTurnId: number;
  crashElapsed: number;
  resumeCountdown: number;
  lastTurn: TurnResult | null;
  lastScoredTurnId: number;
  events: GameEvent[];
  settings: GameSettings;
}
