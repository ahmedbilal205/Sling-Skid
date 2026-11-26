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
    new Function('require', 'module', 'exports', code)(id => {
      if (id in stubs) return stubs[id];
      if (id === 'react-native') return { Platform: { OS: 'android' } };
      if (/\.(wav|m4a)$/.test(id)) return path.basename(id);
      return id.startsWith('.') ? load(path.resolve(path.dirname(file), id + '.ts')) : require(id);
    }, module, module.exports);
    return module.exports;
  }
  return load;
}
const load = makeLoader();
const root = 'components/sling-skid/';
const { AudioController, mixTargets, tireInput } = load(root + 'audio/AudioController.ts');
const { GameEngine, emptySwing } = load(root + 'store/gameEngine.ts');
const { segmentPose } = load(root + 'track/roadMath.ts');
const { createStraight, createArc } = load(root + 'track/trackGenerator.ts');
function backend() {
  const played = [], calls = [], loops = new Map(), buses = new Map(); let disposed = 0;
  return { played, calls, loops, buses, musicState: null, masterGain: 1, master(gain) { this.masterGain = gain; }, prepare: async () => {}, unlock: async () => {},
    bus(id, gain, ramp) { calls.push({type:'bus',id,gain,ramp}); buses.set(id,gain); },
    music(state) { this.musicState = state; calls.push({type:'music',...state}); },
    loop: (id, gain, rate, running) => loops.set(id, { gain, rate, running }),
    play(id, gain, rate, bus) { calls.push({type:'play',id}); const voice = { id, gain, rate, bus, stopped: false, stop() { this.stopped = true; } }; played.push(voice); return voice; },
    diagnostics: () => ({ loaded: 29, failed: 0, voices: played.filter(v => !v.stopped).length, loops: [...loops.values()].filter(v => v.running).length }),
    dispose() { disposed++; }, get disposed() { return disposed; } };
}
async function rig(existingGame) {
  const game = existingGame ?? new GameEngine(42); if (!existingGame) game.start(42);
  const output = backend(), audio = new AudioController(output);
  await audio.prepare(); audio.update(game.state); audio.unlock(); await Promise.resolve(); await Promise.resolve();
  audio.update(game.state, 1/30);
  let id = 0;
  return { game, audio, output, event: payload => ({ id: ++id, runId: game.state.runId, time: game.state.elapsed, x: 0, z: 0, ...payload }) };
}
function nearExit(progress = .86) {
  const game = new GameEngine(); game.start(42);
  const straight = createStraight({ x: 0, z: 0 }, 0, 32);
  const arc = createArc(straight.end, 0, 36, .8, 1, 1, 32);
  const s = game.state;
  s.segments = [straight, arc, createStraight(arc.end, arc.endHeading, 100, 2, 60.8)];
  s.currentSegmentIndex = 1; s.activeArcIndex = 1; s.nextArcIndex = 1;
  const pose = segmentPose(arc, 36 * .8 * progress);
  Object.assign(s, { carX: pose.x, carZ: pose.z, pathS: 32 + 36 * .8 * progress,
    heading: arc.endHeading - .015, roadHeading: pose.heading, inputHeld: true });
  s.swing = { ...emptySwing(), anchorIndex: 1, turnId: 1, engaged: true, tension: .9, chargedTime: .34, turnTime: 1, centralTime: 1 };
  return game;
}
test('charge and readiness are queued once per stable turn; feathering cannot retrigger', () => {
  const game = nearExit(); game.step();
  assert.equal(game.state.events.filter(e => e.type === 'charged').length, 1);
  assert.equal(game.state.events.filter(e => e.type === 'releaseReady').length, 1);
  game.release(); game.hold();
  for (let i=0;i<8;i++) game.step();
  for (const type of ['charged','releaseReady']) {
    const events = game.state.events.filter(e => e.type === type);
    assert.equal(events.length,1); assert.equal(events[0].turnId,1);
  }
});
test('early alignment waits for cable charge before it queues the timing cue', () => {
  const game = nearExit();
  game.state.swing.chargedTime = .18;
  game.step();
  assert.equal(game.state.swing.releaseReady, true);
  assert.equal(game.state.events.some(e => e.type === 'releaseReady'), false);
  game.state.swing.chargedTime = .34;
  game.step();
  assert.deepEqual(game.state.events.filter(e => e.type === 'charged' || e.type === 'releaseReady')
    .map(e => [e.type, e.time]), [['charged', game.state.elapsed], ['releaseReady', game.state.elapsed]]);
});
test('a collision step cannot emit timing cues', () => {
  const game=nearExit(); game.state.carZ+=20; game.step();
  assert.equal(game.state.phase,'crashing');
  assert.equal(game.state.events.filter(e=>['charged','releaseReady'].includes(e.type)).length,0);
});
test('timing events survive rendered catch-up at 30, 60 and 120 FPS', () => {
  const results=[];
  for(const fps of [30,60,120]) {
    const game=nearExit();
    for(let i=0;i<fps/5;i++) game.advance(1/fps);
    results.push(game.state.events.filter(e=>['charged','releaseReady'].includes(e.type)).map(e=>[e.type,e.turnId,e.time]));
  }
  assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);assert.equal(results[0].length,2);
});
test('canceled releases are marked and reward policy never invents a burst', async () => {
  const {game,audio,output,event}=await rig();
  audio.event(event({type:'release',tension:1,canceled:true}),game.state);
  audio.event(event({type:'release',tension:.2,canceled:false}),game.state);
  assert.deepEqual(output.played.map(p=>p.id),['release0']);
  assert.ok(output.played[0].gain<.4);
});
test('an aligned lift plays one immediate recorded snap before the verified launch', async () => {
  const {game,audio,output,event} = await rig();
  const s = game.state;
  const release = { type: 'release', turnId: 1, tension: 1, charged: true, canceled: false };
  assert.ok(audio.event(event(release), s));
  output.calls.length = 0;
  assert.ok(audio.event(event({ ...release, aligned: true }), s));
  const [ordinary, snap] = output.played;
  assert.equal(snap.id, 'release2');
  assert.equal(snap.rate, 1);
  assert.ok(snap.gain > ordinary.gain * 1.3);
  const attack = output.calls.findIndex(call => call.type === 'play');
  assert.ok(output.calls.slice(0, attack).some(call => call.type === 'bus' && call.id === 'tires' && call.gain < .8));
  assert.deepEqual(output.played.map(voice => voice.id), ['release0', 'release2']);
  assert.equal(s.burstRemaining, 0);

  s.swing.engaged = true;
  s.swing.turnId = 1;
  assert.ok(audio.event(event({ ...release, aligned: true }), s));
  assert.equal(output.played.at(-1).id, 'release1');
  assert.equal(audio.event(event({ ...release, aligned: true, canceled: true }), s), false);
  s.swing.engaged = false;
  s.settings.effectsEnabled = false;
  assert.equal(audio.event(event({ ...release, aligned: true }), s), false);
  s.settings.effectsEnabled = true;
  s.burstRemaining = .5;
  assert.ok(audio.event(event({ type: 'burst' }), s));
  assert.equal(output.played.at(-1).id, 'burst');
});
test('a deliberate recovery plays one stronger recorded catch', async () => {
  const {game,audio,output,event}=await rig();
  assert.ok(audio.event(event({ type: 'attach' }), game.state));
  assert.ok(audio.event(event({ type: 'attach', recovery: true }), game.state));
  const [first, recovery] = output.played;
  assert.equal(output.played.length, 2);
  assert.equal(recovery.id, 'attach2');
  assert.equal(recovery.rate, .95);
  assert.ok(recovery.gain > first.gain * 1.2);
  assert.equal(recovery.bus, first.bus);
});
test('boosted catches play one graded recorded latch and respect mute and interruption', async () => {
  const {game,audio,output,event}=await rig();
  const s = game.state;
  s.swing.engaged = true;
  assert.ok(audio.event(event({ type: 'attach', turnId: 1 }), s));
  s.swing.turnId = 3;
  assert.ok(audio.event(event({ type: 'attach', turnId: 3, carryLoad: .36 }), s));
  s.swing.turnId = 5;
  assert.ok(audio.event(event({ type: 'attach', turnId: 5, carryLoad: 1 }), s));
  const [usual, faster, fastest] = output.played;
  assert.equal(output.played.length, 3);
  assert.equal(faster.id, 'attach1');
  assert.equal(fastest.id, faster.id);
  assert.equal(fastest.bus, usual.bus);
  assert.ok(fastest.gain > faster.gain && faster.gain > usual.gain * 1.25);
  assert.ok(fastest.rate >= .95 && fastest.rate < faster.rate);
  s.swing.turnId = 7;
  s.settings.effectsEnabled = false;
  assert.equal(audio.event(event({ type: 'attach', turnId: 7, carryLoad: 1 }), s), false);
  s.settings.effectsEnabled = true;
  s.swing.turnId = 9;
  s.swing.engaged = false;
  assert.ok(audio.event(event({ type: 'attach', turnId: 9, carryLoad: 1 }), s));
  assert.ok(output.played.at(-1).gain < faster.gain);
  game.pause();
  assert.equal(audio.event(event({ type: 'attach', turnId: 11, carryLoad: 1 }), s), false);
  assert.equal(output.played.length, 4);
});
test('slingshot grade is folded into one burst; ordinary Good and Weak turns stay quiet',async()=>{
  const {game,audio,output,event}=await rig();
  game.state.burstRemaining=.6;
  const result={turnId:1,quality:'perfect',slingshot:true,points:500,exitAngle:0,centralRatio:1};
  audio.event(event({type:'turn',result}),game.state);audio.event(event({type:'burst'}),game.state);
  audio.event(event({type:'turn',result:{...result,slingshot:false}}),game.state);
  audio.event(event({type:'turn',result:{...result,quality:'good',slingshot:false}}),game.state);
  audio.event(event({type:'turn',result:{...result,quality:'weak',slingshot:false}}),game.state);
  assert.deepEqual(output.played.map(p=>p.id),['burstPerfect','perfect']);
  audio.event(event({type:'turn',result:{...result,slingshot:false,missedOverdrive:true}}),game.state);
  assert.equal(output.played.at(-1).id,'perfect');
  assert.equal(output.played.at(-1).rate,2 ** (-2/12));
  assert.equal(output.played.at(-1).gain,output.played[1].gain);
});
test('crash suppresses earlier queued rewards and stops existing voices',async()=>{
  const {game,audio,output,event}=await rig();audio.cue('perfect');
  game.crash('roadEdge');audio.update(game.state);
  audio.event(event({type:'burst'}),game.state);audio.event(event({type:'crash',cause:'roadEdge'}),game.state);
  assert.equal(output.played[0].stopped,true);assert.deepEqual(output.played.map(p=>p.id),['perfect','crash0']);
});
test('pause, mute, background and retries cancel effects while music retains transport',async()=>{
  const {game,audio,output}=await rig();
  for(const action of ['pause','mute','background','retry']) {
    game.state.phase='playing';game.setSettings({sound:true});audio.setForeground(true);audio.update(game.state,1/30);
    audio.cue('release'); const v=output.played.at(-1);
    if(action==='pause')game.pause();
    if(action==='mute')game.setSettings({sound:false});
    if(action==='background')audio.setForeground(false);
    if(action==='retry')game.start(7);
    audio.update(game.state,1/30); assert.equal(v.stopped,true,action);
    if(action!=='retry')assert.ok([...output.loops.values()].every(v=>!v.running));
  }
  assert.equal(output.musicState.running,true);
});
test('six effects maximum, priority protection, expiry and idempotent teardown',async()=>{
  const {game,audio,output}=await rig();
  for(const cue of ['attach','release','charged'])for(let i=0;i<2;i++)audio.cue(cue);
  assert.equal(audio.diagnostics().activeEffects,6);audio.cue('crash');audio.cue('click');
  assert.equal(audio.diagnostics().activeEffects,6);assert.equal(output.played.at(-1).id,'crash0');
  for(let i=0;i<30;i++)audio.update(game.state,1/30);
  assert.equal(audio.diagnostics().activeEffects,0);audio.dispose();audio.dispose();assert.equal(output.disposed,1);
});
test('readiness wins over charge in the same frame, and stale/duplicate events are discarded',async()=>{
  const {game,audio,output,event}=await rig(nearExit());game.state.swing.releaseReady=true;
  game.state.swing.chargedTime=.35;
  audio.event(event({type:'charged',turnId:1}),game.state);
  const ready=event({type:'releaseReady',turnId:1});audio.event(ready,game.state);audio.event(ready,game.state);
  audio.event(event({type:'releaseReady',turnId:1}),game.state);
  audio.event({...event({type:'attach'}),time:-1},game.state);
  assert.deepEqual(output.played.map(p=>p.id),['releaseReady']);
});
test('each queued catch has one soft click and the actual attachment retains its own cue', async () => {
  const { game, audio, output, event } = await rig();
  const pending = { type: 'queueCatch', turnId: 1 };
  assert.equal(audio.event(event(pending), game.state), true);
  assert.equal(audio.event(event(pending), game.state), false);
  assert.equal(audio.event(event({ type: 'attach' }), game.state), true);
  assert.deepEqual(output.played.map(voice => voice.id), ['click', 'attach0']);
  assert.ok(output.played[0].gain < output.played[1].gain);
  game.start(42);
  assert.equal(audio.event(event(pending), game.state), true, 'retry resets the turn latch');
});
test('the recovered grip cue briefly ducks only the tyre bus and leaves alignment playing', async () => {
  const { game, audio, output, event } = await rig(nearExit());
  const s = game.state;
  assert.equal(audio.event(event({ type: 'closeCall' }), s), true);
  assert.equal(output.played.at(-1).id, 'tireGrip');
  assert.ok(output.buses.get('tires') < .7);
  assert.equal(output.buses.get('music'), 1);
  assert.equal(output.buses.get('engine'), 1);
  for (let i = 0; i < 18; i++) audio.update(s, 1 / 30);
  assert.ok(output.buses.get('tires') > .93);
  s.swing.releaseReady = true;
  s.swing.chargedTime = .35;
  assert.equal(audio.event(event({ type: 'releaseReady', turnId: 1 }), s), true);
  const alignment = output.played.at(-1);
  assert.equal(audio.event(event({ type: 'closeCall' }), s), true);
  assert.equal(alignment.stopped, false);
  s.settings.effectsEnabled = false;
  assert.equal(audio.event(event({ type: 'closeCall' }), s), false);
});
test('quick release stops the alignment tick before the throw, even after a same-frame regrip', async () => {
  for (const regripped of [false, true]) {
    const {game,audio,output,event}=await rig(nearExit());
    const s=game.state;
    s.swing.releaseReady=true;
    s.swing.chargedTime=.35;
    assert.equal(audio.event(event({type:'releaseReady',turnId:1}),s),true);
    const timing=output.played.at(-1);
    audio.update(s,.05);
    assert.equal(timing.stopped,false);
    s.swing.engaged=regripped;
    assert.equal(audio.event(event({type:'release',turnId:1,tension:1,canceled:false}),s),true);
    assert.ok(timing.stopped);
    assert.deepEqual(output.played.map(p=>p.id),['releaseReady','release0']);
  }
});
test('a regrip can play one new alignment cue and a lost line stops it', async () => {
  const {game,audio,output,event}=await rig(nearExit());
  const s=game.state;
  s.swing.releaseReady=true;
  s.swing.chargedTime=.35;
  const ready={type:'releaseReady',turnId:1};
  assert.equal(audio.event(event(ready),s),true);
  const first=output.played.at(-1);
  s.swing.engaged=false;
  audio.event(event({type:'release',turnId:1,tension:1,canceled:false}),s);
  assert.equal(first.stopped,true);
  s.swing.engaged=true;
  s.swing.regripReadyCue=true;
  assert.equal(audio.event(event(ready),s),false,'discard a first-pull cue queued before the regrip');
  assert.equal(audio.event(event({...ready,regrip:true}),s),true);
  const replay=output.played.at(-1);
  assert.equal(audio.event(event({...ready,regrip:true}),s),false);
  s.swing.releaseReady=false;
  audio.update(s,.05);
  assert.equal(s.swing.engaged,true);
  assert.equal(replay.stopped,true);
  assert.deepEqual(output.played.map(p=>p.id),['releaseReady','release0','releaseReady']);
});
test('catch-up audio only plays timing cues for a live held cable', async () => {
  const {game,audio,output,event}=await rig(nearExit());
  const s=game.state;
  for (const cue of ['charged','releaseReady']) {
    s.swing.engaged=false;
    assert.equal(audio.event(event({type:cue,turnId:1}),s),false);
    s.swing.engaged=true;
    assert.equal(audio.event(event({type:cue,turnId:2}),s),false);
  }
  assert.equal(output.played.length,0);
  assert.equal(audio.event(event({type:'charged',turnId:1}),s),true);
  const charge=output.played.at(-1);
  game.release(false);
  audio.update(s);
  assert.ok(charge.stopped);
  assert.equal(audio.event(s.events.at(-1),s),false);
  assert.deepEqual(output.played.map(p=>p.id),['charged']);
});
test('quiet straight, intense slip, tension and mute obey independent buses',async()=>{
  const {game,audio,output}=await rig();
  assert.equal(mixTargets(game.state,0).tireSqueal,0);
  skidTurn(game.state,{turnRate:1,lateralVelocity:7});game.state.swing.tension=1;
  const tire=tireInput(game.state); const target=mixTargets(game.state,tire.intensity,tire.stress);assert.ok(target.tireSqueal>0);assert.ok(target.tension>0);
  game.setSettings({sfxVolume:0,musicVolume:.5});audio.update(game.state,1/30);
  assert.ok(output.musicState.running);assert.equal(output.loops.get('tension').running,false);
  game.setSettings({sfxVolume:99,musicVolume:NaN});assert.equal(game.state.settings.sfxVolume,1);assert.equal(game.state.settings.musicVolume,.5);
  game.start(4);assert.equal(game.state.settings.musicVolume,.5);
});
test('failed clips and rejected browser unlock never queue effects for later',async()=>{
  const {game}=await rig();const b=backend();b.play=()=>undefined;b.unlock=async()=>{throw Error('blocked');};
  const a=new AudioController(b);a.update(game.state);a.unlock();await new Promise(r=>setImmediate(r));assert.equal(a.cue('attach'),false);
  b.unlock=async()=>{};a.unlock();await new Promise(r=>setImmediate(r));assert.equal(a.cue('attach'),false);assert.equal(a.diagnostics().activeEffects,0);
});
test('native pending seeks are invalidated on stop, reuse and disposal',async()=>{
  const players=[];const seeks=[];
  function player(){ const p={isLoaded:true,currentTime:.2,duration:2,playing:false,plays:0,released:false,
    play(){this.playing=true;this.plays++;},pause(){this.playing=false;},release(){this.released=true;},setPlaybackRate(){},
    seekTo(){return new Promise(resolve=>seeks.push(()=>{p.currentTime=0;resolve();}));},addListener(){return{remove(){}};}};players.push(p);return p; }
  const loader=makeLoader({'expo-asset':{Asset:{fromModule:source=>({uri:source,downloadAsync:async()=>{}})}},'expo-audio':{createAudioPlayer:player,setAudioModeAsync:async()=>{}}});
  const {createAudioBackend}=loader(root+'audio/audioBackend.ts');const b=createAudioBackend();await b.prepare();
  const v=b.play('attach0',.5,1,'sling');v.stop();for(const resolve of seeks.splice(0))resolve();await Promise.resolve();
  assert.equal(players.reduce((n,p)=>n+p.plays,0),0);
  const v2=b.play('release0',.5,1,'sling');b.dispose();for(const resolve of seeks.splice(0))resolve();await Promise.resolve();v2.stop();
  assert.equal(players.reduce((n,p)=>n+p.plays,0),0);assert.ok(players.every(p=>p.released));
});
test('shipped clips match provenance, formats and bounded package size',()=>{
  const crypto=require('node:crypto');const base=path.resolve(__dirname,'..');
  const sources=JSON.parse(fs.readFileSync(path.join(base,'art/audio/sources.json')));
  for(const source of Object.values(sources)) {
    const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(base,'art/audio',source.file))).digest('hex');assert.equal(hash,source.sha256);assert.ok(source.url.startsWith('https://'));
  }
  const clips=JSON.parse(fs.readFileSync(path.join(base,'art/audio/processed.json')));const assets=load(root+'audio/audioAssets.ts').AUDIO_ASSETS; assert.deepEqual(Object.keys(clips).sort(),Object.keys(assets).sort());
  let bytes=0;
  for(const clip of Object.values(clips)) {
    const data=fs.readFileSync(path.join(base,'assets/audio',clip.filename));bytes+=data.length;
    if(clip.filename.endsWith('.wav')) { assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.readUInt32LE(24),44100);assert.equal(data.readUInt16LE(22),1);assert.equal(data.readUInt16LE(34),16); }
    assert.ok(clip.peakDb<=-2);
  }
  assert.ok(bytes<10*1024*1024);
});

