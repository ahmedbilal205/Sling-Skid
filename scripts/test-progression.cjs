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
const load = makeLoader(), root = 'components/sling-skid/';
const { GameEngine, emptySwing } = load(root + 'store/gameEngine.ts');
const { emptyEdgeRecovery, advanceEdgeRecovery, cancelEdgeRecovery } = load(root + 'store/edgeRecovery.ts');
const { defaultProfile, parseProfile, activeChapter, chapterComplete } = load(root + 'profile/profile.ts');
const { ProgressService } = load(root + 'profile/ProgressService.ts');
const { ProfilePersistence } = load(root + 'profile/ProfilePersistence.ts');
const road = load(root + 'track/trackGenerator.ts'), math = load(root + 'track/roadMath.ts');
const { selectDrivingFeedback, selectProgressNotice } = load(root + 'ui/feedbackPolicy.ts');
function controller(game) {
  const s = game.state, arc = s.segments[s.activeArcIndex];
  if (!arc || arc.type !== 'arc' || s.pathS < arc.startS) { game.release(); return; }
  if (s.mode === 'practice' && s.practice.lessonId === 2 && (s.swing.releaseCandidate || s.swing.releaseReady)) { game.release(); return; }
  const exit = s.segments[s.activeArcIndex + 1];
  const target = arc.endHeading - Math.atan2(s.lateralOffset, exit?.type === 'straight' ? exit.length : 30);
  if (math.normalizeAngle(target - s.heading) * arc.direction > s.speed / arc.radius / 120) game.hold(); else game.release();
}
function edgeFixture(offset = 0) {
  const game = new GameEngine(); game.start(42);
  const a = road.createStraight({ x: 0, z: 0 }, 0, 32), b = road.createArc(a.end, 0, 44, 1, 1, 1, 32);
  game.state.segments = [a, b, road.createStraight(b.end, b.endHeading, 100, 2, 76)];
  const p = math.segmentPose(b, 20), s = game.state;
  Object.assign(s, { currentSegmentIndex: 1, activeArcIndex: 1, nextArcIndex: 1, carX: p.x - Math.sin(p.heading) * offset,
    carZ: p.z + Math.cos(p.heading) * offset, heading: p.heading, pathS: 52, inputHeld: true });
  s.swing = { ...emptySwing(), engaged: true, anchorIndex: 1, turnId: 1, tension: 1, turnTime: 1, centralTime: 1 };
  return game;
}

test('road clearance uses the same neighboring-road union as collision at joins and edges', () => {
  const segments = road.generateInitialTrack(42);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    for (const d of [0, .01, math.segmentLength(seg) / 2, math.segmentLength(seg)]) for (const offset of [-4.01, -4, -3.75, 0, 3.75, 4, 4.01]) {
      const p = math.segmentPose(seg, d), point = { x: p.x - Math.sin(p.heading) * offset, z: p.z + Math.cos(p.heading) * offset };
      assert.equal(math.isOnRoad(point, segments, i, 4), math.roadClearance(point, segments, i, 4) >= -1e-6);
    }
  }
  const join = segments[1].start;
  assert.ok(math.roadClearance(join, segments, 1, 4) > 3.99);
});

test('edge recovery requires sustained positive clearance, then safe recovery; rewards once per bend', () => {
  const e = emptyEdgeRecovery();
  for (let i = 0; i < 5; i++) assert.equal(advanceEdgeRecovery(e, 3, .2, 1/60), null);
  assert.equal(e.armed, false);
  advanceEdgeRecovery(e, 3, .25, 1/60); assert.equal(e.skimTime, 0);
  for (let i = 0; i < 6; i++) advanceEdgeRecovery(e, 3, .2, 1/60);
  assert.equal(e.armed, true);
  for (let i = 0; i < 11; i++) assert.equal(advanceEdgeRecovery(e, null, .75, 1/60), null);
  assert.equal(advanceEdgeRecovery(e, null, .75, 1/60), 3);
  for (let i = 0; i < 100; i++) assert.equal(advanceEdgeRecovery(e, 3, i < 30 ? .1 : 1, 1/60), null);
  for (let i = 0; i < 6; i++) advanceEdgeRecovery(e, 5, .2, 1/60);
  cancelEdgeRecovery(e); assert.equal(e.armed, false);
  for (let i = 0; i < 20; i++) assert.equal(advanceEdgeRecovery(e, 5, 1, 1/60), null);
});

