/* global __dirname */
/** Trace the actual controller and deterministic storyboard; no device/audio APIs. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
function loader() {
  const cache = new Map();
  function load(file) {
    file = path.resolve(ROOT, file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', code)(id => {
      if (/\.(wav|m4a|mp3|ogg)$/.test(id)) return path.resolve(path.dirname(file), id);
      return id.startsWith('.') ? load(path.resolve(path.dirname(file), id + '.ts')) : require(id);
    }, module, module.exports);
    return module.exports;
  }
  return load;
}
function argumentsFor(argv) {
  const result = { sfxVolume: .8, musicVolume: .35, output: null };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index], value = argv[++index];
    if (flag === '--output') { if (!value) throw Error('--output needs a filename'); result.output = value; }
    else if (flag === '--sfx-volume' || flag === '--music-volume') {
      const volume = Number(value); if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw Error(`${flag} must be 0–1`);
      result[flag === '--sfx-volume' ? 'sfxVolume' : 'musicVolume'] = volume;
    } else throw Error(`Unknown option: ${flag}`);
  }
  return result;
}
async function trace(options) {
  const load = loader(), prefix = 'components/sling-skid/audio/';
  const { AudioController } = load(prefix + 'AudioController.ts');
  const { AudioComparison, COMPARISON_DURATION } = load(prefix + 'audioComparison.ts');
  const { BUS_IDS, LOOP_IDS, LOOP_BUS, MUSIC_BASE_BPM } = load(prefix + 'audioTypes.ts');
  const { AUDIO_ASSETS, AUDIO_MUSIC } = load(prefix + 'audioAssets.ts');
  let time = 0, master = 1, voiceId = 0;
  const bus = Object.fromEntries(BUS_IDS.map(id => [id, { gain: 1, rampSeconds: 0 }]));
  const loops = Object.fromEntries(LOOP_IDS.map(id => [id, { gain: 0, rate: 1, running: false, bus: LOOP_BUS[id] }]));
  let music = { gain: 0, bpm: MUSIC_BASE_BPM, running: false };
  const voices = [], frames = [];
  const backend = {
    prepare: async () => {}, unlock: async () => {}, dispose() {},
    master(gain) { master = gain; }, bus(id, gain, rampSeconds = .03) { bus[id] = { gain, rampSeconds }; },
    loop(id, gain, rate, running) { loops[id] = { gain, rate, running, bus: LOOP_BUS[id] }; },
    music(value) { music = { ...value }; },
    play(id, gain, rate, route) {
      const voice = { voiceId: ++voiceId, id, gain, rate, bus: route, start: time, stop: null }; voices.push(voice);
      return { stop() { if (voice.stop === null) voice.stop = time; } };
    },
    diagnostics() { return { loaded: Object.keys(AUDIO_ASSETS).length, failed: 0, voices: voices.filter(v => v.stop === null).length, loops: Object.values(loops).filter(l => l.running).length }; },
  };
  const controller = new AudioController(backend), comparison = new AudioComparison();
  const settings = { sound: true, sfxVolume: options.sfxVolume, musicVolume: options.musicVolume, haptics: false, reducedMotion: false, exitGuide: true, quality: 'auto' };
  await controller.prepare(); controller.update(comparison.sample(settings)); controller.unlock(); await Promise.resolve(); await Promise.resolve();
  function capture(state) {
    const diagnostics = controller.diagnostics();
    frames.push({ time, phase: state.phase, runId: state.runId, paceSpeed: state.paceSpeed,
      section: comparison.section, tireState: diagnostics.tireState, tireIntensity: diagnostics.tireIntensity,
      master, buses: structuredClone(bus), loops: structuredClone(loops), music: { ...music } });
  }
  controller.update(comparison.sample(settings)); capture(comparison.sample(settings));
  let eventId = 0;
  for (let index = 0; index < COMPARISON_DURATION * 120; index++) comparison.advance(1 / 120, settings, frame => {
    time = comparison.elapsed; controller.update(frame.state, frame.delta);
    for (const event of frame.events) controller.event({ ...event, id: ++eventId, runId: frame.state.runId, time: frame.state.elapsed, x: 0, z: 0 }, frame.state);
    capture(frame.state);
  });
  controller.dispose();
  return { version: 1, sampleHz: 120, duration: COMPARISON_DURATION, settings,
    backendTrim: 1, note: 'Controller gain targets and exact cue cancellation. Renderer approximates browser gain/rate ramps; it does not measure speaker latency.',
    musicMetadata: AUDIO_MUSIC ?? null, assets: AUDIO_ASSETS, frames, voices };
}
if (require.main === module) {
  void trace(argumentsFor(process.argv.slice(2))).then(value => {
    const options = argumentsFor(process.argv.slice(2)), json = JSON.stringify(value);
    if (options.output) { fs.mkdirSync(path.dirname(path.resolve(options.output)), { recursive: true }); fs.writeFileSync(options.output, json + '\n'); }
    else process.stdout.write(json + '\n');
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { trace };