test('native playback rejection is isolated to its clip',async t=>{
  const originalWarn=console.warn;console.warn=()=>{};t.after(()=>console.warn=originalWarn);
  const loader=makeLoader({'expo-asset':{Asset:{fromModule:source=>({uri:source,downloadAsync:async()=>{}})}},'expo-audio':{
    setAudioModeAsync:async()=>{},createAudioPlayer:source=>({isLoaded:true,currentTime:0,duration:5,play(){if(source.uri==='attach0.wav')throw Error('device rejected playback');},pause(){},release(){},setPlaybackRate(){},seekTo:async()=>{},addListener(){return{remove(){}};}})}});
  const b=loader(root+'audio/audioBackend.ts').createAudioBackend();await b.prepare();
  assert.doesNotThrow(()=>b.play('attach0',.5,1,'sling'));assert.equal(b.diagnostics().failed,1);
  assert.equal(b.play('attach0',.5,1,'sling'),undefined);assert.ok(b.play('release0',.5,1,'sling'));b.dispose();
});

test('ordinary and linked launch sounds stop immediately when a regrab ends the boost',async()=>{
  for (const linked of [false, true]) {
    const {game,audio,output,event}=await rig();game.state.burstRemaining=.6;
    audio.event(event({type:'burst',linked}),game.state);
    assert.equal(output.played.at(-1).id,linked ? 'linkedLaunch' : 'burst');
    game.state.burstRemaining=0;audio.update(game.state,1/30);assert.ok(output.played.at(-1).stopped);
    assert.equal(audio.event(event({type:'burst',linked}),game.state),false);
  }
});
test('native late seeks are discarded and only the newest request can start', async t=>{
  const oldNow=Date.now;let now=1000;Date.now=()=>now;t.after(()=>Date.now=oldNow);
  const players=[],seeks=[];
  const loader=makeLoader({'expo-asset':{Asset:{fromModule:source=>({uri:source,downloadAsync:async()=>{}})}},'expo-audio':{
    setAudioModeAsync:async()=>{},createAudioPlayer:()=>{const p={isLoaded:true,currentTime:.2,duration:5,plays:0,
      play(){this.plays++;},pause(){},release(){},setPlaybackRate(){},seekTo(){return new Promise(resolve=>seeks.push(()=>{p.currentTime=0;resolve();}));},addListener(){return{remove(){}};}};players.push(p);return p;}}});
  const b=loader(root+'audio/audioBackend.ts').createAudioBackend();await b.prepare();
  b.play('attach0',.5,1,'sling');now+=100;seeks.shift()();await Promise.resolve();await Promise.resolve();
  assert.equal(players.reduce((n,p)=>n+p.plays,0),0);
  for(const resolve of seeks.splice(0))resolve();await Promise.resolve();await Promise.resolve();
  b.play('release0',.5,1,'sling');b.play('release0',.5,1,'sling');
  const pending=seeks.splice(0);pending[1]();await Promise.resolve();pending[0]();await Promise.resolve();
  assert.equal(players.reduce((n,p)=>n+p.plays,0),1);b.dispose();
});

