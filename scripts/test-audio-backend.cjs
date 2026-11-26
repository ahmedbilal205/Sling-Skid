/* global __dirname, Buffer */
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const root = path.resolve(__dirname, '../components/sling-skid/audio');
const assets = {
  AUDIO_ASSETS: {
    engineLow: { source: 'engineLow.wav', duration: 4, loop: true },
    attach0: { source: 'attach0.wav', duration: .2, loop: false },
    music: { source: 'music.m4a', duration: 8.25, loop: true },
  },
  AUDIO_MUSIC: { baseBpm: 110, loopStart: 0, loopEnd: 8, tail: .25 },
};
const types = {
  BUS_IDS: ['music', 'engine', 'tires', 'sling', 'crash', 'ui'],
  LOOP_BUS: { engineLow: 'engine' },
};
function load(name, stubs = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, name), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => {
    if (id === './audioAssets') return assets;
    if (id === './audioTypes') return types;
    if (id === 'expo-asset') return { Asset: { fromModule: source => ({ uri: source, downloadAsync: async () => {} }) } };
    if (id in stubs) return stubs[id];
    throw new Error(`Unexpected import ${id}`);
  }, module, module.exports);
  return module.exports.createAudioBackend();
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
function webRig(t, options = {}) {
  const old = { context: global.AudioContext, audio: global.Audio, fetch: global.fetch, warn: console.warn };
  t.after(() => { global.AudioContext = old.context; global.Audio = old.audio; global.fetch = old.fetch; console.warn = old.warn; });
  const nodes = [], media = [], gains = [], seeks = [], pendingPlays = [];
  let context;
  const param = () => ({ value: 0, events: [],
    setTargetAtTime(v, at, smoothing) { this.value = v; this.events.push({ v, at, smoothing }); },
    cancelScheduledValues() {}, setValueAtTime(v, at) { this.value = v; this.events.push({ v, at }); },
  });
  class Context {
    constructor() { context = this; this.currentTime = 0; this.state = 'suspended'; this.destination = {}; }
    createGain() { const gain = { gain: param(), connect(to) { this.to = to; }, disconnect() { this.disconnected = true; } }; gains.push(gain); return gain; }
    createMediaElementSource(element) { const node = { element, connect(to) { this.to = to; }, disconnect() { this.disconnected = true; } }; nodes.push(node); return node; }
    createBufferSource() { const node = { playbackRate: param(), loop: false, stopped: false,
      connect(to) { this.to = to; }, disconnect() { this.disconnected = true; }, start(when, offset) { this.when = when; this.offset = offset; }, stop() { this.stopped = true; } }; nodes.push(node); return node; }
    async decodeAudioData(data) { const id = Buffer.from(data).toString().replace('.wav', ''); return { duration: assets.AUDIO_ASSETS[id].duration }; }
    async resume() { this.state = 'running'; }
    async close() { this.state = 'closed'; }
    advance(dt) {
      this.currentTime += dt;
      for (const element of media) if (!element.paused) {
        element.time = Math.min(element.duration, element.time + dt * element.playbackRate);
        if (element.ended) element.paused = true;
      }
      for (const node of nodes) if (node.buffer && !node.loop && !node.stopped && this.currentTime >= node.when + (node.buffer.duration - node.offset) / node.playbackRate.value) {
        node.stopped = true; node.onended?.();
      }
    }
  }
  class Audio {
    constructor() { this.events = new Map(); this.time = 0; this.duration = 8.25; this.readyState = 0; this.playbackRate = 1; this.paused = true; this.plays = 0; media.push(this); }
    get currentTime() { return this.time; } set currentTime(value) { this.time = value; seeks.push(value); }
    get ended() { return this.time >= this.duration; }
    addEventListener(id, fn) { this.events.set(id, fn); } removeEventListener(id) { this.events.delete(id); }
    removeAttribute(id) { if (id === 'src') this.src = ''; }
    load() { if (this.src) { this.readyState = 2; queueMicrotask(() => this.events.get('loadeddata')?.()); } }
    play() {
      this.plays++; this.paused = false;
      if (options.rejectPlay) { this.paused = true; return Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' })); }
      if (options.deferPlay) return new Promise((resolve, reject) => pendingPlays.push({ resolve, reject, media: this }));
      return Promise.resolve();
    }
    pause() { this.paused = true; }
  }
  global.AudioContext = Context; global.Audio = Audio; console.warn = () => {};
  global.fetch = async url => ({ ok: url !== options.missing, status: 404, arrayBuffer: async () => Buffer.from(url) });
  const backend = load('audioBackend.web.ts'); t.after(() => backend.dispose());
  return { backend, media, nodes, gains, seeks, pendingPlays, get context() { return context; } };
}
function nativeRig(t, options = {}) {
  const players = [], seeks = [], audioModes = [];
  const backend = load('audioBackend.ts', { 'react-native': { Platform: { OS: options.ios ? 'ios' : 'android' } }, 'expo-audio': {
    setAudioModeAsync: async mode => { audioModes.push(mode); },
    createAudioPlayer: source => {
      const listeners = new Set();
      const player = { uri: source.uri, state: 'ready', currentTime: 0, duration: source.uri === 'music.m4a' ? 8.25 : 4,
        playing: false, playWhenReady: false, plays: 0, volume: 0, rates: [], released: false,
        get isLoaded() { return !options.android || this.state === 'ready'; },
        get currentStatus() { return { isLoaded: this.state === 'ready' || this.state === 'ended',
          playbackState: this.state, playing: this.playing, currentTime: this.currentTime }; },
        play() { this.playWhenReady = true; this.playing = this.state === 'ready'; this.plays++; },
        pause() { this.playWhenReady = false; this.playing = false; }, release() { this.released = true; },
        setPlaybackRate(rate, quality) { this.rates.push({ rate, quality }); },
        seekTo(position) {
          const seek = () => {
            this.currentTime = position; this.state = 'ready';
            // ExoPlayer retains playWhenReady at EOF: seeking restarts it unless paused first.
            if (options.android) this.playing = this.playWhenReady;
          };
          if (options.deferSeek) return new Promise(resolve => seeks.push(() => { seek(); resolve(); }));
          seek(); return Promise.resolve();
        },
        finish() {
          this.currentTime = this.duration; this.state = 'ended'; this.playing = false;
          for (const listener of listeners) listener({ ...this.currentStatus, didJustFinish: true });
        },
        buffer() { this.state = 'buffering'; this.playing = false; },
        addListener(name, listener) { listeners.add(listener); return { remove() { listeners.delete(listener); } }; },
      }; players.push(player); return player;
    },
  } });
  t.after(() => backend.dispose()); return { backend, players, seeks, audioModes, get music() { return players.filter(player => player.uri === 'music.m4a'); } };
}

test('web music preserves pitch, tempo and source position through pause and crossfade', async t => {
  const rig = webRig(t), b = rig.backend; await b.prepare(); await b.unlock(); await flush();
  b.music({ gain: .3, bpm: 124, running: true });
  assert.ok(rig.media.every(player => player.preservesPitch && Math.abs(player.playbackRate - 124 / 110) < 1e-9));
  rig.context.advance(2); b.music({ gain: .3, bpm: 124, running: false });
  const before = rig.media[0].currentTime; rig.context.advance(20);
  b.music({ gain: .3, bpm: 117, running: true }); assert.equal(rig.media[0].currentTime, before);
  rig.media[0].time = 8.05; b.music({ gain: .3, bpm: 117, running: true });
  assert.ok(Math.abs(rig.media[1].currentTime - .05) < 1e-9, 'incoming seek includes lateness after the full phrase');
  rig.context.advance(.08); b.music({ gain: .3, bpm: 117, running: false });
  const positions = rig.media.map(player => player.currentTime); assert.ok(rig.media.every(player => player.paused));
  rig.context.advance(10); b.music({ gain: .3, bpm: 117, running: true });
  assert.deepEqual(rig.media.map(player => player.currentTime), positions);
  assert.ok(rig.media.every(player => !player.paused), 'both crossfade sides resume');
  rig.context.advance(.15); b.music({ gain: .3, bpm: 117, running: true });
  assert.ok(rig.media[0].paused); assert.equal(rig.media[0].currentTime, 0); assert.ok(!rig.media[1].paused);
});

test('web ten-minute changing-tempo playback has two music players and complete musical periods', async t => {
  const rig = webRig(t), b = rig.backend; await b.prepare(); await b.unlock(); await flush();
  let expected = 0;
  for (let frame = 0; frame < 18000; frame++) {
    const bpm = 110 + Math.min(14, frame / 300);
    b.music({ gain: .3, bpm, running: true }); b.loop('engineLow', .15, 1, true);
    if (frame % 60 === 0) b.play('attach0', .3, 1, 'sling');
    rig.context.advance(1 / 30); expected += rig.media[0].playbackRate / 30;
    b.music({ gain: .3, bpm, running: true });
    const reported = b.diagnostics().musicPosition % 8;
    let error = Math.abs(reported - expected % 8); error = Math.min(error, 8 - error);
    assert.ok(error < 1e-7, `musical phase drift: ${error}`);
    assert.ok(b.diagnostics().loops <= 3); assert.ok(b.diagnostics().voices <= 1);
  }
  assert.equal(rig.media.length, 2); assert.ok(rig.seeks.every(value => value < .04), 'crossfade tail never shortens the phrase');
  b.dispose(); assert.equal(rig.context.state, 'closed'); assert.ok(rig.nodes.every(node => node.disconnected));
});

test('web bus attenuation routes effects independently and missing effects do not disable music', async t => {
  const rig = webRig(t, { missing: 'engineLow.wav' }), b = rig.backend; await b.prepare(); await b.unlock(); await flush();
  assert.equal(b.diagnostics().loaded, 2); assert.equal(b.diagnostics().failed, 1);
  b.music({ gain: .3, bpm: 110, running: true });
  const effectRate = 2 ** (2 / 12);
  b.bus('music', .4, .01); b.bus('sling', .8, 0); b.play('attach0', .5, effectRate, 'sling');
  const effect = rig.nodes.find(node => node.buffer);
  assert.equal(effect.to.to.gain.value, .8);
  assert.equal(effect.playbackRate.value, effectRate);
  assert.equal(rig.nodes.find(node => node.element).to.to.gain.value, .4);
  assert.ok(rig.media.some(player => !player.paused));
});

test('web interrupted or pending playback cannot revive muted/disposed music', async t => {
  const rig = webRig(t, { deferPlay: true }), b = rig.backend; await b.prepare(); await b.unlock();
  b.music({ gain: .3, bpm: 110, running: true });
  b.music({ gain: 0, bpm: 110, running: false });
  for (const pending of rig.pendingPlays.splice(0)) pending.reject(Object.assign(new Error('paused'), { name: 'AbortError' }));
  await flush(); assert.ok(rig.media.every(player => player.paused)); assert.equal(b.diagnostics().failed, 0);
  b.music({ gain: .3, bpm: 110, running: true }); b.dispose();
  for (const pending of rig.pendingPlays.splice(0)) pending.resolve();
  await flush(); assert.ok(rig.media.every(player => player.paused)); assert.equal(b.diagnostics().loaded, 0);
});

test('native applies pitch correction only to music and uses complete source-time loop boundaries', async t => {
  const rig = nativeRig(t), b = rig.backend; await b.prepare();
  b.music({ gain: .3, bpm: 124, running: true });
  assert.ok(rig.music.every(player => player.shouldCorrectPitch && player.rates.at(-1).quality === 'high'));
  b.loop('engineLow', .2, 1.1, true);
  assert.equal(rig.players.find(player => player.uri === 'engineLow.wav').shouldCorrectPitch, false);
  rig.music[0].currentTime = 7.99; b.music({ gain: .3, bpm: 124, running: true });
  assert.equal(rig.music[1].plays, 0, 'crossfade does not start before the complete phrase');
  rig.music[0].currentTime = 8.07; b.music({ gain: .3, bpm: 124, running: true }); await flush();
  assert.ok(Math.abs(rig.music[1].currentTime - .07) < .008); assert.equal(rig.music[1].playing, true);
  b.music({ gain: .3, bpm: 124, running: false }); const positions = rig.music.map(player => player.currentTime);
  assert.ok(rig.music.every(player => !player.playing));
  b.music({ gain: .3, bpm: 117, running: true }); assert.deepEqual(rig.music.map(player => player.currentTime), positions);
  assert.ok(rig.music.every(player => player.playing));
  rig.music[1].currentTime = .27; rig.music[0].currentTime = 8.25;
  b.music({ gain: .3, bpm: 117, running: true }); await flush();
  assert.equal(rig.music[0].currentTime, 0); assert.equal(rig.music[0].playing, false); assert.equal(rig.music[1].playing, true);
});

test('native mute/disposal invalidate pending music transition seeks', async t => {
  const rig = nativeRig(t, { deferSeek: true }), b = rig.backend; await b.prepare();
  b.music({ gain: .3, bpm: 110, running: true }); rig.music[0].currentTime = 8.05;
  b.music({ gain: .3, bpm: 110, running: true }); b.music({ gain: 0, bpm: 110, running: false });
  for (const resolve of rig.seeks.splice(0)) resolve(); await flush();
  assert.equal(rig.music[1].plays, 0); assert.ok(rig.music.every(player => !player.playing));
  b.music({ gain: .3, bpm: 110, running: true });
  rig.music[1].currentTime = .5; b.music({ gain: .3, bpm: 110, running: true }); b.dispose();
  for (const resolve of rig.seeks.splice(0)) resolve(); await flush();
  assert.ok(rig.players.every(player => player.released && !player.playing));
});

test('native buses change their own active players without riding master gain', async t => {
  const rig = nativeRig(t), b = rig.backend; await b.prepare();
  b.loop('engineLow', .4, 1, true); b.play('attach0', .5, 1, 'sling');
  const engine = rig.players.find(player => player.uri === 'engineLow.wav');
  const latch = rig.players.find(player => player.uri === 'attach0.wav');
  const engineGain = engine.volume;
  b.bus('sling', .25, .008); assert.equal(latch.volume, .5 * .25 * .82); assert.equal(engine.volume, engineGain);
});


test('native delayed seek catches the moving phrase before the incoming player is audible', async t => {
  const oldNow = Date.now; let now = 1000; Date.now = () => now; t.after(() => { Date.now = oldNow; });
  const rig = nativeRig(t, { deferSeek: true }), b = rig.backend; await b.prepare();
  b.music({ gain: .3, bpm: 110, running: true }); rig.music[0].currentTime = 8.02;
  b.music({ gain: .3, bpm: 110, running: true });
  now += 80; rig.music[0].currentTime = 8.10; rig.seeks.shift()(); await flush();
  assert.equal(rig.music[1].plays, 0, 'stale seek position must remain silent');
  assert.equal(rig.seeks.length, 1, 'seek latency is compensated before playback');
  now += 80; rig.music[0].currentTime = 8.18; rig.seeks.shift()(); await flush();
  assert.equal(rig.music[1].playing, true);
  assert.ok(Math.abs(rig.music[1].currentTime - (rig.music[0].currentTime - 8)) < .008);
  assert.ok(rig.music[1].volume > 0);
});

test('master gain is literal and retained before preparation on both platforms', async t => {
  const web = webRig(t); web.backend.master(.5); await web.backend.prepare();
  assert.equal(web.gains[0].gain.value, .5);
  const native = nativeRig(t); native.backend.master(.5); await native.backend.prepare();
  native.backend.loop('engineLow', .4, 1, true);
  assert.equal(native.players.find(player => player.uri === 'engineLow.wav').volume, .2);
});

test('Android completed effects reset silently and replay only on a new request', async t => {
  const rig = nativeRig(t, { android: true }), b = rig.backend; await b.prepare();
  const effect = rig.players.find(player => player.uri === 'attach0.wav');
  b.play('attach0', .5, 1, 'sling'); assert.equal(effect.playing, true);
  effect.finish(); await flush();
  assert.equal(effect.currentTime, 0, 'completed effect is prepared for its next use');
  assert.equal(effect.playWhenReady, false, 'EOF reset must clear the native auto-resume flag');
  assert.equal(effect.playing, false, 'seek-to-start must never loop a completed effect');
  assert.equal(effect.volume, 0, 'completed effect remains silent while priming');
  assert.equal(b.diagnostics().voices, 0);
  b.play('attach0', .4, 1, 'sling'); assert.equal(effect.playing, true);
  assert.equal(effect.plays, 2, 'only two explicit cue requests have played');
  effect.finish(); await flush(); assert.equal(effect.playing, false);
});

test('Android music recovers when an outgoing track reaches EOF before the loop tick', async t => {
  const rig = nativeRig(t, { android: true }), b = rig.backend; await b.prepare();
  b.music({ gain: .3, bpm: 110, running: true });
  rig.music[0].finish(); await flush();
  assert.equal(rig.music[1].playing, true, 'ended isLoaded=false must not block the incoming phrase');
  assert.ok(rig.music[1].volume > 0);
  assert.equal(rig.music[0].playing, false);
  assert.equal(rig.music[0].playWhenReady, false);
  assert.equal(rig.music[0].currentTime, 0);
});

test('native game audio is independent of Android ringtone silent or vibrate mode', async t => {
  const rig = nativeRig(t, { android: true }); await rig.backend.prepare();
  assert.equal(rig.audioModes.at(-1).playsInSilentMode, true);
});

test('Android mute stops music and loops even while they are buffering', async t => {
  const rig = nativeRig(t, { android: true }), b = rig.backend; await b.prepare();
  b.music({ gain: .3, bpm: 110, running: true }); b.loop('engineLow', .4, 1, true);
  const engine = rig.players.find(player => player.uri === 'engineLow.wav');
  engine.buffer(); rig.music[0].buffer();
  assert.equal(engine.isLoaded, false); assert.equal(rig.music[0].isLoaded, false);
  b.music({ gain: 0, bpm: 110, running: false }); b.loop('engineLow', 0, 1, false);
  assert.equal(engine.playWhenReady, false, 'buffering loop cannot revive after mute');
  assert.equal(rig.music[0].playWhenReady, false, 'buffering music cannot revive after mute');
});

test('iOS game audio respects the hardware silent switch without enabling background or recording', async t => {
  const rig = nativeRig(t, { ios: true }); await rig.backend.prepare();
  assert.equal(rig.audioModes[0].playsInSilentMode, false);
  assert.equal(rig.audioModes[0].shouldPlayInBackground, false);
  assert.equal(rig.audioModes[0].allowsRecording, false);
});
