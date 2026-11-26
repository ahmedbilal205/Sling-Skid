import type { GameEvent, GameRuntimeState } from '../store/types';
export const MUSIC_BASE_BPM = 110;
export const BUS_IDS = ['music', 'engine', 'tires', 'sling', 'crash', 'ui'] as const;
export type AudioBus = typeof BUS_IDS[number];
export const LOOP_IDS = ['engineLow', 'engineMid', 'engineHigh', 'tireScrub', 'tireSqueal', 'tension', 'road', 'ambience'] as const;
export type LoopId = typeof LOOP_IDS[number];
export const LOOP_BUS: Record<LoopId, AudioBus> = {
  engineLow: 'engine', engineMid: 'engine', engineHigh: 'engine', road: 'engine', ambience: 'engine',
  tireScrub: 'tires', tireSqueal: 'tires', tension: 'sling',
};
export const CUE_IDS = ['tireBite', 'tireGrip', 'queueCatch', 'attach', 'recoveryAttach', 'loadedAttach', 'release', 'alignedRelease', 'charged', 'releaseReady', 'perfect', 'burst', 'linkedLaunch', 'overdrive', 'tripleLink', 'crash', 'start', 'click', 'countdown', 'go', 'closeCall', 'personalBest', 'chapter', 'results', 'clasp', 'propImpact'] as const;
export type CueId = typeof CUE_IDS[number];
export interface Clip { id: string; duration: number; }
export interface CueDefinition { clips: readonly Clip[]; gain: number; priority: number; bus: AudioBus; }
export interface Voice { stop(): void; }
export interface MusicState { gain: number; bpm: number; running: boolean; }
export interface AudioBackend {
  prepare(): Promise<void>;
  unlock(): Promise<void>;
  master(gain: number): void;
  bus(id: AudioBus, gain: number, rampSeconds?: number): void;
  music(state: MusicState): void;
  loop(id: LoopId, gain: number, rate: number, running: boolean): void;
  play(id: string, gain: number, rate: number, bus: AudioBus): Voice | undefined;
  dispose(): void;
  diagnostics(): { loaded: number; failed: number; voices: number; loops: number };
}
export type AudioState = Pick<GameRuntimeState, 'phase' | 'runId' | 'elapsed' | 'speed' | 'paceSpeed' | 'turnRate' | 'lateralVelocity' | 'swing' | 'segments' | 'currentSegmentIndex' | 'edgeWarning' | 'burstRemaining' | 'resumeCountdown' | 'settings'> & { combo?: number };
export type AudioEvent = GameEvent;
export const CUES: Record<CueId, CueDefinition> = {
  tireBite: { clips: [{ id: 'tireBite', duration: .18 }], gain: .46, priority: 2, bus: 'tires' },
  tireGrip: { clips: [{ id: 'tireGrip', duration: .2 }], gain: .38, priority: 2, bus: 'tires' },
  queueCatch: { clips: [{ id: 'click', duration: .075 }], gain: .18, priority: 1, bus: 'sling' },
  attach: { clips: [0, 1, 2].map(i => ({ id: `attach${i}`, duration: .2 })), gain: .48, priority: 4, bus: 'sling' },
  recoveryAttach: { clips: [{ id: 'attach2', duration: .2 }], gain: .61, priority: 4, bus: 'sling' },
  loadedAttach: { clips: [{ id: 'attach1', duration: .2 }], gain: .69, priority: 4, bus: 'sling' },
  release: { clips: [0, 1].map(i => ({ id: `release${i}`, duration: .32 })), gain: .42, priority: 3, bus: 'sling' },
  alignedRelease: { clips: [{ id: 'release2', duration: .32 }], gain: .57, priority: 3, bus: 'sling' },
  charged: { clips: [{ id: 'charged', duration: .13 }], gain: .31, priority: 3, bus: 'sling' },
  releaseReady: { clips: [{ id: 'releaseReady', duration: .18 }], gain: .48, priority: 5, bus: 'sling' },
  perfect: { clips: [{ id: 'perfect', duration: .38 }], gain: .28, priority: 2, bus: 'sling' },
  burst: { clips: [{ id: 'burst', duration: .6 }, { id: 'burstPerfect', duration: .6 }], gain: .60, priority: 4, bus: 'sling' },
  linkedLaunch: { clips: [{ id: 'linkedLaunch', duration: .6 }], gain: .60, priority: 4, bus: 'sling' },
  overdrive: { clips: [{ id: 'burstPerfect', duration: .6 }], gain: .72, priority: 5, bus: 'sling' },
  tripleLink: { clips: [{ id: 'tripleLink', duration: .82 }], gain: .72, priority: 5, bus: 'sling' },
  crash: { clips: [0, 1, 2].map(i => ({ id: `crash${i}`, duration: .8 })), gain: .90, priority: 6, bus: 'crash' },
  start: { clips: [{ id: 'start', duration: .3 }], gain: .32, priority: 2, bus: 'ui' },
  click: { clips: [{ id: 'click', duration: .075 }], gain: .27, priority: 1, bus: 'ui' },
  countdown: { clips: [{ id: 'countdown', duration: .1 }], gain: .38, priority: 3, bus: 'ui' },
  go: { clips: [{ id: 'go', duration: .18 }], gain: .42, priority: 3, bus: 'ui' },
  // Reuse the licensed recorded bank; these are playback policies, not synthesized audio.
  closeCall: { clips: [{ id: 'tireGrip', duration: .2 }], gain: .24, priority: 2, bus: 'sling' },
  personalBest: { clips: [{ id: 'perfect', duration: .38 }], gain: .35, priority: 2, bus: 'ui' },
  chapter: { clips: [{ id: 'burstPerfect', duration: .6 }], gain: .4, priority: 3, bus: 'ui' },
  clasp: { clips: [{id:'attach1',duration:.2}], gain:.25, priority:2, bus:'sling' },
  propImpact: { clips: [{id:'crash1',duration:.8},{id:'crash2',duration:.8}], gain:.62, priority:5, bus:'crash' },
  results: { clips: [{ id: 'release1', duration: .32 }], gain: .2, priority: 1, bus: 'ui' },
};