function advanceAudio(audio,state,seconds,fps=60){for(let i=0;i<Math.round(seconds*fps);i++)audio.update(state,1/fps);}
// Audio fixtures need real road context: an active anchor also covers straight
// approach/exit zones, so scalar turn/slip values alone do not identify a skid.
function skidTurn(state,{speed=state.speed,turnRate=.4,lateralVelocity=.01,direction=1,turnId=1}={}) {
  const straight=createStraight({x:0,z:0},0,32,turnId-1);
  const arc=createArc(straight.end,0,36,.8,direction,turnId,32);
  const pose=segmentPose(arc,14.4),heading=pose.heading+Math.asin(lateralVelocity/speed);
  Object.assign(state,{segments:[straight,arc,createStraight(arc.end,arc.endHeading,100,turnId+1,60.8)],
    currentSegmentIndex:1,activeArcIndex:1,nextArcIndex:1,carX:pose.x,carZ:pose.z,pathS:46.4,
    roadHeading:pose.heading,heading,inputHeld:true,speed,turnRate,lateralVelocity,
    velX:Math.cos(heading)*speed,velZ:Math.sin(heading)*speed});
  state.swing={...emptySwing(),engaged:true,anchorIndex:1,turnId,tension:.9,cornerProgress:.5};
}
function hardSkid(state){skidTurn(state,{speed:30,turnRate:.8,lateralVelocity:6});}
function assertTiresStopped(audio,output) {
  assert.equal(audio.diagnostics().tireState,'rolling');
  for(const id of ['tireScrub','tireSqueal']) {
    assert.equal(output.loops.get(id).gain,0,id);
    assert.equal(output.loops.get(id).running,false,id);
  }
  assert.ok(output.played.filter(v=>['tireBite','tireGrip'].includes(v.id)).every(v=>v.stopped));
}
test('ordinary opening bends have audible scrub while tiny corrections stay quiet at every frame rate',async()=>{
  for(const fps of [30,60,120]){
    const {game,audio,output}=await rig();
    skidTurn(game.state,{speed:16,turnRate:.07,lateralVelocity:.03});advanceAudio(audio,game.state,.5,fps);
    assert.equal(audio.diagnostics().tireState,'rolling');assert.equal(output.loops.get('tireScrub').gain,0);
    assert.equal(output.played.filter(v=>v.id==='tireBite').length,0);
    // Actual opening bends sit around 0.10 intensity, well below the old 0.20 entry gate.
    Object.assign(game.state,{turnRate:.4,lateralVelocity:.01});advanceAudio(audio,game.state,.5,fps);
    assert.equal(audio.diagnostics().tireState,'scrub');assert.ok(output.loops.get('tireScrub').gain>.12);
    assert.equal(output.loops.get('tireSqueal').gain,0);assert.equal(output.played.filter(v=>v.id==='tireBite').length,1);
    Object.assign(game.state,{turnRate:0,lateralVelocity:0});advanceAudio(audio,game.state,.4,fps);
    assert.equal(output.loops.get('tireScrub').gain,0);assert.equal(output.played.filter(v=>v.id==='tireGrip').length,0);
    audio.dispose();
  }
});
test('one rubber bite per skid, sustained stress squeals, and hard recovery earns one grip chirp',async()=>{
  const {game,audio,output}=await rig();hardSkid(game.state);advanceAudio(audio,game.state,1);
  assert.equal(audio.diagnostics().tireState,'scrub');assert.equal(output.played.filter(v=>v.id==='tireBite').length,1);
  assert.ok(output.loops.get('tireScrub').gain>0);assert.ok(output.loops.get('tireSqueal').gain>0);
  Object.assign(game.state,{turnRate:0,lateralVelocity:0});advanceAudio(audio,game.state,.3);
  assert.equal(audio.diagnostics().tireState,'rolling');assert.equal(output.played.filter(v=>v.id==='tireGrip').length,1);
  advanceAudio(audio,game.state,.5);assert.ok(output.loops.get('tireScrub').gain<.004);
});
test('small corrections and threshold flutter do not create repeated tire attacks',async()=>{
  const {game,audio,output}=await rig();
  skidTurn(game.state,{turnRate:0,lateralVelocity:0});
  for(let i=0;i<120;i++){game.state.lateralVelocity=(i%2?.18:.21)*10;audio.update(game.state,1/60);}
  assert.ok(output.played.filter(v=>v.id==='tireBite').length<=1);
  assert.equal(output.played.filter(v=>v.id==='tireGrip').length,0);
  assert.equal(output.loops.get('tireSqueal').gain,0);
});
test('release stops skid loops and tire attacks immediately despite cached turning and lateral motion',async()=>{
  for(const fps of [30,60,120]) {
    const {game,audio,output}=await rig();hardSkid(game.state);
    // Release while the short entry bite is still sounding, before a physics
    // step can clear the previous turn rate or road-relative lateral velocity.
    advanceAudio(audio,game.state,.1,fps);
    assert.ok(output.loops.get('tireScrub').running);
    assert.ok(output.played.some(v=>v.id==='tireBite'&&!v.stopped));
    game.release();audio.update(game.state,0);
    assert.equal(game.state.currentSegmentIndex,1);assert.ok(game.state.turnRate>0);
    assert.ok(game.state.lateralVelocity>0);assertTiresStopped(audio,output);
    advanceAudio(audio,game.state,1,fps);assertTiresStopped(audio,output);
    assert.equal(output.played.filter(v=>v.id==='tireGrip').length,0);
    // A later latched turn has a fresh entry; it does not revive the old voice.
    const oldBite=output.played.find(v=>v.id==='tireBite');
    skidTurn(game.state,{speed:30,turnRate:-.8,lateralVelocity:-6,direction:-1,turnId:3});
    advanceAudio(audio,game.state,.15,fps);
    assert.ok(output.loops.get('tireScrub').running);
    assert.equal(output.played.filter(v=>v.id==='tireBite').length,2);assert.ok(oldBite.stopped);
    audio.dispose();
  }
});
test('the first straight snapshot stops skidding even while holding the previous anchor',async()=>{
  for(const fps of [30,60,120]) {
    const game=nearExit(.995);game.state.turnRate=.4;game.state.lateralVelocity=2;
    const {audio,output}=await rig(game);advanceAudio(audio,game.state,.2,fps);
    assert.ok(output.loops.get('tireScrub').running);
    for(let frames=0;game.state.currentSegmentIndex===1&&frames<10;frames++)game.advance(1/fps);
    assert.equal(game.state.phase,'playing');assert.equal(game.state.currentSegmentIndex,2);
    assert.equal(game.state.swing.engaged,true);assert.equal(game.state.activeArcIndex,1);
    audio.update(game.state,0);assertTiresStopped(audio,output);
    assert.ok(Math.abs(game.state.lateralVelocity)>0);
    advanceAudio(audio,game.state,1,fps);assertTiresStopped(audio,output);
    assert.equal(output.played.filter(v=>v.id==='tireBite').length,1);
    assert.equal(output.played.filter(v=>v.id==='tireGrip').length,0);audio.dispose();
  }
});
test('straight approach anchors and unlatched arcs cannot start a skid from road-relative motion',async()=>{
  for(const scenario of ['approach','unlatched arc','straight exit']) {
    const {game,audio,output}=await rig();hardSkid(game.state);
    if(scenario==='unlatched arc')game.release();
    else {
      const index=scenario==='approach'?0:2;
      const segment=game.state.segments[index],local=scenario==='approach'?30:2;
      const pose=segmentPose(segment,local),heading=pose.heading+Math.asin(game.state.lateralVelocity/game.state.speed);
      Object.assign(game.state,{currentSegmentIndex:index,carX:pose.x,carZ:pose.z,
        roadHeading:pose.heading,pathS:segment.startS+local,heading,
        velX:Math.cos(heading)*game.state.speed,velZ:Math.sin(heading)*game.state.speed});
      game.state.swing.cornerProgress=index===0?0:1;
    }
    advanceAudio(audio,game.state,1);assertTiresStopped(audio,output);
    assert.equal(output.played.filter(v=>['tireBite','tireGrip'].includes(v.id)).length,0,scenario);
    audio.dispose();
  }
});
test('release cancels a grip recovery chirp instead of carrying it outside the skid turn',async()=>{
  const {game,audio,output}=await rig();hardSkid(game.state);advanceAudio(audio,game.state,1);
  Object.assign(game.state,{turnRate:0,lateralVelocity:0});audio.update(game.state,1/60);
  const grip=output.played.find(v=>v.id==='tireGrip');assert.ok(grip&&!grip.stopped);
  game.release();audio.update(game.state,0);assertTiresStopped(audio,output);assert.ok(grip.stopped);
});
test('a crash after release does not revive the skid that already ended',async()=>{
  const {game,audio,output,event}=await rig();hardSkid(game.state);advanceAudio(audio,game.state,1);
  game.release();audio.update(game.state,0);assertTiresStopped(audio,output);
  game.crash('roadEdge');audio.event(event({type:'crash',cause:'roadEdge'}),game.state);
  assertTiresStopped(audio,output);advanceAudio(audio,game.state,.3);assertTiresStopped(audio,output);
});
test('continuous skid duck lasts beyond cue expiry and releases without changing master level',async()=>{
  const {game,audio,output}=await rig();const master=output.masterGain;hardSkid(game.state);advanceAudio(audio,game.state,3);
  assert.ok(output.buses.get('music')<.42);assert.ok(output.buses.get('engine')<.68);
  assert.equal(output.masterGain,master);assert.equal(output.loops.get('ambience').gain,0);
  Object.assign(game.state,{turnRate:0,lateralVelocity:0});advanceAudio(audio,game.state,2);
  assert.ok(output.buses.get('music')>.98);assert.equal(output.masterGain,master);
});
test('strongest group reduction wins and readiness attenuation precedes its attack',async()=>{
  const {game,audio,output}=await rig();hardSkid(game.state);advanceAudio(audio,game.state,2);
  const prior=output.buses.get('music');output.calls.length=0;audio.cue('releaseReady');
  assert.ok(Math.abs(output.buses.get('music')-prior)<.005);
  assert.ok(output.buses.get('tires')<=10**(-4/20)+.001);
  const firstPlay=output.calls.findIndex(c=>c.type==='play');assert.ok(firstPlay>0);
  assert.ok(output.calls.slice(0,firstPlay).some(c=>c.type==='bus'&&c.id==='tires'&&c.gain<1));
});
test('charge briefly clears tire scrub without dipping the rest of the mix',async()=>{
  const {game,audio,output,event}=await rig();hardSkid(game.state);advanceAudio(audio,game.state,2);
  const music=output.buses.get('music'), engine=output.buses.get('engine');
  assert.equal(audio.event(event({type:'charged',turnId:1}),game.state),true);
  assert.ok(output.buses.get('tires')<.49);
  assert.ok(Math.abs(output.buses.get('music')-music)<1e-8);
  assert.ok(Math.abs(output.buses.get('engine')-engine)<1e-8);
  advanceAudio(audio,game.state,.7);
  assert.ok(output.buses.get('tires')>.93);
});
test('crash carries the skid forward, cancels sling, and recovers music without a cut',async()=>{
  const {game,audio,output,event}=await rig();hardSkid(game.state);advanceAudio(audio,game.state,2);
  const musicBefore=output.buses.get('music'),tiresBefore=output.loops.get('tireScrub').gain;
  audio.cue('releaseReady');game.crash('roadEdge');audio.update(game.state);
  audio.event(event({type:'crash',cause:'roadEdge'}),game.state);
  assert.equal(output.loops.get('tension').running,false);assert.equal(output.loops.get('tireScrub').gain,tiresBefore);
  assert.ok(output.musicState.running);assert.ok(output.buses.get('music')>=musicBefore-.01);
  advanceAudio(audio,game.state,.3);assert.equal(output.loops.get('tireScrub').running,false);
  advanceAudio(audio,game.state,1);assert.ok(output.buses.get('music')>.92);
  assert.equal(output.played.filter(v=>v.id==='tireBite').length,1);
});
test('quiet collision uses only a gentle contextual music dip',async()=>{
  const {game,audio,output,event}=await rig();advanceAudio(audio,game.state,1);game.crash('roadEdge');
  audio.event(event({type:'crash',cause:'roadEdge'}),game.state);
  assert.ok(output.buses.get('music')>.95);assert.ok(output.musicState.running);
});
test('tempo follows sustained pace, ignores bursts, and obeys smoothing and rate limit',async()=>{
  const {game,audio,output}=await rig();assert.equal(output.musicState.bpm,110);
  game.state.speed=38;game.state.burstRemaining=.6;advanceAudio(audio,game.state,1);assert.equal(output.musicState.bpm,110);
  game.state.paceSpeed=32;let last=output.musicState.bpm;
  for(let i=0;i<120;i++){audio.update(game.state,1/60);assert.ok(output.musicState.bpm-last<=2/60+1e-9);last=output.musicState.bpm;}
  assert.ok(last<=114.001);advanceAudio(audio,game.state,18);assert.ok(output.musicState.bpm>123.98);assert.ok(output.musicState.bpm<=124);
  const fast=output.musicState.bpm;game.crash('roadEdge');advanceAudio(audio,game.state,.5);assert.equal(output.musicState.bpm,fast);
  game.state.phase='paused';advanceAudio(audio,game.state,1);assert.equal(output.musicState.bpm,fast);assert.equal(output.musicState.running,false);
  game.state.phase='gameOver';advanceAudio(audio,game.state,1);assert.ok(output.musicState.bpm<fast);assert.ok(output.musicState.bpm>=fast-2.001);
  game.start(7);audio.update(game.state,1/60);assert.ok(output.musicState.bpm>119);assert.ok(output.musicState.running);
});
test('the engine surges with earned acceleration while the music stays at the driving tempo', async () => {
  const { game, audio, output } = await rig();
  const s = game.state;
  const engineRate = () => output.loops.get('engineLow').rate;
  const initial = engineRate(), bpm = output.musicState.bpm;
  s.burstRemaining = 1;
  audio.update(s, 1/60);
  assert.equal(engineRate(), initial, 'armed burst before acceleration');
  s.speed = s.paceSpeed * 1.26;
  const rates = [];
  for (let i = 0; i < 12; i++) { audio.update(s, 1/60); rates.push(engineRate()); }
  assert.ok(rates[0] < rates.at(-1));
  assert.ok(rates.at(-1) - initial > .095 && rates.at(-1) - initial < .14);
  assert.equal(output.musicState.bpm, bpm);
  s.speed = s.paceSpeed;
  s.burstRemaining = 0;
  audio.update(s, 1/60);
  assert.ok(engineRate() > initial && engineRate() < rates.at(-1));
  advanceAudio(audio, s, 1);
  assert.ok(Math.abs(engineRate() - initial) < .001);
  game.start(7);
  audio.update(game.state, 1/60);
  assert.equal(engineRate(), initial);
});
test('tire envelope and music progression agree at 30, 60 and 120 rendered FPS',async()=>{
  const measurements=[];
  for(const fps of [30,60,120]){
    const {game,audio,output}=await rig();hardSkid(game.state);game.state.paceSpeed=32;
    advanceAudio(audio,game.state,2,fps);
    const held={bpm:output.musicState.bpm,music:output.buses.get('music'),scrub:output.loops.get('tireScrub').gain};
    Object.assign(game.state,{turnRate:0,lateralVelocity:0});advanceAudio(audio,game.state,.5,fps);
    measurements.push({held,recovered:output.loops.get('tireScrub').gain,cues:output.played.map(v=>v.id)});
  }
  for(const result of measurements){assert.deepEqual(result.cues,['tireBite','tireGrip']);for(const key of ['bpm','music','scrub'])assert.ok(Math.abs(result.held[key]-measurements[0].held[key])<.01);assert.ok(Math.abs(result.recovered-measurements[0].recovered)<.004);}
});
test('repeated mechanical attacks are bounded without pumping the full mix',async()=>{
  const {audio,output}=await rig();const master=output.masterGain;
  for(let i=0;i<20;i++)audio.cue('attach');
  assert.equal(audio.diagnostics().activeEffects,2);assert.equal(output.played.filter(v=>!v.stopped).length,2);
  assert.equal(output.masterGain,master);
});

