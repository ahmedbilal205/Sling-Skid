import * as C from './constants';
import { paceAtTime } from './speedProgression';
import type { ArcSegment, CarPose, GameEventPayload, GameRuntimeState, GameSettings, LessonId, StraightSegment, SwingState, TrackSegment, TurnResult } from './types';
import { extendTrack, generateInitialTrack } from '../track/trackGenerator';
import { clamp, normalizeAngle, projectRoadDistance, queuedAnchor, segmentLength, segmentPose } from '../track/roadMath';
import { aimsAtGoldLine, canCarryCentredLaunch, canEarnComeback, canExtendOverdrive, caughtAtGoldMark, exitAim, exitPrecision, isOrdinaryConnector, recoveryCatchLead, releasedExitAim } from '../track/exitLine';
import { crossingWheel, roadAtWheelContact, wheelClearances, wheelPoint, WHEELS } from '../track/wheelContacts';
import { createPracticeRoad } from '../track/practiceRoad';
import { advanceEdgeRecovery, cancelEdgeRecovery, emptyEdgeRecovery } from './edgeRecovery';
import { DEFAULT_SETTINGS } from './settings';
export { DEFAULT_SETTINGS } from './settings';

function carriesBurstToCatch(road: StraightSegment, turn: TurnResult | null) {
  const carriesOrdinaryLaunch = turn?.turnId === road.id - 1 &&
    (turn.centredCarry === true || (turn.comebackLaunch === true && isOrdinaryConnector(road)));
  return !!road.quickSwitch || carriesOrdinaryLaunch
    || (turn?.overdrive === true && (road.bendCount === C.OVERDRIVE_CHAIN
    || (turn.overdriveExtended && road.bendCount === C.OVERDRIVE_CHAIN + 1)));
}

function catchBurstBlend(entry: TrackSegment | undefined, turn: TurnResult | null, distance: number, pace: number) {
  return entry?.type === 'straight' && carriesBurstToCatch(entry, turn)
    ? clamp(1 - distance / (pace * C.LINK_CATCH_TAPER_SECONDS), 0, 1) : 0;
}

function ordinaryBurstPower(turn: TurnResult | null) {
  return Math.max(turn?.launchPrecision ?? 0, turn?.comebackLaunch ? C.COMEBACK_BURST_MIN_POWER : 0);
}

function ordinaryBurstSeconds(turn: TurnResult) {
  return C.BURST_SECONDS + ordinaryBurstPower(turn) * C.CENTERED_BURST_EXTRA_SECONDS
    + (turn.recoverySlingshot ? C.RECOVERY_BURST_EXTRA_SECONDS : 0)
    + (turn.comebackLaunch ? C.COMEBACK_BURST_EXTRA_SECONDS : 0);
}

function burstSpeedRatio(turn: TurnResult | null, overdrive: boolean) {
  return overdrive ? C.OVERDRIVE_SPEED_RATIO : turn?.linkedLaunch ? C.LINKED_BURST_SPEED_RATIO
    : C.BURST_SPEED_RATIO + ordinaryBurstPower(turn) * C.CENTERED_BURST_EXTRA_SPEED;
}

function straightBurstBudget(state: GameRuntimeState, straight: StraightSegment, speedRatio: number,
  maxSeconds: number, approachSeconds: number, kickPaceSeconds = 0) {
  const peakPace = paceAtTime(state.elapsed + maxSeconds);
  const reserve = C.ARC_CONTROL_LEAD + peakPace * (approachSeconds + kickPaceSeconds);
  const distance = straight.startS + straight.length - state.pathS - reserve;
  return clamp(distance / (peakPace * (1 + speedRatio)), 0, maxSeconds);
}

export function emptySwing(quality: SwingState['quality'] = 'none'): SwingState {
  return { engaged: false, attachmentCount: 0, anchorIndex: -1, turnId: -1, tension: 0, zoneProgress: 0, cornerProgress: 0,
    turnTime: 0, centralTime: 0, chargedTime: 0, releaseCandidate: false, releaseWindow: false, releaseReady: false,
    exitAim: 'none', missedRelease: 'none', releasedAt: null, releasedDistance: 0, recoveryCatch: false,
    chargedCueSent: false, readyCueSent: false, regripReadyCue: false, slip: 0, radialError: 0, lineState: 'neutral', quality };
}

export function gradeTurn(swing: SwingState, exitAngle: number): TurnResult['quality'] {
  const ratio = swing.centralTime / Math.max(swing.turnTime, 1e-6);
  if (ratio >= C.PERFECT_CENTRAL_RATIO && exitAngle <= C.PERFECT_EXIT_ANGLE) return 'perfect';
  if (ratio >= C.GOOD_CENTRAL_RATIO && exitAngle <= C.GOOD_EXIT_ANGLE) return 'good';
  return 'weak';
}

/** Pure, deterministic simulation. No React, renderer, clocks, audio, or platform APIs. */
export class GameEngine {
  state: GameRuntimeState;
  private pendingExit: { arc: ArcSegment; expires: number } | null = null;
  private missedDeparture: { straightId: number; correction: 'previousEarlier' | 'previousLater' } | null = null;
  private previewClearances = [0, 0, 0, 0];
  private clearances = [0, 0, 0, 0];
  private history: CarPose[] = Array.from({ length: 32 }, () => ({ x:0, z:0, heading:0 }));
  private historyCount = 0;
  private accumulator = 0;
  private comebackChain = false;
  private nextEventId = 0;
  private resumePhase: 'playing' | 'crashing' = 'playing';