test('collision beats pending edge rewards; a safe recovery adds a flat 20 without changing grade or chain', () => {
  const safe = edgeFixture(); safe.state.edgeRecovery = { ...emptyEdgeRecovery(1), armed: true, recoveryTime: 11/60 };
  safe.state.combo = 6; safe.state.multiplier = 7;
  safe.step();
  assert.equal(safe.state.closeCalls, 1); assert.equal(safe.state.combo, 6); assert.equal(safe.state.multiplier, 7);
  assert.equal(safe.state.lastTurn, null);
  assert.ok(Math.abs(safe.state.score - safe.state.distance - 20) < 1e-8);
  assert.deepEqual(safe.state.events.filter(e => e.type === 'closeCall').map(e => [e.turnId, e.points]), [[1, 20]]);
  const crashed = edgeFixture(4); crashed.state.edgeRecovery = { ...emptyEdgeRecovery(1), armed: true, recoveryTime: 11/60 };
  crashed.step(); assert.equal(crashed.state.phase, 'crashing'); assert.equal(crashed.state.score, 0); assert.equal(crashed.state.closeCalls, 0);
  const paused = edgeFixture(); paused.state.inputHeld = false; paused.state.edgeRecovery.armed = true;
  paused.pause(); assert.equal(paused.state.edgeRecovery.armed, false);
});

test('six-bend breathers remain deterministic after pruning and preserve normal approach minima', () => {
  for (let seed = 0; seed < 100; seed++) {
    const course = road.extendTrack(road.generateInitialTrack(seed), 100, 0, seed);
    const relief = course.filter((s, i) => s.type === 'straight' && course[i-1]?.type === 'arc' && s.bendCount % 6 === 0);
    assert.ok(relief.length >= 8);
    for (const s of relief) assert.ok(s.length >= road.minimumApproachLength(s.startS, 2));
    const tail = course.slice(-5);
    assert.deepEqual(road.generateNextSegment(tail, 0, seed), road.generateNextSegment(course, 0, seed));
  }
});

test('each practice lesson can be completed with actual hold/release inputs at 30, 60 and 120 FPS', () => {
  for (const lesson of [0, 1, 2]) for (const fps of [30, 60, 120]) {
    const game = new GameEngine(); game.startPractice(lesson);
    for (let f = 0; f < fps * 35 && game.state.phase === 'playing'; f++) { controller(game); game.advance(1/fps); }
    assert.equal(game.state.phase, 'practiceComplete', `lesson ${lesson}, ${fps} FPS: ${game.state.crashCause}`);
    assert.equal(game.state.practice.completed, true, `lesson ${lesson}, ${fps} FPS: ${JSON.stringify(game.state.practice)}`);
    assert.equal(game.state.paceSpeed, 14); assert.equal(game.state.segments.length, 5);
    assert.equal(game.state.events.filter(e => e.type === 'practiceComplete').length, 1);
    const snapshot = JSON.stringify(game.state); game.advance(1); assert.equal(JSON.stringify(game.state), snapshot);
    game.startPractice(lesson); assert.equal(game.state.score, 0); assert.equal(game.state.turnsCompleted, 0);
    game.start(42); assert.equal(game.state.mode, 'endless'); assert.equal(game.state.settings.exitGuide, false);
  }
});

test('practice has strict crashes and does not award completion when its objective was missed', () => {
  const game = new GameEngine(); game.startPractice(0);
  for (let i = 0; i < 1000 && game.state.phase === 'playing'; i++) game.step();
  assert.equal(game.state.phase, 'crashing');
  game.startPractice(1);
  const last = game.state.segments.at(-1), p = math.segmentPose(last, 14);
  Object.assign(game.state, { currentSegmentIndex: 4, carX: p.x, carZ: p.z, heading: p.heading, pathS: last.startS + 14 });
  game.step(); assert.equal(game.state.phase, 'practiceComplete'); assert.equal(game.state.practice.completed, false);
});