test('effects and music switches mute independently without losing their saved volumes', async () => {
  const { game, audio, output } = await rig();
  game.state.settings.effectsEnabled = false; audio.update(game.state, .1);
  assert.equal(audio.cue('attach'), false); assert.ok([...output.loops.values()].every(v => !v.running && v.gain === 0));
  assert.equal(output.musicState.running, true); assert.equal(game.state.settings.sfxVolume, .8);
  game.state.settings.effectsEnabled = true; game.state.settings.musicEnabled = false; audio.update(game.state, .1);
  assert.equal(audio.cue('attach'), true); assert.equal(output.musicState.running, false); assert.equal(output.musicState.gain, 0);
  assert.equal(game.state.settings.musicVolume, .35);
});

test('chain accent pitch rises to a cap and resets, while timing cues keep a stable pitch', async () => {
  const { game, audio, output } = await rig();
  const rates = [];
  for (const combo of [1, 2, 5, 20, 0]) {
    game.state.combo = combo; audio.update(game.state, .25); audio.cue('perfect'); rates.push(output.played.at(-1).rate);
  }
  assert.equal(rates[0], 1); assert.ok(rates[1] > 1); assert.equal(rates[2], rates[3]); assert.equal(rates[4], 1);
  for (const combo of [1, 8]) {
    game.state.combo = combo; audio.update(game.state, .25); audio.cue('releaseReady'); assert.equal(output.played.at(-1).rate, 1);
  }
});

