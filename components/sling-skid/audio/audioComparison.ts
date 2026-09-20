/** Audio-only storyboard. It never reads or writes gameplay state or RNG. */
import type { GameEventPayload, GameSettings, SwingState } from '../store/types';
import type { AudioState } from './audioTypes';
import { createArc, createStraight } from '../track/trackGenerator';

export const COMPARISON_DURATION = 48;
const STEP = 1 / 120;
const straight = createStraight({ x: 0, z: 0 }, 0, 32);
const arc = createArc(straight.end, 0, 36, .8, 1, 1, 32);
const road = [straight, arc, createStraight(arc.end, arc.endHeading, 100, 2, 60.8)];
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, progress: number) => a + (b - a) * clamp(progress);
const smooth = (progress: number) => { const p = clamp(progress); return p * p * (3 - 2 * p); };
const sections = [
  [0, 'Cruising · 110 BPM'], [6, 'Gentle scrub'], [10, 'Release and regained grip'],
  [14, 'Hard skid · building toward 117 BPM'], [19, 'Acceleration'],
  [25, 'Loaded turn and alignment'], [29, 'Confirmed slingshot'],
  [30, 'Fast straight · building toward 124 BPM'], [35, 'Fast skid into collision'],
  [38, 'Impact and settling'], [38.8, 'Results · groove eases'], [42, 'Retry · same musical phrase'],
] as const;
const result = (turnId: number, quality: 'good' | 'perfect', slingshot = false): GameEventPayload => ({
  type: 'turn', result: { turnId, quality, slingshot, points: slingshot ? 500 : 100, exitAngle: .02, centralRatio: .9 },
});
export const COMPARISON_EVENTS: readonly { time: number; payload: GameEventPayload }[] = [
  { time: 6, payload: { type: 'attach' } }, { time: 8, payload: { type: 'charged', turnId: 1 } },
  { time: 9.4, payload: { type: 'releaseReady', turnId: 1 } },
  { time: 10, payload: { type: 'release', tension: .48, canceled: false } }, { time: 10.15, payload: result(1, 'good') },
  { time: 14, payload: { type: 'attach' } }, { time: 16.3, payload: { type: 'charged', turnId: 2 } },
  { time: 18.2, payload: { type: 'releaseReady', turnId: 2 } },
  { time: 19, payload: { type: 'release', tension: .85, canceled: false } }, { time: 19.2, payload: result(2, 'perfect') },
  { time: 25, payload: { type: 'attach' } }, { time: 27, payload: { type: 'charged', turnId: 3 } },
  { time: 28.4, payload: { type: 'releaseReady', turnId: 3 } },
  { time: 29, payload: { type: 'release', tension: 1, canceled: false } },
  { time: 29.1, payload: result(3, 'perfect', true) }, { time: 29.1, payload: { type: 'burst' } },
  { time: 35, payload: { type: 'attach' } }, { time: 37, payload: { type: 'charged', turnId: 4 } },
  { time: 38, payload: { type: 'crash', cause: 'outside' } }, { time: 42, payload: { type: 'start' } },
];
export function comparisonSection(time: number) {
  return [...sections].reverse().find(([start]) => time >= start)?.[1] ?? sections[0][1];
}
function emptySwing(): SwingState {
  return { engaged: false, anchorIndex: -1, turnId: -1, tension: 0, zoneProgress: 0, cornerProgress: 0,
    turnTime: 0, centralTime: 0, chargedTime: 0, releaseCandidate: false, releaseWindow: false,
    releaseReady: false, chargedCueSent: false, readyCueSent: false, slip: 0, radialError: 0, lineState: 'neutral', quality: 'none' };
}
export function comparisonState(time: number, settings: GameSettings, runId = -100): AudioState {
  const t = Math.min(COMPARISON_DURATION, Math.max(0, time));
  const paceSpeed = t < 6 ? 14 : t < 14 ? lerp(14, 23, (t - 6) / 8) : t < 19 ? 23
    : t < 25 ? lerp(23, 32, (t - 19) / 6) : t < 42 ? 32 : 14;
  const s: AudioState = { phase: t >= 38 && t < 38.8 ? 'crashing' : t >= 38.8 && t < 42 ? 'gameOver' : 'playing',
    runId: t >= 42 ? runId - 1 : runId, elapsed: t >= 42 ? t - 42 : t, speed: paceSpeed, paceSpeed,
    turnRate: 0, lateralVelocity: 0, swing: emptySwing(), segments: road, currentSegmentIndex: 0, edgeWarning: 0,
    burstRemaining: t >= 29.1 && t < 29.7 ? 29.7 - t : 0, resumeCountdown: 0, settings: { ...settings } };
  const turns = [
    { start: 6, end: 10, id: 1, rate: .56, lateral: 1.3, tension: .48, ready: 9.4, charged: 8 },
    { start: 14, end: 19, id: 2, rate: -1.24, lateral: -4.1, tension: .85, ready: 18.2, charged: 16.3 },
    { start: 25, end: 29, id: 3, rate: 1.1, lateral: 3.5, tension: 1, ready: 28.4, charged: 27 },
    { start: 35, end: 38, id: 4, rate: -1.35, lateral: -5.2, tension: .9, ready: 99, charged: 37 },
  ];
  const turn = turns.find(turn => t >= turn.start && t < turn.end + .25);
  if (turn) {
    const held = t < turn.end;
    s.currentSegmentIndex = held ? 1 : 2;
    const shape = held ? smooth((t - turn.start) / .3) : 1 - smooth((t - turn.end) / .25);
    s.turnRate = turn.rate * shape; s.lateralVelocity = turn.lateral * shape;
    s.swing = { ...s.swing, engaged: held, anchorIndex: turn.id, turnId: turn.id,
      tension: held ? turn.tension * smooth((t - turn.start) / 1.3) : 0,
      chargedTime: Math.max(0, t - turn.charged + .35), chargedCueSent: t >= turn.charged,
      releaseReady: held && t >= turn.ready, readyCueSent: t >= turn.ready,
      turnTime: t - turn.start, cornerProgress: clamp((t - turn.start) / (turn.end - turn.start)),
      slip: clamp(Math.abs(s.turnRate) * s.speed / 65 + Math.abs(s.lateralVelocity) / 8), lineState: 'drifting' };
  }
  if (s.burstRemaining > 0) s.speed += 4 * s.burstRemaining / .6;
  if (t >= 38 && t < 42) { s.speed *= 1 - clamp((t - 38) / .8); s.swing.engaged = false; }
  return s;
}
export interface ComparisonFrame { state: AudioState; delta: number; events: GameEventPayload[]; }
/** Fixed ticks keep the same envelope inputs and event order at any rendered FPS. */
export class AudioComparison {
  private ticks = 0;
  private remainder = 0;
  private eventIndex = 0;
  get elapsed() { return this.ticks / 120; }
  get finished() { return this.ticks >= COMPARISON_DURATION / STEP; }
  get section() { return comparisonSection(this.elapsed); }
  sample(settings: GameSettings) { return comparisonState(this.elapsed, settings); }
  advance(delta: number, settings: GameSettings, emit: (frame: ComparisonFrame) => void) {
    if (!Number.isFinite(delta) || delta <= 0 || this.finished) return;
    // Do not replay a wall-clock backlog after the app was hidden or stalled.
    this.remainder += Math.min(delta, .25);
    while (this.remainder + 1e-9 >= STEP && !this.finished) {
      this.remainder = Math.max(0, this.remainder - STEP); this.ticks++;
      const events: GameEventPayload[] = [];
      while (this.eventIndex < COMPARISON_EVENTS.length && COMPARISON_EVENTS[this.eventIndex].time <= this.elapsed + 1e-9) {
        events.push(COMPARISON_EVENTS[this.eventIndex++].payload);
      }
      emit({ state: this.sample(settings), delta: STEP, events });
    }
  }
}
