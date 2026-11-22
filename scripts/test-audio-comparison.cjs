/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
function makeLoader(stubs = {}) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(__dirname, '..', file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', code)(id => id in stubs ? stubs[id] : id.startsWith('.') ? load(path.resolve(path.dirname(file), id + '.ts')) : require(id), module, module.exports);
    return module.exports;
  }
  return load;
}
const root = 'components/sling-skid/audio/';
const { AudioComparison, comparisonState, COMPARISON_EVENTS, COMPARISON_DURATION } = makeLoader()(root + 'audioComparison.ts');
const settings = { sound: true, sfxVolume: .8, musicVolume: .35, haptics: false, reducedMotion: false, exitGuide: true, quality: 'auto' };
test('comparison dispatches identical states and ordered events at 30, 60 and 120 FPS', () => {
  const runs = [30, 60, 120].map(fps => {
    const scene = new AudioComparison(), events = [], states = [];
    for (let i = 0; i < COMPARISON_DURATION * fps; i++) scene.advance(1 / fps, settings, frame => {
      states.push([frame.state.elapsed, frame.state.phase, frame.state.paceSpeed, frame.state.swing.slip]);
      for (const event of frame.events) events.push({ time: scene.elapsed, event, runId: frame.state.runId, burstRemaining: frame.state.burstRemaining });
    });
    assert.equal(scene.finished, true); assert.equal(scene.elapsed, COMPARISON_DURATION);
    assert.deepEqual(events.map(e => e.event), COMPARISON_EVENTS.map(e => e.payload));
    assert.ok(events.find(e => e.event.type === 'burst').burstRemaining > 0);
    assert.equal(events.at(-1).runId, -101);
    return { events, states };
  });
  assert.deepEqual(runs[0], runs[1]); assert.deepEqual(runs[1], runs[2]);
});
test('storyboard covers tempo range, both turn directions, grip, impact and retry without changing settings', () => {
  const original = structuredClone(settings);
  assert.equal(comparisonState(2, settings).paceSpeed, 14);
  assert.equal(comparisonState(16, settings).paceSpeed, 23);
  assert.equal(comparisonState(32, settings).paceSpeed, 32);
  assert.ok(comparisonState(8, settings).turnRate > 0);
  assert.ok(comparisonState(17, settings).turnRate < 0);
  assert.ok(comparisonState(17, settings).swing.slip > comparisonState(8, settings).swing.slip);
  assert.ok(comparisonState(19.15, settings).swing.slip > 0);
  assert.equal(comparisonState(19.3, settings).swing.slip, 0);
  assert.equal(comparisonState(38, settings).phase, 'crashing');
  assert.equal(comparisonState(38.8, settings).phase, 'gameOver');
  assert.equal(comparisonState(42, settings).phase, 'playing');
  assert.equal(comparisonState(42, settings).elapsed, 0);
  const sample = comparisonState(1, settings); sample.settings.musicVolume = 0;
  assert.deepEqual(settings, original);
});
test('comparison discards long stalled-frame backlog and ignores invalid deltas', () => {
  const scene = new AudioComparison(); let frames = 0;
  for (const value of [NaN, Infinity, -1, 0]) scene.advance(value, settings, () => frames++);
  assert.equal(frames, 0);
  scene.advance(60, settings, () => frames++);
  assert.equal(scene.elapsed, .25); assert.equal(frames, 30);
});
function audioRig() {
  let state = { ...comparisonState(0, settings), runId: 1, phase: 'menu' };
  const controllers = [];
  class Controller {
    constructor() { this.updates = []; this.events = []; this.foreground = true; this.unlocked = false; this.disposed = false; controllers.push(this); }
    prepare() { return Promise.resolve(); } unlock() { this.unlocked = true; }
    setForeground(value) { this.foreground = value; }
    update(value, dt = 0) { this.updates.push({ state: structuredClone(value), dt }); }
    event(value, sample) { this.events.push({ value, sample }); return true; }
    cue() { return true; } reset() {} dispose() { this.disposed = true; }
    diagnostics() { return { unlocked: this.unlocked, musicBpm: 110, loaded: 1, failed: 0, voices: 0, loops: 0, activeEffects: 0, eventsPlayed: this.events.length, maxEventDelayMs: 0 }; }
  }
  const audio = makeLoader({ './gameHaptics': { requestGameHaptic() {}, setHapticsForeground() {} }, '../store/gameStore': { getGameRuntimeState: () => state }, './AudioController': { AudioController: Controller }, './audioBackend': { createAudioBackend: () => ({}) } })(root + 'gameAudio.ts');
  return { audio, controllers, get state() { return state; }, setState(value) { state = value; } };
}
test('dev comparison leaves gameplay unchanged, isolates events, and restores gameplay audio', async t => {
  const beforeDev = global.__DEV__; global.__DEV__ = true; t.after(() => { global.__DEV__ = beforeDev; });
  const { audio, controllers, state } = audioRig(); const original = structuredClone(state);
  const cleanup = audio.prepareGameAudio(); audio.startAudioComparison(); await Promise.resolve();
  assert.equal(controllers.length, 2); assert.equal(controllers[0].foreground, false);
  for (let i = 0; i < 200; i++) audio.syncGameAudio(1 / 30);
  assert.ok(controllers[1].events.some(e => e.value.type === 'attach'));
  assert.equal(controllers[0].events.length, 0); assert.deepEqual(state, original);
  assert.equal(audio.handleGameAudioEvent({ type: 'attach', id: 900, runId: 1, time: 0, x: 0, z: 0 }), false);
  audio.stopAudioComparison(); assert.ok(controllers[1].disposed); assert.equal(controllers[0].foreground, true);
  assert.equal(audio.handleGameAudioEvent({ type: 'attach', id: 901, runId: 1, time: 0, x: 0, z: 0 }), true);
  cleanup(); assert.ok(controllers.every(c => c.disposed));
});
test('dev comparison pauses its clock and cancels on mute, background, runtime change and teardown', async t => {
  const beforeDev = global.__DEV__; global.__DEV__ = true; t.after(() => { global.__DEV__ = beforeDev; });
  for (const reason of ['mute', 'background', 'run', 'phase', 'dispose']) {
    const rig = audioRig(), { audio, controllers } = rig; const cleanup = audio.prepareGameAudio();
    audio.startAudioComparison(); await Promise.resolve(); audio.syncGameAudio(.1);
    const time = audio.getAudioDiagnostics().comparison.elapsed;
    audio.pauseAudioComparison(true); audio.syncGameAudio(.25);
    assert.equal(audio.getAudioDiagnostics().comparison.elapsed, time);
    assert.equal(controllers[1].updates.at(-1).state.phase, 'paused');
    audio.pauseAudioComparison(false); audio.syncGameAudio(.1);
    assert.ok(audio.getAudioDiagnostics().comparison.elapsed > time);
    if (reason === 'mute') rig.setState({ ...rig.state, settings: { ...settings, sound: false } });
    if (reason === 'background') audio.setGameAudioForeground(false);
    if (reason === 'run') rig.setState({ ...rig.state, runId: 2 });
    if (reason === 'phase') rig.setState({ ...rig.state, phase: 'playing' });
    if (reason === 'dispose') cleanup();
    audio.syncGameAudio(.1);
    assert.equal(audio.getAudioDiagnostics().comparison.active, false, reason);
    assert.equal(controllers[1].disposed, true, reason); cleanup();
  }
});
test('pending comparison preparation cannot revive a stopped preview and production has no entry', async t => {
  const beforeDev = global.__DEV__; global.__DEV__ = true; t.after(() => { global.__DEV__ = beforeDev; });
  const { audio, controllers } = audioRig(); const cleanup = audio.prepareGameAudio();
  audio.startAudioComparison(); audio.stopAudioComparison(); await Promise.resolve(); audio.syncGameAudio(.1);
  assert.equal(audio.getAudioDiagnostics().comparison.active, false); assert.equal(controllers[1].disposed, true);
  global.__DEV__ = false; audio.startAudioComparison(); assert.equal(controllers.length, 2); cleanup();
});