test('new recorded reward cues respect mute, voice limits, and retry cancellation', async () => {
  const { game, audio, output } = await rig();
  for (let i=0;i<20;i++) for (const cue of ['closeCall','personalBest','chapter','results']) audio.cue(cue);
  assert.ok(audio.diagnostics().activeEffects <= 6);
  game.start(7); audio.update(game.state); assert.ok(output.played.every(v => v.stopped));
  game.state.settings.sound = false; audio.update(game.state);
  assert.equal(audio.cue('chapter'), false); assert.equal(audio.cue('personalBest'), false);
});

test('Overdrive layers its recorded launch accent and drops stale events on retry', async () => {
  const {game,audio,output,event}=await rig();
  game.state.burstRemaining=1;
  const surge=event({type:'overdrive'});
  assert.equal(audio.event(surge,game.state),true);
  assert.deepEqual(output.played.map(voice=>voice.id),['burstPerfect','go']);
  game.start(7);
  audio.update(game.state);
  assert.ok(output.played.every(voice=>voice.stopped));
  assert.equal(audio.event(surge,game.state),false);
});

test('rebuilding Overdrive plays its own recorded accent in the regular voice budget', async () => {
  const { game, audio, output, event } = await rig();
  game.state.burstRemaining = 1;
  assert.ok(audio.event(event({ type: 'overdrive', comeback: true }), game.state));
  assert.deepEqual(output.played.map(voice => [voice.id, voice.rate]), [
    ['burstPerfect', 2 ** (4 / 12)], ['perfect', 2 ** (3 / 12)],
  ]);
  game.pause();
  audio.update(game.state);
  assert.ok(output.played.every(voice => voice.stopped));
  assert.equal(audio.event(event({ type: 'overdrive', comeback: true }), game.state), false);
});