  constructor(seed = 1) {
    this.state = this.createState(seed, 0, DEFAULT_SETTINGS);
    this.state.phase = 'menu';
  }
  private createState(seed: number, runId: number, settings: GameSettings): GameRuntimeState {
    return {
      phase: 'playing', runId, seed: seed >>> 0, elapsed: 0,
      mode: 'endless', practice: { lessonId: 0, successfulTurns: 0, creditedTurnId: -1, completed: false },
      carX: 0, carZ: 0, heading: 0, roadHeading: 0, turnRate: 0, velX: C.INITIAL_SPEED, velZ: 0,
      previousPose: { x: 0, z: 0, heading: 0 }, pathS: 0, furthestPathS: 0, lateralOffset: 0, lateralVelocity: 0,
      inputHeld: false, hasPulledIn: false, speed: C.INITIAL_SPEED, paceSpeed: C.INITIAL_SPEED,
      distance: 0, score: 0, combo: 0, multiplier: 1, turnsCompleted: 0, perfectTurns: 0,
      goodTurns: 0, closeCalls: 0, edgeRecovery: emptyEdgeRecovery(),
      slingshots: 0, bestCombo: 0, swing: emptySwing(), segments: generateInitialTrack(seed),
      currentSegmentIndex: 0, nextArcIndex: 1, activeArcIndex: -1, activeArcZone: -1,
      burstRemaining: 0, launchChain: 0, bestLaunchChain: 0, overdrives: 0, overdriveExtensions: 0, comebackOverdrives: 0,
      linkedLaunches: 0, tripleLinks: 0,
      goldLines: 0, closestGoldMiss: null, lastGoldLineId: -1, goldKickRemaining: 0, overdriveActive: false, edgeWarning: 0,
      crashCause: null, crashContact: null, carriedTurnId: -1, crashElapsed: 0, resumeCountdown: 0,
      lastTurn: null, lastScoredTurnId: -1, events: [], settings: { ...settings },
    };
  }
  private emit(payload: GameEventPayload) {
    const s = this.state;
    s.events = [...s.events.slice(-31), { ...payload, id: ++this.nextEventId,
      runId: s.runId, time: s.elapsed, x: s.carX, z: s.carZ }];
  }
  start(seed = 1) {
    this.state = this.createState(seed, this.state.runId + 1, this.state.settings);
    this.accumulator = 0;
    this.historyCount = 0;
    this.comebackChain = false;
    this.pendingExit = null;
    this.missedDeparture = null;
    this.resumePhase = 'playing';
    this.emit({ type: 'start' });
  }
  startPractice(lessonId: LessonId = 0) {
    this.start(7000 + lessonId);
    this.state.mode = 'practice';
    this.state.practice = { lessonId, successfulTurns: 0, creditedTurnId: -1, completed: false };
    this.state.segments = createPracticeRoad(lessonId);
  }
  menu() {
    const settings = this.state.settings;
    this.state = this.createState(this.state.seed, this.state.runId + 1, settings);
    this.state.phase = 'menu';
    this.accumulator = 0;
    this.missedDeparture = null;
  }
  setSettings(patch: Partial<GameSettings>) {
    const settings = { ...this.state.settings, ...patch };
    for (const key of ['sfxVolume', 'musicVolume'] as const) {
      settings[key] = Number.isFinite(settings[key]) ? clamp(settings[key], 0, 1) : this.state.settings[key];
    }
    this.state.settings = settings;
  }
  hold() {
    const s = this.state;
    if (s.phase !== 'playing' || s.inputHeld) return;
    s.inputHeld = true;
    if (this.canCatch()) {
      this.attachSling();
    } else {
      const queued = queuedAnchor(s);
      if (queued) this.emit({ type: 'queueCatch', turnId: queued.id });
    }
  }
  private attachSling() {
    const s = this.state;
    const swing = s.swing;
    const arc = s.segments[swing.anchorIndex], exit = s.segments[swing.anchorIndex + 1];
    if (s.mode === 'endless' && swing.releasedAt === null && arc?.type === 'arc' && exit?.type === 'straight' &&
        exit.goldLine && caughtAtGoldMark(s, arc, exit)) swing.goldAttempt = true;
    this.missedDeparture = null;
    // At high speed the same coast distance takes fewer ticks.
    const coasted = swing.releasedAt !== null && (s.elapsed - swing.releasedAt + 1e-6 >= C.RECOVERY_COAST_SECONDS
      || s.distance - swing.releasedDistance + 1e-6 >= C.RECOVERY_COAST_SECONDS * C.SLING_REFERENCE_SPEED);
    const recovery = coasted && swing.missedRelease === 'outside';
    const creditsRecovery = s.overdrives > 0 || s.lastTurn?.missedSecondLaunch;
    if (swing.attachmentCount === 0 && s.mode === 'endless' && creditsRecovery && arc?.type === 'arc' &&
        s.pathS < arc.startS) swing.earlyRecoveryCatch = true;
    let carryLoad = 0;
    if (swing.attachmentCount === 0 && s.mode === 'endless' && arc?.type === 'arc' &&
        swing.anchorIndex === s.currentSegmentIndex && s.burstRemaining > C.FIXED_DT) {
      // Input can attach between steps. Use the boost that will load this cable on the next step.
      const pace = paceAtTime(s.elapsed + C.FIXED_DT);
      const blend = catchBurstBlend(s.segments[swing.anchorIndex - 1], s.lastTurn, s.pathS - arc.startS, pace);
      const weight = Math.min(blend, (s.burstRemaining - C.FIXED_DT) / C.BURST_TAPER_SECONDS);
      const gain = burstSpeedRatio(s.lastTurn, s.overdriveActive) * weight;
      if (gain >= .05) carryLoad = Math.min(1, gain / C.LINKED_BURST_SPEED_RATIO);
    }
    if (recovery) swing.recoveryCatch = true;
    if (coasted && swing.readyCueSent && !swing.regripReadyCue) {
      swing.readyCueSent = false;
      swing.regripReadyCue = true;
    }
    swing.releasedAt = null;
    swing.releaseCandidate = false;
    if (swing.releaseKick) swing.releaseKick.remaining = 0;
    swing.missedRelease = 'none';
    swing.engaged = true;
    swing.attachmentCount++;
    s.hasPulledIn = true;
    this.emit({ type: 'attach', turnId: swing.turnId, ...(recovery ? { recovery: true } : {}),
      ...(carryLoad > 0 ? { carryLoad } : {}) });
  }
  private canCatch() {
    const s = this.state;
    const arc = s.segments[s.activeArcIndex];
    if (arc?.type !== 'arc') return false;
    if (s.swing.engaged) return true;
    const remaining = arc.startS - s.pathS;
    if (s.activeArcIndex === s.currentSegmentIndex) return remaining <= 0;
    return remaining > 0 && remaining <= recoveryCatchLead(s, arc);
  }
  release(allowReward = true) {
    const s = this.state;
    if (!allowReward) {
      cancelEdgeRecovery(s.edgeRecovery);
      s.swing.releasedAt = null;
      s.swing.recoveryCatch = false;
      s.swing.earlyRecoveryCatch = undefined;
      s.swing.goldAttempt = undefined;
      if (s.swing.releaseKick) s.swing.releaseKick.remaining = 0;
      if (s.swing.regripReadyCue) s.swing.readyCueSent = true;
    }
    if (!s.inputHeld) return;
    s.inputHeld = false;
    // The first lesson also accepts a deliberate release just after a safe turn exit.
    if (allowReward && s.phase === 'playing' && s.mode === 'practice' && s.practice.lessonId === 0
      && s.swing.turnId === s.lastScoredTurnId && s.swing.chargedTime > 0 && s.practice.creditedTurnId !== s.swing.turnId) {
      s.practice.successfulTurns++; s.practice.creditedTurnId = s.swing.turnId;
    }
    if (s.swing.engaged) {
      const arc = s.segments[s.swing.anchorIndex];
      let kick = false;
      this.missedDeparture = null;
      if (allowReward && s.phase === 'playing' && arc?.type === 'arc') {
        s.swing.missedRelease = releasedExitAim(s, arc, s.swing.anchorIndex, this.previewClearances);
        const straight = s.segments[s.swing.anchorIndex + 1];
        if (straight?.type === 'straight' && (s.swing.missedRelease === 'inside' || s.swing.missedRelease === 'outside')) {
          this.missedDeparture = { straightId: straight.id,
            correction: s.swing.missedRelease === 'inside' ? 'previousEarlier' : 'previousLater' };
        }
        s.swing.releasedAt = s.elapsed;
        s.swing.releasedDistance = s.distance;
        s.swing.releaseCandidate = s.swing.releaseWindow && s.swing.missedRelease === 'clear'
          && s.swing.chargedTime >= C.CHARGE_SECONDS;
        // Bridge a clean lift that still has a noticeable coast to the exit.
        // A later lift hands straight over to the verified launch.
        if (s.mode === 'endless' && s.swing.releaseCandidate && !s.swing.releaseKick && straight?.type === 'straight'
            && straight.startS - s.pathS >= s.speed * C.RELEASE_KICK_MIN_LEAD_SECONDS) {
          const precision = exitPrecision(s, straight);
          const speedRatio = C.RELEASE_KICK_MIN_RATIO + precision * (C.RELEASE_KICK_MAX_RATIO - C.RELEASE_KICK_MIN_RATIO);
          s.swing.releaseKick = { remaining: C.RELEASE_KICK_SECONDS, speedRatio };
          kick = true;
        }
      }
      s.swing.engaged = false;
      this.emit({ type: 'release', turnId: s.swing.turnId, tension: s.swing.tension,
        charged: s.swing.chargedTime >= C.CHARGE_SECONDS, canceled: !allowReward,
        ...(allowReward && s.swing.releaseCandidate ? { aligned: true } : {}), ...(kick ? { kick: true } : {}) });
    }
  }
  pause() {
    const s = this.state;
    if (s.phase === 'paused') { s.resumeCountdown = 0; return; }
    if (s.phase !== 'playing' && s.phase !== 'crashing') return;
    this.resumePhase = s.phase;
    this.release(false);
    s.swing.releaseCandidate = false;
    s.phase = 'paused';
    s.resumeCountdown = 0;
    s.previousPose = { x: s.carX, z: s.carZ, heading: s.heading };
    this.accumulator = 0;
  }
  resume() {
    if (this.state.phase === 'paused' && this.state.resumeCountdown === 0) {
      this.state.resumeCountdown = C.RESUME_SECONDS;
      this.accumulator = 0;
    }
  }
  crash(cause: NonNullable<GameRuntimeState['crashCause']>) {
    const s = this.state;
    if (s.phase !== 'playing') return;
    s.phase = 'crashing';
    this.pendingExit = null;
    s.inputHeld = false;
    s.swing.engaged = false;
    s.overdriveActive = false;
    s.swing.releaseCandidate = false;
    s.swing.releaseWindow = false;
    s.swing.releaseReady = false;
    if (s.swing.releaseKick) s.swing.releaseKick.remaining = 0;
    s.burstRemaining = 0;
    s.goldKickRemaining = 0;
    cancelEdgeRecovery(s.edgeRecovery);
    s.crashCause = cause;
    s.crashElapsed = 0;
    this.emit({ type: 'crash', cause });
  }
  /** Frame time is only an input to the accumulator; gameplay always steps at 60 Hz. */
  advance(frameDelta: number) {
    if (!Number.isFinite(frameDelta) || frameDelta <= 0) return;
    const s = this.state;
    if (s.phase === 'menu' || s.phase === 'gameOver' || s.phase === 'practiceComplete' || (s.phase === 'paused' && !s.resumeCountdown)) {
      this.accumulator = 0; return;
    }
    this.accumulator += Math.min(frameDelta, C.FIXED_DT * C.MAX_SUBSTEPS);
    let steps = 0;
    while (this.accumulator + 1e-9 >= C.FIXED_DT && steps < C.MAX_SUBSTEPS) {
      this.step();
      this.accumulator = Math.max(0, this.accumulator - C.FIXED_DT);
      steps++;
    }
  }
  renderPose(): CarPose {
    const s = this.state;
    if (s.phase !== 'playing') return { x: s.carX, z: s.carZ, heading: s.heading };
    const a = clamp(this.accumulator / C.FIXED_DT, 0, 1);
    return { x: s.previousPose.x + (s.carX - s.previousPose.x) * a,
      z: s.previousPose.z + (s.carZ - s.previousPose.z) * a,
      heading: s.previousPose.heading + normalizeAngle(s.heading - s.previousPose.heading) * a };
  }
  private resolveContext() {
    const s = this.state;
    const current = s.segments[s.currentSegmentIndex];
    let arcIndex = current.type === 'arc' ? s.currentSegmentIndex : -1;
    let next = -1;
    for (let i = s.currentSegmentIndex; i < s.segments.length; i++) {
      if (s.segments[i].type === 'arc') { next = i; break; }
    }
    const linksToNext = current.type === 'straight' && current.quickSwitch;
    if (arcIndex < 0 && next >= 0 && (linksToNext || s.segments[next].startS - s.pathS <= C.ARC_CONTROL_LEAD)) {
      arcIndex = next;
    }
    const previous = s.segments[s.currentSegmentIndex - 1];
    // A late release belongs to the first anchor until its exit has been scored.
    if (this.pendingExit && this.pendingExit.arc === previous) arcIndex = s.currentSegmentIndex - 1;
    if (arcIndex < 0 && previous?.type === 'arc' && s.pathS - current.startS <= C.ARC_CONTROL_EXIT) arcIndex = s.currentSegmentIndex - 1;
    // Holding through the exit keeps pulling on the same anchor. No automatic release or transfer.
    if (s.swing.engaged && s.inputHeld && s.swing.anchorIndex >= 0) arcIndex = s.swing.anchorIndex;
    s.nextArcIndex = next;
    s.activeArcIndex = arcIndex;
    if (arcIndex < 0) {
      s.activeArcZone = -1; s.swing.anchorIndex = -1; s.swing.releaseWindow = false; s.swing.releaseReady = false;
      return;
    }
    const arc = s.segments[arcIndex] as ArcSegment;
    if (s.swing.turnId !== arc.id) {
      s.swing = { ...emptySwing(s.swing.quality), turnId: arc.id, anchorIndex: arcIndex };
    }
    s.swing.anchorIndex = arcIndex;
    s.swing.cornerProgress = clamp((s.pathS - arc.startS) / segmentLength(arc), 0, 1);
    s.swing.zoneProgress = clamp((s.pathS - arc.startS + C.ARC_CONTROL_LEAD) / (segmentLength(arc) + C.ARC_CONTROL_LEAD), 0, 1);
    s.activeArcZone = s.swing.zoneProgress;
    s.swing.releaseWindow = (current.id === arc.id && s.swing.cornerProgress >= C.RELEASE_WINDOW_START)
      || (this.pendingExit?.arc.id === arc.id && s.elapsed < this.pendingExit.expires);
    s.swing.exitAim = s.swing.releaseWindow && s.swing.engaged
      ? exitAim(s, arc, arcIndex, this.previewClearances) : 'none';
    s.swing.releaseReady = s.swing.exitAim === 'clear';
    s.swing.radialError = -s.lateralOffset * arc.direction;
  }
  private finishTurn(arc: ArcSegment) {
    const s = this.state;
    const swing = s.swing;
    if (arc.id <= s.lastScoredTurnId || swing.turnId !== arc.id || s.phase !== 'playing') return;
    const exitAngle = Math.abs(normalizeAngle(Math.atan2(s.velZ, s.velX) - arc.endHeading));
    const quality = gradeTurn(swing, exitAngle);
    s.combo = quality === 'weak' ? 0 : s.combo + 1;
    s.multiplier = quality === 'weak' ? 1 : Math.min(s.combo + 1, 8);
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    const slingshot = swing.releaseCandidate && !swing.engaged && swing.chargedTime >= C.CHARGE_SECONDS
      && exitAngle <= C.BURST_EXIT_ANGLE;
    const entry = s.segments[s.swing.anchorIndex - 1];
    const switchStage = entry?.type === 'straight' ? entry.quickSwitch : undefined;
    const firstBend = s.segments[s.swing.anchorIndex - 2];
    const linkedLaunch = slingshot && !!switchStage &&
      s.lastTurn?.slingshot === true && s.lastTurn.turnId === firstBend?.id;
    const tripleLink = linkedLaunch && switchStage === 2 && s.lastTurn?.linkedLaunch === true;
    const tracksLaunchStreak = s.mode === 'endless' || s.practice.lessonId === 2;
    const startsOverdrive = slingshot && tracksLaunchStreak && (tripleLink || s.launchChain === C.OVERDRIVE_CHAIN - 1);
    const exit = s.segments[swing.anchorIndex + 1];
    const precision = s.mode === 'endless' && slingshot && exit?.type === 'straight'
      ? exitPrecision(s, exit) : 0;
    const overdriveExtended = !startsOverdrive && canExtendOverdrive(s) && precision >= C.OVERDRIVE_EXTENSION_PRECISION;
    const overdrive = startsOverdrive || overdriveExtended;
    const launchPrecision = linkedLaunch || overdrive ? 0 : precision;
    const linkCarryTime = s.mode === 'endless' && linkedLaunch && !overdrive && switchStage === 2 &&
      exit?.type === 'straight' && !exit.quickSwitch && precision >= C.CENTERED_CARRY_PRECISION
      ? straightBurstBudget(s, exit, C.LINKED_BURST_SPEED_RATIO, C.LINKED_RECOVERY_BURST_SECONDS, C.TRIPLE_LINK_APPROACH_RESERVE_SECONDS)
      : 0;
    const centredCarry = slingshot && quality === 'perfect' && exit?.type === 'straight'
      && canCarryCentredLaunch(s, exit, launchPrecision);
    const recoverySlingshot = s.mode === 'endless' && slingshot && swing.recoveryCatch && quality !== 'weak' && !linkedLaunch && !overdrive;
    const comebackLaunch = slingshot && canEarnComeback(s);
    const comebackOverdrive = startsOverdrive && !tripleLink && this.comebackChain;
    const rebuiltFromSave = quality !== 'weak' && s.lastTurn?.earlyRecoveryCatch === true && !s.lastTurn.slingshot;
    this.comebackChain = slingshot && !overdrive && (comebackLaunch || rebuiltFromSave || this.comebackChain);
    const base = quality === 'perfect' ? C.SCORE_PERFECT : quality === 'good' ? C.SCORE_GOOD : C.SCORE_WEAK;
    const points = (base + (slingshot ? C.BURST_SCORE : 0) +
      (tripleLink ? C.TRIPLE_LINK_SCORE : linkedLaunch ? C.LINKED_LAUNCH_SCORE : 0)) * s.multiplier;
    const overdrivePoints = s.mode === 'endless' && startsOverdrive && !tripleLink ? C.OVERDRIVE_STREAK_POINTS : 0;
    const missedOverdrive = !slingshot && tracksLaunchStreak && s.launchChain === C.OVERDRIVE_CHAIN - 1;
    const missedSecondLaunch = !slingshot && s.mode === 'endless' && s.launchChain === 1 && quality !== 'weak' &&
      swing.releasedAt !== null && swing.missedRelease === 'inside';
    const result: TurnResult = { turnId: arc.id, quality, points, exitAngle,
      centralRatio: swing.centralTime / Math.max(swing.turnTime, 1e-6), slingshot, launchPrecision,
      overdrive, overdriveExtended, linkedLaunch, tripleLink,
      ...(overdrivePoints ? { overdrivePoints } : {}),
      ...(linkCarryTime > C.LINKED_BURST_SECONDS ? { linkedRecoveryCarry: true } : {}),
      ...(centredCarry ? { centredCarry: true } : {}), ...(swing.recoveryCatch ? { recoveryCatch: true } : {}),
      ...(swing.earlyRecoveryCatch ? { earlyRecoveryCatch: true } : {}),
      ...(recoverySlingshot ? { recoverySlingshot: true } : {}),
      ...(comebackLaunch ? { comebackLaunch: true } : {}),
      ...(comebackOverdrive ? { comebackOverdrive: true } : {}),
      ...(slingshot && swing.goldAttempt ? { goldAttempt: true } : {}),
      ...(missedOverdrive ? { missedOverdrive: true } : {}),
      ...(missedSecondLaunch ? { missedSecondLaunch: true } : {}) };
    s.score += points + overdrivePoints;
    s.turnsCompleted++;
    if (quality === 'perfect') s.perfectTurns++;
    if (quality === 'good') s.goodTurns++;
    if (s.mode === 'practice') {
      const success = s.practice.lessonId === 0 ? !swing.engaged && swing.turnTime > 0 && swing.chargedTime > 0
        : s.practice.lessonId === 1 ? quality !== 'weak' : slingshot;
      if (success) { s.practice.successfulTurns++; s.practice.creditedTurnId = arc.id; }
    }
    s.lastScoredTurnId = arc.id;
    s.lastTurn = result;
    if (linkedLaunch) s.linkedLaunches++;
    if (tripleLink) s.tripleLinks++;
    this.emit({ type: 'turn', result });
    s.launchChain = slingshot && tracksLaunchStreak ? s.launchChain + 1 : 0;
    s.bestLaunchChain = Math.max(s.bestLaunchChain, s.launchChain);
    if (slingshot) {
      s.overdriveActive = overdrive;
      s.burstRemaining = overdrive ? C.OVERDRIVE_SECONDS : linkedLaunch ? Math.max(C.LINKED_BURST_SECONDS, linkCarryTime)
        : ordinaryBurstSeconds(result);
      if (exit?.type === 'straight' && carriesBurstToCatch(exit, result)) {
        const speedRatio = burstSpeedRatio(result, overdrive);
        const crossingSeconds = Math.max(0, exit.startS + exit.length - s.pathS) / (s.paceSpeed * (1 + speedRatio));
        const openingCatchSeconds = overdriveExtended ? C.OPENING_EXTENSION_CATCH_SECONDS : C.OPENING_OVERDRIVE_CATCH_SECONDS;
        const ordinaryCatchSeconds = comebackLaunch ? C.COMEBACK_CARRY_CATCH_SECONDS : C.CENTERED_CARRY_CATCH_SECONDS;
        const carryTime = exit.quickSwitch ? crossingSeconds + C.LINK_CATCH_TAPER_SECONDS
          : centredCarry || comebackLaunch ? Math.min(C.ORDINARY_CARRY_MAX_SECONDS, crossingSeconds + ordinaryCatchSeconds)
          : Math.min(C.OPENING_OVERDRIVE_MAX_SECONDS, crossingSeconds + openingCatchSeconds);
        s.burstRemaining = Math.max(s.burstRemaining, carryTime);
      }
      if (tripleLink && overdrive && exit?.type === 'straight' && !exit.quickSwitch) {
        // Spend more of the recovery straight at speed after three linked pulls.
        // Budget at peak speed and leave room to settle before the next catch.
        const carryTime = straightBurstBudget(s, exit, C.OVERDRIVE_SPEED_RATIO,
          C.TRIPLE_LINK_MAX_BURST_SECONDS, C.TRIPLE_LINK_APPROACH_RESERVE_SECONDS);
        s.burstRemaining = Math.max(C.OVERDRIVE_SECONDS, carryTime);
      }
      if (exit?.type === 'straight' && exit.goldLine && quality === 'perfect' && precision > C.CENTERED_RECOVERY_MIN_PRECISION
          && !swing.goldAttempt && !aimsAtGoldLine(s, exit)) {
        // A clean centre line can spend more of the long straight under power.
        // Leave the last approach at base pace, as on a Gold Line launch.
        const strength = clamp((precision - C.CENTERED_RECOVERY_MIN_PRECISION)
          / (C.CENTERED_CARRY_PRECISION - C.CENTERED_RECOVERY_MIN_PRECISION), 0, 1);
        const carryTime = straightBurstBudget(s, exit, burstSpeedRatio(result, overdrive),
          s.burstRemaining + strength * C.CENTERED_RECOVERY_EXTRA_SECONDS, C.GOLD_LINE_APPROACH_RESERVE_SECONDS);
        s.burstRemaining = Math.max(s.burstRemaining, carryTime);
      }
      s.slingshots++;
      if (s.overdriveActive) {
        if (overdriveExtended) s.overdriveExtensions++;
        else s.overdrives++;
        if (comebackOverdrive) s.comebackOverdrives++;
        // The centred extension is also the first verified launch of the next streak.
        s.launchChain = overdriveExtended ? 1 : 0;
        this.emit({ type: 'overdrive', ...(overdriveExtended ? { extended: true } : {}),
          ...(tripleLink ? { tripleLink: true } : {}), ...(comebackOverdrive ? { comeback: true } : {}) });
      } else {
        const launchStep = s.launchChain === C.OVERDRIVE_CHAIN - 1 ? 2 : 1;
        this.emit(linkedLaunch ? { type: 'burst', linked: true, launchStep }
          : { type: 'burst', precision: launchPrecision, launchStep, ...(recoverySlingshot ? { recovered: true } : {}),
            ...(comebackLaunch ? { comeback: true } : {}) });
      }
    }
    // Preserve the live tether until the player lets go; the turn result is already committed once.
    s.swing.quality = quality;
    s.swing.releaseCandidate = false;
    if (s.swing.releaseKick) s.swing.releaseKick.remaining = 0;
    s.swing.releaseWindow = false;
    s.swing.releaseReady = false;
  }
  private carryLaunchToQueuedCatch(road: StraightSegment) {
    const s = this.state, turn = s.lastTurn;
    if (s.mode !== 'endless' || !s.inputHeld || s.burstRemaining <= C.BURST_TAPER_SECONDS ||
        !turn?.slingshot || turn.recoveryCatch ||
        turn.centredCarry || turn.quality !== 'perfect' || turn.turnId + 1 !== road.id || !isOrdinaryConnector(road)) return;

    const opening = s.turnsCompleted === 1;
    const laterOverdrive = s.overdriveActive && s.overdrives > 1 && turn.overdrivePoints && !turn.comebackOverdrive;
    if (!opening && !laterOverdrive) return;

    // A slightly early first release can keep its speed if the player queues another pull.
    const previous = s.segments[s.currentSegmentIndex - 1];
    if (opening && (previous?.type !== 'arc' || normalizeAngle(s.heading - road.startHeading) * previous.direction >= 0)) return;

    const next = s.segments[s.currentSegmentIndex + 1], exit = s.segments[s.currentSegmentIndex + 2];
    // Keep the Gold catch at ordinary pace and give the loaded cable room to settle.
    const minimumRadius = s.paceSpeed * (opening ? 1.44 : 1.64);
    const minimumPrecision = opening ? .5 : C.CENTERED_CARRY_PRECISION;
    if (next?.type !== 'arc' || next.radius < minimumRadius || exit?.type !== 'straight' || exit.goldLine ||
        exitPrecision(s, road) < minimumPrecision) return;

    const crossingSeconds = (next.startS - s.pathS) / (s.paceSpeed * (1 + burstSpeedRatio(turn, s.overdriveActive)));
    const carryTime = Math.min(C.ORDINARY_CARRY_MAX_SECONDS, crossingSeconds + C.CENTERED_CARRY_CATCH_SECONDS);
    s.burstRemaining = Math.max(s.burstRemaining, carryTime);
    s.lastTurn = { ...turn, centredCarry: true };
  }
  private scoreGoldLine(segment: TrackSegment, previousPath: number) {
    const s = this.state;
    if (segment.type !== 'straight' || !segment.goldLine || segment.id <= s.lastGoldLineId) return;
    const line = segment.goldLine;
    const lineS = segment.startS + line.distance;
    if (previousPath >= lineS || s.pathS < lineS) return;
    s.lastGoldLineId = segment.id;
    if (s.mode !== 'endless' || s.swing.engaged || !s.lastTurn?.slingshot
        || s.lastTurn.turnId !== s.segments[s.currentSegmentIndex - 1]?.id) return;

    // The wheel checks already passed. Score the actual crossing within this tick.
    const t = (lineS - previousPath) / (s.pathS - previousPath);
    const x = s.previousPose.x + (s.carX - s.previousPose.x) * t - segment.start.x;
    const z = s.previousPose.z + (s.carZ - s.previousPose.z) * t - segment.start.z;
    const lateral = z * Math.cos(segment.startHeading) - x * Math.sin(segment.startHeading);
    const miss = Math.abs(lateral - line.lateral) - line.halfWidth;
    if (miss > 0) {
      if (s.lastTurn.goldAttempt && miss <= C.GOLD_LINE_NEAR_MISS_DISTANCE) {
        s.closestGoldMiss = Math.min(s.closestGoldMiss ?? Infinity, miss);
        this.emit({ type: 'goldNearMiss', segmentId: segment.id, lateral });
      }
      return;
    }
    const points = C.GOLD_LINE_SCORE * s.multiplier;
    s.goldLines++;
    s.score += points;
    const cap = s.overdriveActive ? C.OVERDRIVE_SECONDS : ordinaryBurstSeconds(s.lastTurn);
    const extra = Math.min(cap, s.burstRemaining + C.GOLD_LINE_EXTEND_SECONDS);
    // Reserve the extra distance of the short kick, then budget the sustained surge.
    const carry = straightBurstBudget(s, segment, burstSpeedRatio(s.lastTurn, s.overdriveActive),
      C.GOLD_LINE_MAX_BURST_SECONDS, C.GOLD_LINE_APPROACH_RESERVE_SECONDS, C.GOLD_LINE_KICK_RATIO * C.GOLD_LINE_KICK_SECONDS);
    s.burstRemaining = Math.max(s.burstRemaining, extra, carry);
    s.goldKickRemaining = C.GOLD_LINE_KICK_SECONDS;
    this.emit({ type: 'goldLine', turnId: s.lastTurn.turnId, segmentId: segment.id, points, overdrive: s.overdriveActive });
  }
  step() {
    const s = this.state;
    const dt = C.FIXED_DT;
    if (s.phase === 'paused') {
      if (s.resumeCountdown > 0) {
        s.resumeCountdown = Math.max(0, s.resumeCountdown - dt);
        if (s.resumeCountdown < 1e-6) { s.resumeCountdown = 0; s.phase = this.resumePhase; }
      }
      return;
    }
    if (s.phase === 'crashing') {
      s.crashElapsed = Math.min(C.CRASH_SECONDS, s.crashElapsed + dt);
      if (s.crashElapsed >= C.CRASH_SECONDS - 1e-6) s.phase = 'gameOver';
      return;
    }
    if (s.phase !== 'playing') return;
    s.previousPose = { x: s.carX, z: s.carZ, heading: s.heading };
    Object.assign(this.history[this.historyCount++ % this.history.length], s.previousPose);
    this.resolveContext();
    const segment = s.segments[s.currentSegmentIndex];
    const inCorner = segment.type === 'arc';
    const swing = s.swing;
    const targetTension = s.inputHeld && this.canCatch() ? 1 : 0;
    if (targetTension === 1 && !swing.engaged) this.attachSling();
    const rate = targetTension > swing.tension ? C.TENSION_RISE_RATE : C.TENSION_DROP_RATE;
    swing.tension += clamp(targetTension - swing.tension, -rate * dt, rate * dt);
    swing.engaged = targetTension === 1;
    const nextArc = s.segments[s.nextArcIndex];
    const entry = inCorner ? s.segments[s.currentSegmentIndex - 1] : undefined;
    s.paceSpeed = s.mode === 'practice' ? C.INITIAL_SPEED : paceAtTime(s.elapsed + dt);
    if (segment.type === 'straight') this.carryLaunchToQueuedCatch(segment);
    const catchBlend = catchBurstBlend(entry, s.lastTurn, s.pathS - segment.startS, s.paceSpeed);
    const boostCutoff = segment.type === 'straight' && carriesBurstToCatch(segment, s.lastTurn)
      ? 0 : C.ARC_CONTROL_LEAD;
    if (catchBlend <= 0 && ((nextArc && nextArc.startS - s.pathS <= boostCutoff) || swing.engaged)) s.burstRemaining = 0;
    else s.burstRemaining = Math.max(0, s.burstRemaining - dt);
    if (s.burstRemaining <= 0) s.overdriveActive = false;
    const burstWeight = Math.min(1, s.burstRemaining / C.BURST_TAPER_SECONDS, inCorner ? catchBlend : 1);
    const burstPace = burstSpeedRatio(s.lastTurn, s.overdriveActive);
    const goldKick = s.burstRemaining > 0 && !inCorner
      ? C.GOLD_LINE_KICK_RATIO * (s.goldKickRemaining / C.GOLD_LINE_KICK_SECONDS) : 0;
    s.goldKickRemaining = goldKick > 0 ? Math.max(0, s.goldKickRemaining - dt) : 0;
    const kick = swing.releaseKick;
    const releasePush = kick && swing.releaseCandidate && !swing.engaged
      ? kick.speedRatio * clamp(kick.remaining / C.RELEASE_KICK_TAPER_SECONDS, 0, 1) : 0;
    if (kick) kick.remaining = Math.max(0, kick.remaining - dt);
    s.speed = s.mode === 'practice' ? C.INITIAL_SPEED : s.paceSpeed * (1 + Math.max(burstPace * burstWeight, releasePush) + goldKick);
    s.turnRate = 0;
    const anchor = s.segments[swing.anchorIndex];
    if (swing.engaged && anchor?.type === 'arc') {
      const dx = anchor.center.x - s.carX, dz = anchor.center.z - s.carZ;
      const radius = Math.max(2, Math.hypot(dx, dz));
      const tangentHeading = Math.atan2(dz, dx) - anchor.direction * Math.PI / 2;
      const radialError = normalizeAngle(tangentHeading - s.heading);
      const grip = C.SLING_INITIAL_GRIP + (1 - C.SLING_INITIAL_GRIP) * swing.tension;
      // The arc centre is the steering pivot. Presentation can inset the visible winch.
      // Only a held cable applies radial damping around this pivot.
      const rate = anchor.direction * s.speed / radius + radialError * C.SLING_RADIAL_DAMPING;
      const handlingScale = Math.max(1, s.speed / C.SLING_REFERENCE_SPEED);
      const limit = Math.min(C.SLING_MAX_TURN_RATE * handlingScale,
        C.SLING_MAX_ACCELERATION * handlingScale ** 2 / s.speed);
      s.turnRate = anchor.direction * clamp(rate * anchor.direction * grip, 0, limit);
    }
    const headingChange = s.turnRate * dt;
    const midHeading = s.heading + headingChange * 0.5;
    s.carX += Math.cos(midHeading) * s.speed * dt;
    s.carZ += Math.sin(midHeading) * s.speed * dt;
    s.heading = normalizeAngle(s.heading + headingChange);
    s.velX = Math.cos(s.heading) * s.speed;
    s.velZ = Math.sin(s.heading) * s.speed;
    let exited: ArcSegment | null = null;
    while (s.currentSegmentIndex < s.segments.length - 1) {
      const passed = s.segments[s.currentSegmentIndex];
      const beyondExit = (s.carX - passed.end.x) * Math.cos(passed.endHeading)
        + (s.carZ - passed.end.z) * Math.sin(passed.endHeading);
      if (beyondExit < 0) break;
      if (passed.type === 'arc') exited = passed;
      s.currentSegmentIndex++;
    }
    const current = s.segments[s.currentSegmentIndex];
    const localDistance = projectRoadDistance({ x: s.carX, z: s.carZ }, current);
    const previousPath = s.pathS;
    s.pathS = current.startS + localDistance;
    s.furthestPathS = Math.max(s.furthestPathS,s.pathS);
    const pose = segmentPose(current, localDistance);
    s.roadHeading = pose.heading;
    s.lateralOffset = -(s.carX - pose.x) * Math.sin(pose.heading) + (s.carZ - pose.z) * Math.cos(pose.heading);
    s.lateralVelocity = -s.velX * Math.sin(pose.heading) + s.velZ * Math.cos(pose.heading);
    s.elapsed += dt;
    // Fixed contact dimensions on every platform; no invisible tension-dependent grace.
    const clearance = wheelClearances(s.carX,s.carZ,s.heading,s.segments,s.currentSegmentIndex,this.clearances);
    if (clearance < -1e-6) {
      const pose = { x:s.carX, z:s.carZ, heading:s.heading };
      const {wheel,point} = crossingWheel(s.previousPose,pose,s.segments,s.currentSegmentIndex,this.clearances);
      const path = [];
      for (let i = Math.max(0,this.historyCount-this.history.length); i < this.historyCount; i++) {
        const p = this.history[i % this.history.length];
        path.push(wheelPoint(p.x,p.z,Math.cos(p.heading),Math.sin(p.heading),wheel));
      }
      path.push(point);
      const boundary = roadAtWheelContact(point, s.segments, s.currentSegmentIndex);
      const outside = boundary.type === 'arc' && Math.hypot(point.x - boundary.center.x, point.z - boundary.center.z) > boundary.radius;
      const missedRelease = swing.missedRelease;
      const departure = !swing.engaged && this.missedDeparture?.straightId === segment.id ? this.missedDeparture : null;
      const correction = departure ? departure.correction
        : boundary.type === 'arc' && swing.chargedTime === 0 && !swing.engaged && !s.inputHeld && missedRelease === 'none' ? 'grab'
        : !swing.engaged && missedRelease === 'outside' ? 'later'
        : !swing.engaged && missedRelease === 'inside' ? 'earlier'
        : swing.engaged && boundary.type === 'arc' && !outside ? 'earlier' : null;
      s.crashContact = { ...pose, point, path, wheel:wheel.name, side:Math.sign(wheel.side), correction,
        velocity:{x:s.velX,z:s.velZ}, turnRate:s.turnRate, lateralSpeed:s.lateralVelocity };
      s.edgeWarning = 1;
      this.crash(boundary.type === 'arc' ? outside ? 'outside' : 'inside' : 'roadEdge');
      return;
    }
    s.distance += s.speed * dt;
    s.score += s.speed * dt * C.SCORE_PER_METER;
    const recoveredTurn = advanceEdgeRecovery(s.edgeRecovery, inCorner ? segment.id : null, clearance, this.clearances, dt);
    if (recoveredTurn !== null) {
      s.score += 20; s.closeCalls++;
      const wheel = WHEELS[s.edgeRecovery.closestWheel];
      const before = this.history[Math.max(0, this.historyCount - 4) % this.history.length];
      const from = wheelPoint(before.x, before.z, Math.cos(before.heading), Math.sin(before.heading), wheel);
      const point = wheelPoint(s.carX, s.carZ, Math.cos(s.heading), Math.sin(s.heading), wheel);
      this.emit({ type: 'closeCall', turnId: recoveredTurn, points: 20, wheel: wheel.name, side: Math.sign(wheel.side), from, point });
    }
    if (inCorner && swing.turnId === segment.id) {
      swing.turnTime += dt;
      if (Math.abs(s.lateralOffset) <= C.ROAD_HALF_WIDTH * 0.5) swing.centralTime += dt;
      // At high pace, credit distance under load in reference-speed seconds.
      // A short bend can still charge before its valid release window closes.
      if (swing.tension >= C.CHARGE_TENSION) {
        swing.chargedTime += dt * Math.max(1, s.paceSpeed / C.SLING_REFERENCE_SPEED);
      }
    }
    if (exited && swing.engaged && swing.turnId === exited.id && swing.chargedTime >= C.CHARGE_SECONDS) {
      this.pendingExit = { arc: exited, expires: s.elapsed + C.RELEASE_WINDOW_TAIL };
    } else if (exited) this.finishTurn(exited);
    if (this.pendingExit && (!swing.engaged || s.elapsed >= this.pendingExit.expires)) {
      const { arc } = this.pendingExit;
      this.pendingExit = null;
      this.finishTurn(arc);
    }
    this.scoreGoldLine(current, previousPath);
    this.resolveContext();
    // Presentation events survive catch-up frames. Collision checks above always win.
    // The latches live with the stable turn, so feathering/regrabbing cannot spam cues.
    const liveSwing = s.swing;
    if (liveSwing.engaged && liveSwing.turnId > s.lastScoredTurnId) {
      if (liveSwing.chargedTime >= C.CHARGE_SECONDS && !liveSwing.chargedCueSent) {
        liveSwing.chargedCueSent = true;
        this.emit({ type: 'charged', turnId: liveSwing.turnId });
      }
      if (liveSwing.releaseReady && liveSwing.chargedTime >= C.CHARGE_SECONDS && !liveSwing.readyCueSent) {
        liveSwing.readyCueSent = true;
        this.emit({ type: 'releaseReady', turnId: liveSwing.turnId, ...(liveSwing.regripReadyCue ? { regrip: true } : {}) });
      }
    }
    s.swing.slip = clamp(Math.abs(s.turnRate) * s.speed / 65 + Math.abs(s.lateralVelocity) / 8, 0, 1);
    s.swing.lineState = s.swing.engaged ? 'loading' : s.swing.slip > 0.2 ? 'drifting' : 'neutral';
    s.edgeWarning = clamp(1 - clearance / 1.2, 0, 1);
    const lastTurn = s.lastTurn;
    if (current.type === 'arc' && lastTurn && current.id > lastTurn.turnId && s.carriedTurnId !== lastTurn.turnId &&
        localDistance <= s.speed * dt * 1.1 && Math.abs(s.lateralOffset) <= C.ROAD_HALF_WIDTH * .5) {
      const recovered = clearance >= .75 && (lastTurn.earlyRecoveryCatch ||
        (lastTurn.recoveryCatch && lastTurn.quality !== 'weak'));
      if (lastTurn.quality === 'perfect' || recovered) {
        s.carriedTurnId = lastTurn.turnId;
        this.emit({ type: 'carry', turnId: lastTurn.turnId, entryTurnId: current.id,
          ...(recovered ? { recovered: true } : {}) });
      }
    }
    if (s.mode === 'practice') {
      const finish = s.segments[s.segments.length - 1].startS + 14;
      if (s.pathS >= finish) {
        const requiredTurns = s.segments.filter(segment => segment.type === 'arc').length;
        s.practice.completed = s.turnsCompleted === requiredTurns && s.practice.successfulTurns >= (s.practice.lessonId === 2 ? 1 : 2);
        this.release(false); s.phase = 'practiceComplete'; s.burstRemaining = 0;
        this.emit({ type: 'practiceComplete', lessonId: s.practice.lessonId, success: s.practice.completed });
      }
      return;
    }
    // One hidden segment per step bounds generation work. The rendered horizon is shorter.
    if (s.segments.length - s.currentSegmentIndex < C.SEGMENT_BUFFER_AHEAD) {
      s.segments = extendTrack(s.segments, 1, s.distance, s.seed);
    }
    if (s.currentSegmentIndex > C.SEGMENT_CULL_BEHIND + 2) {
      const count = s.currentSegmentIndex - C.SEGMENT_CULL_BEHIND;
      s.segments = s.segments.slice(count);
      s.currentSegmentIndex -= count;
      s.activeArcIndex = s.activeArcIndex >= 0 ? s.activeArcIndex - count : -1;
      s.nextArcIndex = s.nextArcIndex >= 0 ? s.nextArcIndex - count : -1;
      s.swing.anchorIndex = s.swing.anchorIndex >= 0 ? s.swing.anchorIndex - count : -1;
    }
  }
}