test('profile progress commits authoritative deltas exactly once through crashes, repeated observation and retries', () => {
  const service = new ProgressService(); service.hydrate(null);
  const game = new GameEngine(); game.start(7); service.observe(game.state);
  Object.assign(game.state, { turnsCompleted: 4, goodTurns: 1, perfectTurns: 3, slingshots: 1, combo: 4, bestCombo: 4, distance: 480, score: 2600 });
  game.state.events = []; service.observe(game.state);
  game.crash('roadEdge'); service.observe(game.state); service.observe(game.state, true);
  assert.deepEqual(service.profile.lifetime, { turns: 4, perfect: 3, slingshots: 1 });
  assert.equal(service.profile.best.score, 2600);
  game.start(7); service.observe(game.state); assert.equal(service.previousBest, 2600);
  Object.assign(game.state, { turnsCompleted: 1, perfectTurns: 1, combo: 1, bestCombo: 1, score: 100 });
  service.observe(game.state, true); service.observe(game.state, true);
  assert.equal(service.profile.lifetime.turns, 5); assert.equal(service.profile.best.score, 2600);
});

test('practice checkpoints persist without contributing to records, lifetime totals or mastery', () => {
  const service = new ProgressService(); service.hydrate(null);
  const game = new GameEngine(); game.startPractice(1);
  Object.assign(game.state, { phase: 'practiceComplete', turnsCompleted: 2, perfectTurns: 2, score: 900, slingshots: 2 });
  game.state.practice.completed = true; service.observe(game.state); service.observe(game.state, true);
  assert.deepEqual(service.profile.practiceCompleted, [false, true, false]);
  assert.deepEqual(service.profile.best, defaultProfile().best); assert.deepEqual(service.profile.lifetime, defaultProfile().lifetime);
  assert.deepEqual(service.profile.chapters, defaultProfile().chapters);
});

test('chapters activate in order, unlock automatically, and single-run perfect objectives never sum separate runs', () => {
  const service = new ProgressService(); service.hydrate(null);
  const game = new GameEngine(); game.start(7); service.observe(game.state);
  Object.assign(game.state, { turnsCompleted: 5, perfectTurns: 5, combo: 5, bestCombo: 5, distance: 500 }); service.observe(game.state);
  assert.equal(chapterComplete(service.profile, 0), true); assert.equal(activeChapter(service.profile), 1);
  assert.deepEqual(service.profile.chapters[1], [0,0,0]); service.equip('vehicleAccent', 'meadow'); assert.equal(service.profile.vehicleAccent, 'meadow');
  service.equip('vehicleAccent', 'sunset'); assert.equal(service.profile.vehicleAccent, 'meadow');
  Object.assign(game.state, { turnsCompleted: 15, perfectTurns: 15, combo: 15, bestCombo: 15, slingshots: 1 }); service.observe(game.state);
  assert.equal(activeChapter(service.profile), 2);
  Object.assign(game.state, { turnsCompleted: 27, perfectTurns: 27, combo: 27, bestCombo: 27, slingshots: 3 }); service.observe(game.state, true);
  assert.deepEqual(service.profile.chapters[2], [20, 8, 2]);
  const saved = structuredClone(service.profile); saved.chapters[2] = [0, 0, 0];
  const isolated = new ProgressService(); isolated.hydrate(saved);
  for (let run = 0; run < 2; run++) {
    game.start(42); isolated.observe(game.state);
    Object.assign(game.state, { turnsCompleted: 12, perfectTurns: 12, combo: 12, bestCombo: 12, slingshots: 3 });
    isolated.observe(game.state, true);
  }
  assert.deepEqual(isolated.profile.chapters[2], [12, 8, 5]);
  game.start(42); service.observe(game.state);
  Object.assign(game.state, { turnsCompleted: 12, perfectTurns: 12, combo: 12, bestCombo: 12, slingshots: 3 }); service.observe(game.state);
  assert.deepEqual(service.profile.chapters[2], [20, 8, 5]);
  Object.assign(game.state, { turnsCompleted: 20, perfectTurns: 20, combo: 20, bestCombo: 20 }); service.observe(game.state);
  assert.equal(activeChapter(service.profile), -1); service.equip('cableStyle', 'braided'); assert.equal(service.profile.cableStyle, 'braided');
});