test('Triple Link plays one distinct launch voice and follows pause, mute and burst cancellation', async () => {
  const { game, audio, output, event } = await rig();
  const play = () => audio.event(event({ type: 'overdrive', tripleLink: true }), game.state);
  assert.equal(play(), false, 'an expired burst cannot play its reward');
  game.state.burstRemaining = 1.8;
  assert.ok(play());
  assert.deepEqual(output.played.map(({ id, rate, bus }) => [id, rate, bus]), [['tripleLink', 2 ** (4 / 12), 'sling']]);
  const onset = output.calls.findIndex(c => c.type === 'play' && c.id === 'tripleLink');
  assert.ok(output.calls.slice(0, onset).some(c => c.type === 'bus' && c.id === 'tires' && c.gain < .5));

  game.state.burstRemaining = 0; audio.update(game.state, 1 / 30);
  assert.ok(output.played.at(-1).stopped);
  game.state.burstRemaining = 1.8;
  assert.ok(play());
  game.pause(); audio.update(game.state);
  assert.ok(output.played.at(-1).stopped);
  assert.equal(play(), false);

  game.start(7); game.setSettings({ effectsEnabled: false }); game.state.burstRemaining = 1.8;
  assert.equal(play(), false);
});

test('the earned Gold Line uses a higher recorded accent during Overdrive', async () => {
  const { game, audio, output, event } = await rig();
  const award = { type: 'goldLine', turnId: 47, segmentId: 48, points: 800 };
  assert.ok(audio.event(event({ ...award, overdrive: false }), game.state));
  assert.ok(audio.event(event({ ...award, overdrive: true }), game.state));
  assert.deepEqual(output.played.map(voice => [voice.id, voice.rate]), [['go', 1], ['go', 2 ** (2 / 12)]]);
  assert.equal(output.played[0].gain, output.played[1].gain);
  const near = { type: 'goldNearMiss', segmentId: 48, lateral: -.2 };
  assert.ok(audio.event(event(near), game.state));
  assert.equal(output.played.at(-1).id, 'tireGrip');
  assert.ok(output.played.at(-1).gain < output.played[0].gain);
  game.state.settings.effectsEnabled = false;
  assert.equal(audio.event(event({ ...award, overdrive: true }), game.state), false);
  assert.equal(audio.event(event(near), game.state), false);
});

