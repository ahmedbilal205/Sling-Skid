import * as C from './constants';
import { paceAtTime } from './speedProgression';
import type { ArcSegment, CarPose, GameEventPayload, GameRuntimeState, GameSettings, LessonId, SwingState, TurnResult } from './types';
import { extendTrack, generateInitialTrack } from '../track/trackGenerator';
import { clamp, roadClearance, normalizeAngle, projectRoadDistance, segmentLength, segmentPose } from '../track/roadMath';
import { createPracticeRoad } from '../track/practiceRoad';
import { advanceEdgeRecovery, cancelEdgeRecovery, emptyEdgeRecovery } from './edgeRecovery';
import { DEFAULT_SETTINGS } from './settings';
export { DEFAULT_SETTINGS } from './settings';

export function emptySwing(quality: SwingState['quality'] = 'none'): SwingState {
  return { engaged: false, anchorIndex: -1, turnId: -1, tension: 0, zoneProgress: 0, cornerProgress: 0,
    turnTime: 0, centralTime: 0, chargedTime: 0, releaseCandidate: false, releaseWindow: false, releaseReady: false,
    chargedCueSent: false, readyCueSent: false, slip: 0, radialError: 0, lineState: 'neutral', quality };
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
  private accumulator = 0;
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
      previousPose: { x: 0, z: 0, heading: 0 }, pathS: 0, lateralOffset: 0, lateralVelocity: 0,
      inputHeld: false, hasPulledIn: false, speed: C.INITIAL_SPEED, paceSpeed: C.INITIAL_SPEED,
      distance: 0, score: 0, combo: 0, multiplier: 1, turnsCompleted: 0, perfectTurns: 0,
      goodTurns: 0, closeCalls: 0, edgeRecovery: emptyEdgeRecovery(),
      slingshots: 0, bestCombo: 0, swing: emptySwing(), segments: generateInitialTrack(seed),
      currentSegmentIndex: 0, nextArcIndex: 1, activeArcIndex: -1, activeArcZone: -1,
      burstRemaining: 0, edgeWarning: 0, crashCause: null, crashElapsed: 0, resumeCountdown: 0,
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
    s.swing.releaseCandidate = false;
    if (s.activeArcIndex >= 0) {
      s.swing.engaged = true;
      s.hasPulledIn = true;
      this.emit({ type: 'attach' });
    }
  }
  release(allowReward = true) {
    const s = this.state;
    if (!allowReward) cancelEdgeRecovery(s.edgeRecovery);
    if (!s.inputHeld) return;
    s.inputHeld = false;
    // The first lesson also accepts a deliberate release just after a safe turn exit.
    if (allowReward && s.phase === 'playing' && s.mode === 'practice' && s.practice.lessonId === 0
      && s.swing.turnId === s.lastScoredTurnId && s.swing.chargedTime > 0 && s.practice.creditedTurnId !== s.swing.turnId) {
      s.practice.successfulTurns++; s.practice.creditedTurnId = s.swing.turnId;
    }
    if (s.swing.engaged) {
      s.swing.releaseCandidate = allowReward && s.phase === 'playing' && s.swing.releaseWindow
        && s.swing.chargedTime >= C.CHARGE_SECONDS;
      s.swing.engaged = false;
      this.emit({ type: 'release', tension: s.swing.tension, canceled: !allowReward });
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
    s.inputHeld = false;
    s.swing.engaged = false;
    s.swing.releaseCandidate = false;
    s.swing.releaseWindow = false;
    s.swing.releaseReady = false;
    s.burstRemaining = 0;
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
    if (arcIndex < 0 && next >= 0 && s.segments[next].startS - s.pathS <= C.ARC_CONTROL_LEAD) arcIndex = next;
    const previous = s.segments[s.currentSegmentIndex - 1];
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
      s.swing = { ...emptySwing(s.swing.quality), turnId: arc.id, anchorIndex: arcIndex, engaged: s.inputHeld };
      if (s.inputHeld) { s.hasPulledIn = true; this.emit({ type: 'attach' }); }
    }
    s.swing.anchorIndex = arcIndex;
    s.swing.cornerProgress = clamp((s.pathS - arc.startS) / segmentLength(arc), 0, 1);
    s.swing.zoneProgress = clamp((s.pathS - arc.startS + C.ARC_CONTROL_LEAD) / (segmentLength(arc) + C.ARC_CONTROL_LEAD), 0, 1);
    s.activeArcZone = s.swing.zoneProgress;
    s.swing.releaseWindow = current.id === arc.id && s.swing.cornerProgress >= C.RELEASE_WINDOW_START;
    s.swing.releaseReady = s.swing.releaseWindow && Math.abs(normalizeAngle(s.heading - arc.endHeading)) <= C.RELEASE_AIM_ANGLE;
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
    const slingshot = swing.releaseCandidate && !s.inputHeld && swing.chargedTime >= C.CHARGE_SECONDS
      && exitAngle <= C.BURST_EXIT_ANGLE;
    const base = quality === 'perfect' ? C.SCORE_PERFECT : quality === 'good' ? C.SCORE_GOOD : C.SCORE_WEAK;
    const points = base * s.multiplier + (slingshot ? C.BURST_SCORE * s.multiplier : 0);
    const result: TurnResult = { turnId: arc.id, quality, points, exitAngle,
      centralRatio: swing.centralTime / Math.max(swing.turnTime, 1e-6), slingshot };
    s.score += points;
    s.turnsCompleted++;
    if (quality === 'perfect') s.perfectTurns++;
    if (quality === 'good') s.goodTurns++;
    if (s.mode === 'practice') {
      const success = s.practice.lessonId === 0 ? !s.inputHeld && swing.turnTime > 0 && swing.chargedTime > 0
        : s.practice.lessonId === 1 ? quality !== 'weak' : slingshot;
      if (success) { s.practice.successfulTurns++; s.practice.creditedTurnId = arc.id; }
    }
    s.lastScoredTurnId = arc.id;
    s.lastTurn = result;
    this.emit({ type: 'turn', result });
    if (slingshot) {
      s.burstRemaining = C.BURST_SECONDS;
      s.slingshots++;
      this.emit({ type: 'burst' });
    }
    // Preserve the live tether until the player lets go; the turn result is already committed once.
    s.swing.quality = quality;
    s.swing.releaseCandidate = false;
    s.swing.releaseWindow = false;
    s.swing.releaseReady = false;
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
    this.resolveContext();
    const segment = s.segments[s.currentSegmentIndex];
    const inCorner = segment.type === 'arc';
    const swing = s.swing;
    const targetTension = s.inputHeld && s.activeArcIndex >= 0 ? 1 : 0;
    const rate = targetTension > swing.tension ? C.TENSION_RISE_RATE : C.TENSION_DROP_RATE;
    swing.tension += clamp(targetTension - swing.tension, -rate * dt, rate * dt);
    swing.engaged = targetTension === 1;
    const nextArc = s.segments[s.nextArcIndex];
    if ((nextArc && nextArc.startS - s.pathS <= C.ARC_CONTROL_LEAD) || swing.engaged) s.burstRemaining = 0;
    else s.burstRemaining = Math.max(0, s.burstRemaining - dt);
    s.paceSpeed = s.mode === 'practice' ? C.INITIAL_SPEED : paceAtTime(s.elapsed + dt);
    const burstWeight = Math.min(1, s.burstRemaining / 0.15);
    s.speed = s.paceSpeed * (1 + C.BURST_SPEED_RATIO * burstWeight);
    s.turnRate = 0;
    const anchor = s.segments[swing.anchorIndex];
    if (swing.engaged && anchor?.type === 'arc') {
      const dx = anchor.center.x - s.carX, dz = anchor.center.z - s.carZ;
      const radius = Math.max(2, Math.hypot(dx, dz));
      const tangentHeading = Math.atan2(dz, dx) - anchor.direction * Math.PI / 2;
      const radialError = normalizeAngle(tangentHeading - s.heading);
      const grip = C.SLING_INITIAL_GRIP + (1 - C.SLING_INITIAL_GRIP) * swing.tension;
      // Centripetal acceleration scales with actual anchor distance. Damping only acts while held,
      // aligning velocity around that anchor, never with the road centerline or exit tangent.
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
    s.pathS = current.startS + localDistance;
    const pose = segmentPose(current, localDistance);
    s.roadHeading = pose.heading;
    s.lateralOffset = -(s.carX - pose.x) * Math.sin(pose.heading) + (s.carZ - pose.z) * Math.cos(pose.heading);
    s.lateralVelocity = -s.velX * Math.sin(pose.heading) + s.velZ * Math.cos(pose.heading);
    s.elapsed += dt;
    // Fixed contact dimensions on every platform; no invisible tension-dependent grace.
    let clearance = Infinity;
    for (const fore of [-C.WHEEL_HALF_BASE, C.WHEEL_HALF_BASE]) {
      for (const side of [-C.WHEEL_HALF_TRACK, C.WHEEL_HALF_TRACK]) {
        const point = { x: s.carX + Math.cos(s.heading) * fore - Math.sin(s.heading) * side,
          z: s.carZ + Math.sin(s.heading) * fore + Math.cos(s.heading) * side };
        const wheelClearance = roadClearance(point, s.segments, s.currentSegmentIndex, C.ROAD_HALF_WIDTH);
        clearance = Math.min(clearance, wheelClearance);
        if (wheelClearance < -1e-6) {
          const bend = inCorner ? segment : anchor?.type === 'arc' ? anchor : null;
          const cause = bend ? (-s.lateralOffset * bend.direction > 0 ? 'outside' : 'inside') : 'roadEdge';
          this.crash(cause);
          return; // No distance or exit rewards on the crash step.
        }
      }
    }
    s.distance += s.speed * dt;
    s.score += s.speed * dt * C.SCORE_PER_METER;
    const recoveredTurn = advanceEdgeRecovery(s.edgeRecovery, inCorner ? segment.id : null, clearance, dt);
    if (recoveredTurn !== null) {
      s.score += 20; s.closeCalls++;
      this.emit({ type: 'closeCall', turnId: recoveredTurn, points: 20 });
    }
    if (inCorner && swing.turnId === segment.id) {
      swing.turnTime += dt;
      if (Math.abs(s.lateralOffset) <= C.ROAD_HALF_WIDTH * 0.5) swing.centralTime += dt;
      if (swing.tension >= C.CHARGE_TENSION) swing.chargedTime += dt;
    }
    if (exited) this.finishTurn(exited);
    this.resolveContext();
    // Presentation events survive catch-up frames. Collision checks above always win.
    // The latches live with the stable turn, so feathering/regrabbing cannot spam cues.
    const liveSwing = s.swing;
    if (liveSwing.engaged && liveSwing.turnId > s.lastScoredTurnId) {
      if (liveSwing.chargedTime >= C.CHARGE_SECONDS && !liveSwing.chargedCueSent) {
        liveSwing.chargedCueSent = true;
        this.emit({ type: 'charged', turnId: liveSwing.turnId });
      }
      if (liveSwing.releaseReady && !liveSwing.readyCueSent) {
        liveSwing.readyCueSent = true;
        this.emit({ type: 'releaseReady', turnId: liveSwing.turnId });
      }
    }
    s.swing.slip = clamp(Math.abs(s.turnRate) * s.speed / 65 + Math.abs(s.lateralVelocity) / 8, 0, 1);
    s.swing.lineState = s.swing.engaged ? 'loading' : s.swing.slip > 0.2 ? 'drifting' : 'neutral';
    s.edgeWarning = clamp((Math.abs(s.lateralOffset) + C.WHEEL_HALF_TRACK - 2.8) / 1.2, 0, 1);
    if (s.mode === 'practice') {
      const finish = s.segments[s.segments.length - 1].startS + 14;
      if (s.pathS >= finish) {
        s.practice.completed = s.turnsCompleted === 2 && s.practice.successfulTurns >= (s.practice.lessonId === 2 ? 1 : 2);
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