test('late hydration merges early settings and earned deltas into the saved profile', () => {
  const saved = defaultProfile(); saved.lifetime.turns = 40; saved.best.score = 5000; saved.settings.musicVolume = .2;
  const service = new ProgressService(), game = new GameEngine(); game.start(7); service.observe(game.state);
  service.setSettings({ effectsEnabled: false });
  Object.assign(game.state, { turnsCompleted: 1, perfectTurns: 1, score: 500 }); service.observe(game.state);
  service.hydrate(saved);
  assert.equal(service.profile.lifetime.turns, 41); assert.equal(service.profile.best.score, 5000);
  assert.equal(service.previousBest, 5000); assert.equal(service.profile.settings.effectsEnabled, false); assert.equal(service.profile.settings.musicVolume, .2);
});

test('profile parsing repairs invalid values and refuses ineligible cosmetics', () => {
  assert.equal(parseProfile('{'), null); assert.equal(parseProfile('{"version":77}'), null);
  const raw = defaultProfile(); raw.best.score = -50; raw.settings.sfxVolume = 3; raw.vehicleAccent = 'sunset'; raw.chapters[2] = [20, 8, 5];
  const clean = parseProfile(JSON.stringify(raw));
  assert.equal(clean.best.score, 0); assert.equal(clean.settings.sfxVolume, 1); assert.equal(clean.vehicleAccent, 'original');
  assert.deepEqual(clean.chapters[2], [0,0,0]);
  assert.deepEqual(parseProfile(JSON.stringify(defaultProfile())), defaultProfile());
});

test('profile writes serialize and coalesce pending snapshots, recover after an unavailable write', async () => {
  let resolve, active = 0, maxActive = 0; const writes = [], errors = [];
  const persistence = new ProfilePersistence({ load: async () => { throw new Error('unavailable'); },
    save: async value => { active++; maxActive = Math.max(maxActive, active); writes.push(value); await new Promise(r => { resolve = r; }); active--; if (value === 'first') throw new Error('disk'); } }, error => errors.push(error));
  assert.equal(await persistence.load(), null);
  const pending = persistence.save('first'); persistence.save('second'); persistence.save('latest');
  resolve(); await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(writes, ['first', 'latest']); resolve(); await pending;
  assert.equal(maxActive, 1); assert.equal(errors.length, 2);
  const next = persistence.save('next'); resolve(); await next; assert.equal(writes.at(-1), 'next');
});

test('native storage restores the last known good backup after a corrupt main save', async () => {
  const initial = JSON.stringify(defaultProfile()), files = new Map();
  const io = { documentDirectory: 'file:///test/', getInfoAsync: async uri => ({ exists: files.has(uri) }),
    readAsStringAsync: async uri => files.get(uri), writeAsStringAsync: async (uri, value) => files.set(uri, value),
    deleteAsync: async uri => files.delete(uri), moveAsync: async ({from,to}) => { files.set(to, files.get(from)); files.delete(from); } };
  const storage = makeLoader({ 'expo-file-system/legacy': io })(root + 'profile/profileStorage.ts').profileStorage;
  await storage.save(initial); const changed = defaultProfile(); changed.best.score = 400;
  await storage.save(JSON.stringify(changed)); assert.equal(parseProfile(await storage.load()).best.score, 400);
  files.set('file:///test/sling-skid-profile.json', '{'); assert.equal(await storage.load(), initial);
});

test('personal-best notices fire once and danger/turn feedback outranks discretionary progress', () => {
  const p = defaultProfile(); p.best.score = 1000;
  const service = new ProgressService(); service.hydrate(p);
  const game = edgeFixture(); service.observe(game.state);
  game.state.score = 751; service.observe(game.state); service.observe(game.state); game.state.score = 1001; service.observe(game.state);
  assert.deepEqual(service.notices.map(n => n.type), ['bestApproach', 'personalBest']);
  game.state.edgeWarning = .9; assert.equal(selectDrivingFeedback(game.state, 2, service.notices).title, '');
  game.state.edgeWarning = 0; game.state.swing.releaseReady = false;
  game.state.events.push({ id: 100, runId: game.state.runId, time: game.state.elapsed, type: 'turn', result: { quality:'good', points: 200 } });
  assert.equal(selectDrivingFeedback(game.state, 2, service.notices).title, 'NICE TURN');
  game.state.events = []; assert.equal(selectDrivingFeedback(game.state, 2, service.notices).title, 'New personal best!');
  assert.equal(selectProgressNotice(service.notices, game.state.runId + 1, 0), undefined);
});