test('launch pitches climb with the streak at max multiplier and the centred launch is louder', async () => {
  const { game, audio, output, event } = await rig();
  const s = game.state;
  s.combo = 8;
  s.burstRemaining = 1;
  audio.event(event({ type: 'turn', result: { quality: 'perfect', slingshot: true } }), s);
  assert.equal(audio.event(event({ type: 'burst', launchStep: 1, precision: 0 }), s), true);
  assert.equal(audio.event(event({ type: 'burst', launchStep: 2, precision: 1 }), s), true);
  assert.equal(audio.event(event({ type: 'overdrive' }), s), true);
  const [first, second, overdrive, lift] = output.played;
  assert.equal(first.rate, 1);
  assert.equal(second.rate, 2 ** (2 / 12));
  assert.equal(overdrive.rate, 2 ** (4 / 12));
  assert.ok(first.gain < second.gain && second.gain < overdrive.gain);
  assert.equal(lift.id, 'go');

  for (let i = 0; i < 3; i++) audio.update(s, .25);
  const beforeExtension = output.played.length;
  assert.equal(audio.event(event({ type: 'overdrive', extended: true }), s), true);
  assert.deepEqual(output.played.slice(beforeExtension).map(({ id }) => id), ['burstPerfect']);
  assert.equal(output.played.at(-1).rate, overdrive.rate);
  const beforeLink = output.played.length;
  assert.equal(audio.event(event({ type: 'burst', linked: true, launchStep: 2 }), s), true);
  assert.deepEqual(output.played.slice(beforeLink).map(({ id, rate }) => [id, rate]), [['linkedLaunch', second.rate]],
    'the Linked Launch uses one recorded voice and keeps the second-step pitch');

  const beforeRecovery = output.played.length;
  assert.equal(audio.event(event({ type: 'burst', recovered: true, launchStep: 2, precision: .25 }), s), true);
  assert.deepEqual(output.played.slice(beforeRecovery).map(({ id, rate, gain }) => [id, rate, gain]),
    [['burstPerfect', second.rate, second.gain]]);

  audio.event(event({ type: 'turn', result: { quality: 'good', slingshot: false } }), s);
  assert.equal(audio.event(event({ type: 'burst', launchStep: 1, precision: 0 }), s), true);
  assert.equal(output.played.at(-1).rate, first.rate);
});
