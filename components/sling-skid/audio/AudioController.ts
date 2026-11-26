import { INITIAL_SPEED, AUDIO_REFERENCE_SPEED, CHARGE_SECONDS, OVERDRIVE_SPEED_RATIO } from '../store/constants';
import { BUS_IDS, CUES, LOOP_IDS, MUSIC_BASE_BPM, type AudioBackend, type AudioBus, type AudioEvent, type AudioState, type CueId, type LoopId, type Voice } from './audioTypes';
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const dbGain = (db: number) => 10 ** (-db / 20);
const semitones = (steps: number) => 2 ** (steps / 12);
const approach = (value: number, target: number, dt: number, seconds: number) => target + (value - target) * Math.exp(-dt / seconds);
const pace = (speed: number) => clamp((speed - INITIAL_SPEED) / (AUDIO_REFERENCE_SPEED - INITIAL_SPEED));
const isLaunchCue = (id: CueId) => id === 'burst' || id === 'linkedLaunch' || id === 'overdrive' || id === 'tripleLink';
export type TireState = 'rolling' | 'bite' | 'scrub' | 'recovery';
/** Anchor control extends beyond bends; only the current road arc is a skid turn. */
export function isSkidTurn(s: AudioState) {
  return s.phase === 'playing' && s.swing.engaged && s.segments[s.currentSegmentIndex]?.type === 'arc';
}
/** Expressive cornering controls, not a physical tire-slip estimate. */
export function tireInput(s: AudioState) {
  const load = clamp(Math.abs(s.turnRate) * s.speed / 65);
  const slide = clamp(Math.abs(s.lateralVelocity) / 8);
  return { load, slide, intensity: clamp(load + slide * .8), stress: clamp(load * .65 + slide) };
}
export function mixTargets(s: AudioState, tireIntensity = 0, tireStress = 0): Record<LoopId, number> {
  const driving = s.phase === 'playing';
  const skidding = isSkidTurn(s);
  const speed = pace(s.speed);
  // The engine stays underneath rubber friction; adjacent pairs retain its body.
  const low = Math.cos(Math.min(1, speed * 2) * Math.PI / 2);
  const high = Math.sin(Math.max(0, speed * 2 - 1) * Math.PI / 2);
  const mid = speed <= .5 ? Math.sin(speed * Math.PI) : Math.cos((speed - .5) * Math.PI);
  return {
    engineLow: driving ? .11 * low : s.phase === 'menu' ? .022 : 0,
    engineMid: driving ? .105 * mid : 0,
    engineHigh: driving ? .095 * high : 0,
    // Opening bends typically produce only 0.08–0.18 intensity. Give that range
    // audible rubber body, then reserve the remaining travel for harder slides.
    tireScrub: skidding ? .68 * clamp((tireIntensity - .025) / .6) ** .65 : 0,
    tireSqueal: skidding ? .34 * clamp((tireStress - .6) / .4) ** .9 : 0,
    tension: driving && s.swing.engaged ? .095 * s.swing.tension ** 1.6 : 0,
    road: driving ? .025 + speed * .03 : 0,
    ambience: s.phase === 'menu' || s.phase === 'gameOver' || s.phase === 'practiceComplete' ? .025 : 0,
  };
}
interface DuckRequest { source: CueId; db: Partial<Record<AudioBus, number>>; holdUntil: number; recovery: number; }
/** Sound policy lives outside React and never mutates gameplay or its RNG. */
export class AudioController {
  private state: AudioState | null = null;
  private runId = -1;
  private cursor = 0;
  private clock = 0;
  private unlocked = false;
  private unlocking = false;
  private disposed = false;
  private foreground = true;
  private phase: AudioState['phase'] = 'menu';
  private audible = false;
  private effectsAudible = false;
  private countdown = 0;
  private burstQuality = 'good';
  private engineSurge = 0;
  private musicBpm = MUSIC_BASE_BPM;
  private musicLevel = 0;
  private ducks: DuckRequest[] = [];
  private tireState: TireState = 'rolling';
  private tireIntensity = 0;
  private tireStress = 0;
  private tireAge = 0;
  private hardTime = 0;
  private hardPeak = 0;
  private biteAfter = 0;
  private gripAfter = 0;
  private skidDuck = 0;
  private crashAt = -Infinity;
  private crashDip = 0;
  private crashCarry: Partial<Record<LoopId, number>> = {};
  private maxEventDelayMs = 0;
  private eventsPlayed = 0;
  private voices: { voice: Voice; end: number; priority: number; cue: CueId; followBurst: boolean; heldTurn?: number }[] = [];
  private variants: Partial<Record<CueId, number>> = {};
  private cueTurns = { queueCatch: -1, charged: -1, releaseReady: -1, regripReady: -1 };
  private levels = Object.fromEntries(LOOP_IDS.map(id => [id, 0])) as Record<LoopId, number>;
  private busGains = Object.fromEntries(BUS_IDS.map(id => [id, 1])) as Record<AudioBus, number>;
  constructor(private readonly backend: AudioBackend) { backend.master(.82); }
  prepare() { return this.backend.prepare(); }
  unlock() {
    if (this.disposed || this.unlocking) return;
    this.unlocking = true;
    void this.backend.unlock().then(() => { if (!this.disposed) this.unlocked = true; })
      .catch(() => { this.unlocked = false; })
      .finally(() => { this.unlocking = false; });
  }
  setForeground(active: boolean) {
    this.foreground = active;
    if (!active) { this.stopEffects(); this.silenceLoops(); }
  }
  private stopEffects() { for (const v of this.voices) v.voice.stop(); this.voices = []; this.ducks = []; }
  private silenceLoops() {
    this.engineSurge = 0;
    for (const id of LOOP_IDS) { this.levels[id] = 0; this.backend.loop(id, 0, 1, false); }
    this.backend.music({ gain: 0, bpm: this.musicBpm, running: false });
  }
  reset() {
    this.maxEventDelayMs = 0; this.eventsPlayed = 0; this.burstQuality = 'good';
    this.engineSurge = 0;
    this.stopEffects(); this.cueTurns = { queueCatch: -1, charged: -1, releaseReady: -1, regripReady: -1 }; this.countdown = 0;
    this.tireState = 'rolling'; this.tireIntensity = this.tireStress = this.tireAge = this.hardTime = this.hardPeak = this.skidDuck = 0;
    this.biteAfter = this.gripAfter = this.clock; this.crashAt = -Infinity; this.crashCarry = {};
    // Music position, tempo and current bus gains survive retry; ease back instead of restarting.
    for (const id of LOOP_IDS) { this.levels[id] = 0; this.backend.loop(id, 0, 1, false); }
  }
  private updateTires(s: AudioState, dt: number) {
    if (!isSkidTurn(s)) {
      // Road-relative lateral speed can persist indefinitely on a straight.
      // End the sound at the turn boundary, without a grip/recovery tail.
      this.tireState = 'rolling';
      this.tireIntensity = this.tireStress = this.tireAge = this.hardTime = this.hardPeak = 0;
      this.voices = this.voices.filter(v => {
        if (CUES[v.cue].bus !== 'tires') return true;
        v.voice.stop(); return false;
      });
      this.skidDuck = approach(this.skidDuck, 0, dt, .3);
      return;
    }
    const input = tireInput(s);
    this.tireIntensity = approach(this.tireIntensity, input.intensity, dt, input.intensity > this.tireIntensity ? .06 : .16);
    this.tireAge += dt;
    this.hardTime = input.stress > .66 ? this.hardTime + dt : Math.max(0, this.hardTime - dt * 2);
    const stressTarget = this.hardTime >= .12 ? input.stress : 0;
    this.tireStress = approach(this.tireStress, stressTarget, dt, stressTarget > this.tireStress ? .08 : .18);
    if (this.tireState === 'rolling' && input.intensity > .065 && this.tireIntensity > .065) {
      this.tireState = 'bite'; this.tireAge = 0; this.hardPeak = 0;
      if (this.clock >= this.biteAfter) { this.cue('tireBite', .35 + .65 * input.intensity); this.biteAfter = this.clock + .65; }
    } else if (this.tireState === 'bite' && this.tireAge >= .09) {
      this.tireState = 'scrub'; this.tireAge = 0;
    } else if ((this.tireState === 'bite' || this.tireState === 'scrub') && input.intensity < .045) {
      this.tireState = 'recovery'; this.tireAge = 0;
      if (this.hardPeak > .72 && this.clock >= this.gripAfter) { this.cue('tireGrip', this.hardPeak); this.gripAfter = this.clock + .65; }
    } else if (this.tireState === 'recovery') {
      if (input.intensity > .075) { this.tireState = 'scrub'; this.tireAge = 0; }
      else if (this.tireAge >= .25) { this.tireState = 'rolling'; this.tireAge = 0; this.hardPeak = 0; }
    }
    if (this.hardTime >= .12 && this.tireState !== 'recovery') this.hardPeak = Math.max(this.hardPeak, input.stress);
    const skidTarget = this.tireState === 'rolling' ? 0 : clamp((this.tireIntensity - .12) / .65);
    this.skidDuck = approach(this.skidDuck, skidTarget, dt, skidTarget > this.skidDuck ? .05 : .3);
  }
  private groupTargets(): Record<AudioBus, number> {
    const activeSkid = this.effectsAudible ? this.skidDuck : 0;
    const reduction: Record<AudioBus, number> = { music: activeSkid * 9, engine: activeSkid * 4, tires: 0, sling: 0, crash: 0, ui: 0 };
    this.ducks = this.ducks.filter(d => this.clock < d.holdUntil + d.recovery);
    for (const request of this.ducks) {
      const weight = 1 - clamp((this.clock - request.holdUntil) / request.recovery);
      for (const id of BUS_IDS) reduction[id] = Math.max(reduction[id], (request.db[id] ?? 0) * weight);
    }
    return Object.fromEntries(BUS_IDS.map(id => [id, dbGain(reduction[id])])) as Record<AudioBus, number>;
  }
  private updateBuses(dt: number, immediateAttack = false) {
    const targets = this.groupTargets();
    for (const id of BUS_IDS) {
      const lowering = targets[id] < this.busGains[id];
      this.busGains[id] = lowering && immediateAttack ? targets[id]
        : approach(this.busGains[id], targets[id], dt, lowering ? .05 : .25);
      this.backend.bus(id, this.busGains[id], immediateAttack && lowering ? .008 : .015);
    }
  }
  update(s: AudioState, dt = 0) {
    if (this.disposed) return;
    dt = Math.max(0, Math.min(dt, .25)); this.clock += dt;
    this.state = s;
    if (s.runId !== this.runId) { this.reset(); this.runId = s.runId; }
    const audible = this.foreground && this.unlocked && s.settings.sound;
    const effectsAudible = audible && s.settings.effectsEnabled !== false && s.settings.sfxVolume > 0;
    const enteredPause = s.phase === 'paused' && this.phase !== 'paused';
    const enteredCrash = s.phase === 'crashing' && this.phase !== 'crashing';
    if (enteredPause || enteredCrash || (!audible && this.audible) || (!effectsAudible && this.effectsAudible)) this.stopEffects();
    if (enteredCrash) {
      this.crashAt = this.clock;
      this.crashCarry = { ...this.levels };
      this.crashDip = 4 * clamp(this.tireIntensity + pace(s.speed) * .25) * clamp(s.settings.musicVolume / .35);
      this.levels.tension = 0; this.backend.loop('tension', 0, 1, false);
    }
    this.voices = this.voices.filter(v => {
      const outlivedGrip = v.heldTurn !== undefined && (!s.swing.engaged || s.swing.turnId !== v.heldTurn);
      const outlivedAlignment = v.heldTurn !== undefined && v.cue === 'releaseReady' && !s.swing.releaseReady;
      if (v.end <= this.clock || outlivedGrip || outlivedAlignment || (v.followBurst && s.burstRemaining <= 0)) {
        v.voice.stop(); return false;
      }
      return true;
    });
    this.ducks = this.ducks.filter(d => !isLaunchCue(d.source) || s.burstRemaining > 0 || s.phase !== 'playing');
    const countdown = s.phase === 'paused' ? Math.ceil(s.resumeCountdown) : 0;
    if (countdown > 0 && countdown !== this.countdown) this.cue('countdown', 1, true);
    if (this.countdown > 0 && s.phase === 'playing') this.cue('go');
    this.countdown = countdown;
    this.phase = s.phase; this.audible = audible; this.effectsAudible = effectsAudible;
    if (s.phase !== 'paused' && s.phase !== 'crashing' && this.foreground) {
      const targetBpm = s.phase === 'playing' ? MUSIC_BASE_BPM + 14 * pace(s.paceSpeed) : MUSIC_BASE_BPM;
      const difference = approach(this.musicBpm, targetBpm, dt, 2) - this.musicBpm;
      this.musicBpm += Math.max(-2 * dt, Math.min(2 * dt, difference));
    }
    if (!audible || s.phase === 'paused') { this.silenceLoops(); return; }
    if (s.phase === 'playing') this.updateTires(s, dt);
    else this.skidDuck = approach(this.skidDuck, 0, dt, .35);
    this.updateBuses(dt);
    const tireEnvelope = this.tireState === 'rolling' ? 0 : this.tireState === 'recovery' ? 1 - clamp(this.tireAge / .22) : 1;
    const target = mixTargets(s, this.tireIntensity * tireEnvelope, this.tireStress * tireEnvelope);
    const launchUnderPower = s.burstRemaining > 0 || (s.swing.releaseKick?.remaining ?? 0) > 0;
    const surge = s.phase === 'playing' && effectsAudible && launchUnderPower
      ? clamp((s.speed / Math.max(1, s.paceSpeed) - 1) / OVERDRIVE_SPEED_RATIO) : 0;
    this.engineSurge = approach(this.engineSurge, surge, dt, surge > this.engineSurge ? .055 : .12);
    for (const id of LOOP_IDS) {
      let value = target[id] * s.settings.sfxVolume;
      if (id === 'road') value *= dbGain(this.skidDuck * 2); // Together with engine bus: at most -6 dB.
      if (s.phase === 'crashing' && id !== 'tension' && id !== 'ambience') {
        const duration = id.startsWith('tire') ? .24 : .18;
        value = (this.crashCarry[id] ?? 0) * (1 - clamp((this.clock - this.crashAt) / duration)) ** 2;
        this.levels[id] = value;
      } else {
        // Tire intensity and grip envelope are already smoothed; a second fade would smear recovery.
        this.levels[id] = id.startsWith('tire') ? value : approach(this.levels[id], value, dt, .1);
      }
      if (!effectsAudible) this.levels[id] = 0;
      const rate = id.startsWith('engine') ? .94 + pace(s.speed) * .12 + this.engineSurge * .105
        : id === 'tension' ? .94 + s.swing.tension * .1 : 1;
      this.backend.loop(id, this.levels[id], rate, effectsAudible && (this.levels[id] > .001 || value > 0));
    }
    const chainLift = s.phase === 'playing' ? .04 * clamp(((s.combo ?? 0) - 3) / 5) : 0;
    const targetMusic = s.phase === 'playing' || s.phase === 'crashing' ? .55 + chainLift : .31;
    this.musicLevel = approach(this.musicLevel, targetMusic, dt, s.phase === 'gameOver' ? .8 : .25);
    this.backend.music({ gain: s.settings.musicEnabled === false ? 0 : this.musicLevel * s.settings.musicVolume,
      bpm: this.musicBpm, running: s.settings.musicEnabled !== false && s.settings.musicVolume > 0 });
  }
  event(event: AudioEvent, state: AudioState) {
    if (event.id <= this.cursor) return false;
    this.cursor = event.id;
    this.update(state);
    if (event.runId !== state.runId || state.elapsed - event.time > .16 || !this.foreground || state.phase === 'paused') return false;
    if ((state.phase === 'crashing' || state.phase === 'gameOver') && event.type !== 'crash') return false;
    this.maxEventDelayMs = Math.max(this.maxEventDelayMs, Math.max(0, state.elapsed - event.time) * 1000);
    if (event.type === 'queueCatch') {
      if (this.cueTurns.queueCatch === event.turnId || !this.cue('queueCatch')) return false;
      this.cueTurns.queueCatch = event.turnId;
      return true;
    }
    if (event.type === 'charged' || event.type === 'releaseReady') {
      // A catch-up frame can contain a timing cue and the release that ended it.
      if (!state.swing.engaged || state.swing.turnId !== event.turnId) return false;
      const ready = state.swing.releaseReady && state.swing.chargedTime >= CHARGE_SECONDS;
      if (event.type === 'releaseReady' && (!ready || !!event.regrip !== state.swing.regripReadyCue)) return false;
      const cue = event.type === 'releaseReady' && event.regrip ? 'regripReady' : event.type;
      if (this.cueTurns[cue] === event.turnId) return false;
      this.cueTurns[cue] = event.turnId;
      if (event.type === 'charged' && ready) return false;
      return this.cue(event.type, 1, false, undefined, event.turnId);
    }
    if (event.type === 'goldLine') return this.cue('go', .78, false, event.overdrive ? semitones(2) : 1);
    if (event.type === 'goldNearMiss') return this.cue('tireGrip', .52);
    if (event.type === 'carry') return event.recovered ? this.cue('tireGrip', .65) : false;
    if (event.type === 'turn') {
      this.burstQuality = event.result.quality;
      return !event.result.slingshot && event.result.quality === 'perfect'
        ? this.cue('perfect', 1, false, event.result.missedOverdrive ? semitones(-2) : undefined) : false;
    }
    if ((event.type === 'burst' || event.type === 'overdrive') && state.burstRemaining <= 0) return false;
    // Tether plays the recorded clasp once when it returns to the car socket.
    if (event.type === 'overdrive') {
      if (event.tripleLink) return this.cue('tripleLink', 1, false, semitones(4));
      const played = this.cue('overdrive', 1, false, semitones(4));
      if (played && event.comeback) this.cue('perfect', .94, false, semitones(3));
      else if (played && !event.extended) this.cue('go', .68);
      return played;
    }
    if (event.type === 'burst') {
      const strength = event.linked || event.recovered || event.comeback ? 1 : .88 + .12 * (event.precision ?? 0);
      const rate = event.launchStep === 2 ? semitones(2) : 1;
      return this.cue(event.linked ? 'linkedLaunch' : 'burst', strength, false, rate);
    }
    if (event.type === 'attach' && event.recovery) return this.cue('recoveryAttach', 1, false, .95);
    if (event.type === 'attach' && event.carryLoad && state.swing.engaged && state.swing.turnId === event.turnId)
      return this.cue('loadedAttach', .84 + .16 * event.carryLoad, false, .99 - .04 * event.carryLoad);
    if (event.type === 'release') {
      // Also handle a release and a regrip of the same cable in one render frame.
      this.voices = this.voices.filter(v => {
        if (v.heldTurn !== event.turnId) return true;
        v.voice.stop(); return false;
      });
      if (event.canceled) return false;
      const regripped = state.swing.engaged && state.swing.turnId === event.turnId;
      const aligned = event.charged && event.aligned && !regripped;
      return this.cue(aligned ? 'alignedRelease' : 'release', .4 + .6 * event.tension);
    }
    if (event.type === 'crash') { this.stopEffects(); return this.cue('crash', .34 + .34 * clamp(Math.abs(state.lateralVelocity)/8) + .25 * pace(state.speed)); }
    if (event.type === 'practiceComplete') return this.cue(event.success ? 'chapter' : 'results');
    return this.cue(event.type);
  }
  cue(id: CueId, strength = 1, allowPaused = false, rateOverride?: number, heldTurn?: number) {
    const s = this.state;
    if (this.disposed || !this.foreground || !this.unlocked || !s?.settings.sound || s.settings.effectsEnabled === false || s.settings.sfxVolume <= 0
      || (s.phase === 'paused' && !allowPaused)) return false;
    if (id === 'releaseReady') this.voices = this.voices.filter(v => { if (v.cue === 'charged') { v.voice.stop(); return false; } return true; });
    const def = CUES[id];
    const repetitions = this.voices.filter(v => v.cue === id);
    if (repetitions.length >= 2) { const oldest = repetitions[0]; oldest.voice.stop(); this.voices = this.voices.filter(v => v !== oldest); }
    if (this.voices.length >= 6) {
      let victim = 0;
      for (let i = 1; i < this.voices.length; i++) if (this.voices[i].priority < this.voices[victim].priority) victim = i;
      if (this.voices[victim].priority > def.priority) return false;
      this.voices[victim].voice.stop(); this.voices.splice(victim, 1);
    }
    const variation = this.variants[id] ?? 0; this.variants[id] = variation + 1;
    const clip = def.clips[id === 'burst' ? (this.burstQuality === 'perfect' ? 1 : 0) : variation % def.clips.length];
    const mechanical = def.clips.length > 1 && id !== 'burst' ? [1, .95, 1.05][variation % 3] : 1;
    const turnRate = id === 'perfect' ? semitones(Math.min(4, Math.max(0, (s.combo ?? 1) - 1))) : 1;
    const rate = mechanical * (rateOverride ?? turnRate);
    // Submit group attenuation before starting the attack, including native players.
    const previousBusGains = { ...this.busGains };
    const previousDucks = this.ducks;
    let duck: DuckRequest | undefined;
    if (id === 'charged') duck = { source: id, db: { tires: 3 + this.tireIntensity * 5 }, holdUntil: this.clock + .065, recovery: .13 };
    if (id === 'releaseReady') duck = { source: id, db: { music: 7, tires: 4 + this.tireIntensity * 6, engine: 3 }, holdUntil: this.clock + .12, recovery: .18 };
    if (id === 'alignedRelease') duck = { source: id, db: { tires: 4 }, holdUntil: this.clock + .07, recovery: .12 };
    if (id === 'closeCall') duck = { source: id, db: { tires: 4 }, holdUntil: this.clock + .06, recovery: .14 };
    if (id === 'overdrive' || id === 'tripleLink') duck = { source: id, db: { music: 5, tires: 8 }, holdUntil: this.clock + .38, recovery: .36 };
    if (id === 'burst' || id === 'linkedLaunch') duck = { source: id, db: { music: 5, tires: 6 }, holdUntil: this.clock + .3, recovery: .3 };
    if (id === 'crash') duck = { source: id, db: { music: s.phase === 'crashing' ? this.crashDip : 2 }, holdUntil: this.clock + .1, recovery: .35 };
    if (duck) { this.ducks = this.ducks.filter(d => d.source !== id); this.ducks.push(duck); this.updateBuses(0, true); }
    const gain = def.gain * clamp(strength) * s.settings.sfxVolume;
    const voice = this.backend.play(clip.id, gain, rate, def.bus);
    if (!voice) {
      if (duck) {
        this.ducks = previousDucks; this.busGains = previousBusGains;
        for (const bus of BUS_IDS) this.backend.bus(bus, this.busGains[bus], .008);
      }
      return false;
    }
    this.eventsPlayed++;
    this.voices.push({ voice, followBurst: isLaunchCue(id) && !allowPaused && s.phase === 'playing', priority: def.priority,
      cue: id, end: this.clock + clip.duration / rate + .04, heldTurn });
    return true;
  }
  diagnostics() {
    return { ...this.backend.diagnostics(), activeEffects: this.voices.length, eventsPlayed: this.eventsPlayed,
      maxEventDelayMs: Math.round(this.maxEventDelayMs), unlocked: this.unlocked, musicBpm: this.musicBpm,
      tireState: this.tireState, tireIntensity: this.tireIntensity, busGains: { ...this.busGains } };
  }
  dispose() { if (this.disposed) return; this.disposed = true; this.stopEffects(); this.silenceLoops(); this.backend.dispose(); }
}