test('haptics coalesce to the strongest event and enforce a cooldown', () => {
  const { HapticPolicy } = load(root + 'audio/HapticPolicy.ts'), policy = new HapticPolicy();
  policy.queue(1); policy.queue(3); policy.queue(2); assert.equal(policy.take(0), 3);
  policy.queue(1); assert.equal(policy.take(.1), null); policy.queue(1); assert.equal(policy.take(.2), 1);
  policy.queue(3); assert.equal(policy.take(.21), 3); policy.queue(3); policy.clear(); assert.equal(policy.take(1), null);
});

test('vehicle accents preserve the textured livery and all transforms; original appearance is restorable', () => {
  const THREE = require('three/webgpu'), { applyCarAccent } = load(root + 'car/carCosmetics.ts');
  const scene = new THREE.Group(), trim = new THREE.MeshStandardMaterial({color:'#111111'}), livery = new THREE.MeshStandardMaterial({map: new THREE.Texture()});
  trim.name = 'Graphite_Trim'; livery.name = 'Police_Livery'; const geometry = new THREE.BoxGeometry();
  scene.add(new THREE.Mesh(geometry, trim), new THREE.Mesh(geometry, livery));
  const original = trim.color.clone(), atlas = livery.map, matrices = scene.children.map(m => m.matrix.toArray());
  applyCarAccent(scene, 'meadow'); assert.notDeepEqual(trim.color, original); assert.equal(livery.map, atlas); assert.deepEqual(scene.children.map(m => m.matrix.toArray()), matrices);
  applyCarAccent(scene, 'original'); assert.deepEqual(trim.color, original);
  geometry.dispose(); trim.dispose(); livery.dispose(); atlas.dispose();
});

test('store integration finalizes restarts once, and system reduced motion overrides only the effective setting', async () => {
  const service = new ProgressService(); service.hydrate(null);
  const integration = makeLoader({ '../profile/profileStore': {
    hydrateProfile: async () => service.profile.settings,
    saveSettings: patch => { service.setSettings(patch); return service.profile.settings; },
    observeProgress: (state, final) => service.observe(state, final),
  } })(root + 'store/gameStore.ts');
  const store = integration.useGameStore;
  await integration.prepareProfile();
  integration.setSystemReducedMotion(true); store.getState().setSettings({ reducedMotion: false });
  assert.equal(store.getState().settings.reducedMotion, true); assert.equal(service.profile.settings.reducedMotion, false);
  integration.setSystemReducedMotion(false); assert.equal(store.getState().settings.reducedMotion, false);
  store.getState().startGame(7);
  const state = integration.getGameRuntimeState();
  Object.assign(state, { turnsCompleted: 2, perfectTurns: 2, score: 700, distance: 100 });
  store.getState().pauseGame(); store.getState().startGame(42);
  assert.equal(service.profile.lifetime.turns, 2); assert.equal(service.profile.best.score, 700);
  store.getState().returnToMenu(); assert.equal(service.profile.lifetime.turns, 2);
  store.getState().startPractice(2); assert.equal(store.getState().mode, 'practice');
  store.getState().returnToMenu(); assert.equal(service.profile.lifetime.turns, 2);
});

test('queued native haptics cancel on backgrounding and respect the off switch', async () => {
  const state = new GameEngine().state, pulses = [];
  const haptics = makeLoader({ 'react-native': { Platform: { OS: 'ios' } },
    'expo-haptics': { ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'win', Error: 'crash' },
      impactAsync: async value => pulses.push(value), notificationAsync: async value => pulses.push(value) },
    '../store/gameStore': { getGameRuntimeState: () => state },
  })(root + 'audio/gameHaptics.ts');
  haptics.requestGameHaptic(1); haptics.setHapticsForeground(false); await Promise.resolve(); assert.deepEqual(pulses, []);
  haptics.setHapticsForeground(true); haptics.requestGameHaptic(1); haptics.requestGameHaptic(3, false, true);
  await Promise.resolve(); assert.deepEqual(pulses, ['crash']);
  state.settings.haptics = false; haptics.requestGameHaptic(3); await Promise.resolve(); assert.equal(pulses.length, 1);
});
