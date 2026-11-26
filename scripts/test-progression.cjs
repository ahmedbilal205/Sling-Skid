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
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    new Function('require', 'module', 'exports', code)(id => id in stubs ? stubs[id] : id.startsWith('.') ? load(path.resolve(path.dirname(file), id + '.ts')) : require(id), module, module.exports);
    return module.exports;
  }
  return load;
}
const load = makeLoader(), root = 'components/sling-skid/';
const { GameEngine, emptySwing } = load(root + 'store/gameEngine.ts');
const { emptyEdgeRecovery, advanceEdgeRecovery, cancelEdgeRecovery } = load(root + 'store/edgeRecovery.ts');
const { defaultProfile, parseProfile, activeChapter, chapterComplete } = load(root + 'profile/profile.ts');
const { ProgressService, recordsBeaten } = load(root + 'profile/ProgressService.ts');
const { ProfilePersistence } = load(root + 'profile/ProfilePersistence.ts');
const road = load(root + 'track/trackGenerator.ts'), math = load(root + 'track/roadMath.ts');
const { selectDrivingFeedback, selectProgressNotice, selectResultFocus } = load(root + 'ui/feedbackPolicy.ts');
const { OVERDRIVE_CHAIN } = load(root + 'store/constants.ts');
function controller(game, allowReward = true) {
  const s = game.state, arc = s.segments[s.activeArcIndex];
  if (!arc || arc.type !== 'arc' || s.pathS < arc.startS) { game.release(allowReward); return; }
  if (s.mode === 'practice' && s.practice.lessonId === 2 && (s.swing.releaseCandidate || s.swing.releaseReady)) { game.release(allowReward); return; }
  const exit = s.segments[s.activeArcIndex + 1];
  const target = arc.endHeading - Math.atan2(s.lateralOffset, exit?.type === 'straight' ? exit.length : 30);
  if (math.normalizeAngle(target - s.heading) * arc.direction > s.speed / arc.radius / 120) game.hold(); else game.release(allowReward);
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

test('edge recovery remembers the closest wheel through a sustained skim and pays once per bend', () => {
  const e = emptyEdgeRecovery();
  const sample = (turn, clearance, wheel = 0) => {
    const wheels = Array(4).fill(1.1);
    wheels[wheel] = clearance;
    return advanceEdgeRecovery(e, turn, clearance, wheels, 1/60);
  };
  for (let i = 0; i < 5; i++) assert.equal(sample(3, .01), null);
  assert.equal(e.armed, false);
  sample(3, .25); assert.equal(e.skimTime, 0); assert.equal(e.closestWheel, -1);
  for (let i = 0; i < 6; i++) sample(3, .2, 3);
  assert.equal(e.armed, true);
  assert.equal(e.closestWheel, 3);
  sample(3, .12, 1);
  assert.equal(e.closestWheel, 1);
  sample(null, .08, 2);
  assert.equal(e.closestWheel, 1, 'retain the bend contact across the segment join');
  for (let i = 0; i < 11; i++) assert.equal(sample(null, .75), null);
  assert.equal(sample(null, .749), null, 'all four wheels need continuous room');
  for (let i = 0; i < 11; i++) assert.equal(sample(null, .75), null);
  assert.equal(sample(null, .75), 3);
  for (let i = 0; i < 100; i++) assert.equal(sample(3, i < 30 ? .1 : 1), null);
  for (let i = 0; i < 6; i++) sample(5, .2, 2);
  assert.equal(e.closestWheel, 2);
  cancelEdgeRecovery(e); assert.equal(e.armed, false);
  assert.equal(e.closestWheel, -1);
  for (let i = 0; i < 20; i++) assert.equal(sample(5, 1), null);
});

test('collision beats pending edge rewards; a safe recovery adds a flat 20 without changing grade or chain', () => {
  const pending = { ...emptyEdgeRecovery(1), armed: true, recoveryTime: 11/60, closestWheel: 0, closestClearance: .19 };
  const safe = edgeFixture(); safe.state.edgeRecovery = { ...pending };
  safe.state.combo = 6; safe.state.multiplier = 7;
  safe.step();
  assert.equal(safe.state.closeCalls, 1); assert.equal(safe.state.combo, 6); assert.equal(safe.state.multiplier, 7);
  assert.equal(safe.state.lastTurn, null);
  assert.ok(Math.abs(safe.state.score - safe.state.distance - 20) < 1e-8);
  assert.deepEqual(safe.state.events.filter(e => e.type === 'closeCall').map(e => [e.turnId, e.points]), [[1, 20]]);
  const crashed = edgeFixture(4); crashed.state.edgeRecovery = { ...pending };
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
    assert.equal(game.state.paceSpeed, 14); assert.equal(game.state.segments.length, lesson === 2 ? 7 : 5);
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

test('the last lesson rehearses Overdrive with two queued catches and one slingshot to pass', () => {
  for (const fullStreak of [true, false]) {
    const game = new GameEngine(); game.startPractice(2);
    const s = game.state;
    const queued = new Set(), chain = [], grades = [];
    for (let frame = 0; frame < 900 && s.phase === 'playing'; frame++) {
      const road = s.segments[s.currentSegmentIndex];
      if (road.type === 'straight' && road.quickSwitch && !s.swing.engaged) {
        if (!s.inputHeld) assert.equal(selectDrivingFeedback(s, 0, []).text, 'HOLD AGAIN FOR THE NEXT CATCH');
        game.hold();
        const feedback = selectDrivingFeedback(s, 0, []);
        assert.equal(feedback.text, 'NEXT CATCH QUEUED');
        assert.equal(feedback.critical, false);
        queued.add(road.quickSwitch);
      } else controller(game, fullStreak || s.turnsCompleted === 0);
      const turns = s.turnsCompleted;
      game.step();
      if (s.turnsCompleted > turns) {
        chain.push(s.launchChain);
        grades.push(s.lastTurn.quality);
        assert.equal(s.lastTurn.overdrivePoints, undefined);
      }
      assert.equal(s.speed, 14);
    }
    assert.deepEqual([...queued], [1, 2]);
    assert.deepEqual(chain, fullStreak ? [1, 2, 0] : [1, 0, 0]);
    if (fullStreak) assert.ok(grades.every(grade => grade === 'good' || grade === 'perfect'), JSON.stringify(grades));
    assert.equal(s.phase, 'practiceComplete');
    assert.equal(s.practice.completed, true);
    assert.equal(s.slingshots, fullStreak ? 3 : 1);
    assert.equal(s.linkedLaunches, fullStreak ? 2 : 0);
    assert.equal(s.overdrives, Number(fullStreak));
    assert.equal(s.events.filter(e => e.type === 'overdrive').length, Number(fullStreak));
    const progress = new ProgressService(); progress.hydrate(null); progress.observe(s, true);
    assert.deepEqual(progress.profile.practiceCompleted, [false, false, true]);
    assert.deepEqual(progress.profile.best, defaultProfile().best);
    assert.deepEqual(progress.profile.lifetime, defaultProfile().lifetime);
  }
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
  game.state.events = []; game.state.turnsCompleted = 1; assert.equal(selectDrivingFeedback(game.state, 2, service.notices).title, 'New score record!');
  assert.equal(selectProgressNotice(service.notices, game.state.runId + 1, 0), undefined);
});

test('results keep earned records visible alongside the Overdrive chase and recognize a finished Overdrive', () => {
  const run = { launchChain: OVERDRIVE_CHAIN - 1, bestLaunchChain: OVERDRIVE_CHAIN - 1,
    overdrives: 0, comebackOverdrives: 0, turnsCompleted: 2, score: 1399.9, lastTurn: null,
    slingshots: 0, linkedLaunches: 0, tripleLinks: 0, goldLines: 0 };
  const profile = defaultProfile();
  profile.best.bends = run.turnsCompleted;
  profile.best.score = Math.floor(run.score);
  let focus = selectResultFocus(run, profile, 1420, 1);
  assert.equal(focus.record, 'New bend record');
  assert.equal(focus.headline, 'One launch short of Overdrive');
  assert.equal(focus.oneLaunchAway, true);
  assert.equal(focus.scoreTarget, 22);
  assert.equal(selectResultFocus(run, profile, 1300, 3).record, 'New score record');
  assert.equal(selectResultFocus(run, profile, 1300, 1).record, 'New bend and score records');
  assert.equal(selectResultFocus(run, profile, 1399, 2).record, '', 'ties do not set records');
  assert.equal(selectResultFocus(run, profile, 0, 0).record, '', 'a first run sets the baseline');

  focus = selectResultFocus({ ...run, launchChain: 0, bestLaunchChain: 1 }, profile, 1300, 1);
  assert.equal(focus.headline, '', 'a record needs no second headline without a near miss');
  const miss = { ...run, launchChain: 0, turnsCompleted: 3, lastTurn: { missedOverdrive: true } };
  focus = selectResultFocus(miss, profile, 1300, 1);
  assert.equal(focus.headline, 'One launch short of Overdrive', 'a completed bend can end a two-launch streak');
  assert.equal(selectResultFocus({ ...miss, overdrives: 1 }, profile, 1300, 1).headline, 'One launch short of another Overdrive');
  focus = selectResultFocus({ ...run, launchChain: 0, bestLaunchChain: 3, overdrives: 1, turnsCompleted: 4 }, profile, 2000, 4);
  assert.equal(focus.headline, 'Overdrive earned');
  assert.equal(focus.bendTarget, 1, 'the earned move and record target can share the card');
  assert.equal(focus.scoreTarget, 0);
  assert.equal(focus.oneLaunchAway, false);
  const rebuilt = selectResultFocus({ ...miss, overdrives: 1, comebackOverdrives: 1, lastTurn: null }, profile, 1300, 1);
  assert.equal(rebuilt.headline, 'Overdrive rebuilt');
  assert.equal(rebuilt.oneLaunchAway, false);
  const close = { ...run, turnsCompleted: 4, score: 900 };
  assert.equal(selectResultFocus(close, profile, 900, 6).scoreTarget, 1, 'a tie needs one more point');
  assert.equal(selectResultFocus(close, profile, 1149, 7).scoreTarget, 250);
  assert.equal(selectResultFocus(close, profile, 1150, 7).scoreTarget, 0);
  assert.equal(selectResultFocus(close, profile, 925, 5).bendTarget, 2);
  assert.equal(selectResultFocus(close, profile, 925, 5).scoreTarget, 0, 'show one record target');
  assert.equal(selectResultFocus({ ...close, goldLines: 1 }, profile, 0, 0).oneLaunchAway, false, 'the pips belong to the streak headline');
});

test('results remember the closest launch streak after another turn is scored', () => {
  const game = new GameEngine(); game.start(7);
  const s = game.state;
  let readyAt = -1;
  let released = false;
  const launches = [];
  for (let frame = 0; frame < 2400 && s.phase === 'playing'; frame++) {
    const arc = s.segments[s.activeArcIndex];
    if (s.turnsCompleted >= 4) game.release();
    else if (arc?.bendCount === 3 && s.turnsCompleted === 2 && s.pathS >= arc.startS) {
      if (!released) {
        game.hold();
        if (readyAt < 0 && s.swing.releaseReady) readyAt = frame;
        if (readyAt >= 0 && frame - readyAt >= 23) { game.release(); released = true; }
      }
    } else controller(game);
    const turns = s.turnsCompleted;
    game.step();
    if (s.turnsCompleted > turns) launches.push([s.launchChain, !!s.lastTurn.missedOverdrive]);
  }
  assert.deepEqual(launches, [[1, false], [2, false], [0, true], [1, false]]);
  assert.equal(s.phase, 'crashing');
  assert.equal(s.slingshots, 3);
  assert.equal(s.overdrives, 0);
  assert.equal(s.bestLaunchChain, 2);
  const focus = selectResultFocus(s, defaultProfile(), 0, 0);
  assert.equal(focus.headline, 'One launch short of Overdrive');
  assert.equal(focus.goldHeadline, true);
  game.start(42);
  assert.equal(game.state.bestLaunchChain, 0);
  assert.equal(selectResultFocus(game.state, defaultProfile(), 0, 0).headline, '');
});

test('settled results and first-frame rewards retain a run’s strongest earned move', () => {
  const profile = defaultProfile();
  const run = { launchChain: 1, bestLaunchChain: 1, overdrives: 0, turnsCompleted: 1, score: 580, lastTurn: null,
    slingshots: 1, linkedLaunches: 0, tripleLinks: 0, goldLines: 0 };
  const focus = state => selectResultFocus(state, profile, 100, 1);
  assert.equal(focus(run).earned, 'Slingshot earned · 1 of 3 for Overdrive');
  assert.equal(focus(run).record, 'New score record');
  assert.equal(focus({ ...run, launchChain: 0 }).earned, 'Slingshot earned');
  assert.equal(focus({ ...run, linkedLaunches: 1 }).earned, 'Linked Launch earned');
  assert.equal(focus({ ...run, goldLines: 1, overdrives: 3 }).earned, 'Gold Line earned');
  assert.equal(focus({ ...run, tripleLinks: 2, goldLines: 1, overdrives: 3 }).headline, '2 Triple Links earned');
});

test('a Gold Line preserves the earned Overdrive in one card and reports its own points', () => {
  const game = new GameEngine(); game.start(42);
  const s = game.state;
  const payout = { id: 100, runId: s.runId, time: s.elapsed, type: 'goldLine', turnId: 47, segmentId: 48, points: 800 };
  s.events = [{ ...payout, overdrive: true }];
  const combined = selectDrivingFeedback(s, 2, []);
  assert.equal(combined.title, 'GOLD LINE · OVERDRIVE');
  assert.equal(combined.points, '+800');
  assert.equal(combined.key, 'gold:100');
  s.events = [{ ...payout, overdrive: false }];
  assert.equal(selectDrivingFeedback(s, 2, []).title, 'GOLD LINE');
  s.edgeWarning = .8;
  assert.equal(selectDrivingFeedback(s, 2, []).title, '');
});

test('a Close call joins its own turn card and preserves both independently earned payouts', () => {
  const game = new GameEngine(); game.start(42);
  const s = game.state;
  const turn = { id: 3, runId: s.runId, time: 1, type: 'turn', result: { turnId: 1, quality: 'perfect', slingshot: true, points: 750 } };
  const close = { id: 4, runId: s.runId, time: 1.6, type: 'closeCall', turnId: 1, points: 20 };
  s.events = [turn, close];
  s.elapsed = 1.6;
  s.launchChain = OVERDRIVE_CHAIN - 1;
  const { title, points, recovery, key, showCloseCall } = selectDrivingFeedback(s, 2, []);
  assert.deepEqual([title, points, recovery, key], ['PERFECT TURN · SLINGSHOT', '+750', 'CLOSE CALL +20', 'turn:3']);
  assert.equal(showCloseCall, true);
  s.elapsed = 2;
  assert.equal(selectDrivingFeedback(s, 2, []).key, 'turn:3');
  assert.equal(selectDrivingFeedback(s, 2, []).recovery, 'CLOSE CALL +20');
  s.edgeWarning = .8;
  assert.equal(selectDrivingFeedback(s, 2, []).title, '');
  assert.equal(selectDrivingFeedback(s, 2, []).recovery, '');
  assert.equal(selectDrivingFeedback(s, 2, []).showCloseCall, false);
  s.edgeWarning = 0;
  s.events = [turn, close, { ...turn, id: 5, time: 1.95, result: { ...turn.result, turnId: 3 } }];
  assert.equal(selectDrivingFeedback(s, 2, []).key, 'turn:5');
  assert.equal(selectDrivingFeedback(s, 2, []).recovery, '');
  assert.equal(selectDrivingFeedback(s, 2, []).showCloseCall, false);
  s.events = [close];
  assert.equal(selectDrivingFeedback(s, 2, []).title, 'CLOSE CALL');
  assert.equal(selectDrivingFeedback(s, 2, []).showCloseCall, true);
  s.elapsed = 2.56;
  assert.equal(selectDrivingFeedback(s, 2, []).title, '');
});

test('clean arrivals leave the launch payoff visible unless imminent danger interrupts it', () => {
  const game = new GameEngine(); game.start(42);
  const s = game.state;
  s.nextArcIndex = s.segments.findIndex(segment => segment.type === 'arc' && segment.bendCount === 4);
  s.pathS = s.segments[s.nextArcIndex].startS - 6;
  s.hasPulledIn = true;
  assert.match(selectDrivingFeedback(s, 2, []).text, /QUICK SWITCH/);
  const result = { overdrive: true, points: 1000 };
  s.events.push({ id: 100, runId: s.runId, time: s.elapsed, type: 'turn', result });
  const launch = selectDrivingFeedback(s, 2, []);
  assert.equal(launch.title, 'OVERDRIVE');
  assert.equal(launch.text, '');
  result.linkedLaunch = true;
  const linked = selectDrivingFeedback(s, 2, []);
  assert.equal(linked.title, 'OVERDRIVE · LINKED LAUNCH');
  assert.equal(linked.text, '');
  Object.assign(result, { slingshot: true, quality: 'weak' });
  const wide = selectDrivingFeedback(s, 2, []);
  assert.equal(wide.title, linked.title);
  assert.equal(wide.recovery, 'WIDE TURN · ×1');
  assert.equal(wide.positive, true);
  s.elapsed = .55;
  s.events.push({ id: 101, runId: s.runId, time: s.elapsed, type: 'carry', turnId: 7, entryTurnId: 9 });
  assert.equal(selectDrivingFeedback(s, 2, []).key, linked.key);
  result.overdriveExtended = true;
  assert.equal(selectDrivingFeedback(s, 2, []).title, 'OVERDRIVE EXTENDED');
  s.edgeWarning = .8;
  const danger = selectDrivingFeedback(s, 2, []);
  assert.equal(danger.title, '');
  assert.equal(danger.text, 'ROAD EDGE');
  s.edgeWarning = 0;
  s.elapsed = .96;
  assert.equal(selectDrivingFeedback(s, 2, []).title, '', 'a routine arrival never opens a popup of its own');
});

test('web pointer capture belongs only to the steering contact and cancel cannot earn a launch', () => {
  const WebDriveSurface = load(root + 'WebDriveSurface.tsx').default;
  for (const release of ['touch up', 'touch cancel', 'capture loss', 'mouse chord', 'capture unavailable']) {
    const game = new GameEngine(); game.start(42);
    const s = game.state;
    const { useGameInput } = makeLoader({
      react: { useRef: current => ({ current }), useCallback: fn => fn, useEffect: () => {} },
      'react-native': {},
      './audio/gameAudio': { unlockGameAudio: () => {} },
      './store/gameStore': {
        getGameRuntimeState: () => s, triggerSlingRuntime: () => game.hold(),
        releaseSlingRuntime: allowReward => game.release(allowReward),
      },
    })(root + 'useGameInput.ts');
    const input = useGameInput(), surface = WebDriveSurface(input).props;
    const captured = [];
    const currentTarget = { setPointerCapture(id) {
      if (release === 'capture unavailable') throw new DOMException('Pointer ended', 'NotFoundError');
      captured.push(id);
    } };
    let contextMenuPrevented = false;
    surface.onContextMenu({ preventDefault: () => { contextMenuPrevented = true; } });
    assert.equal(contextMenuPrevented, true);
    const first = { pointerId: 17, pointerType: release === 'mouse chord' ? 'mouse' : 'touch',
      button: 0, buttons: 1, currentTarget, preventDefault() {} };
    const second = { ...first, pointerId: 21 };
    surface.onPointerDown({ ...first, button: 2, buttons: 2 });
    assert.equal(s.inputHeld, false);
    surface.onPointerDown(first);
    if (release === 'capture unavailable') {
      assert.equal(s.inputHeld, false);
      assert.deepEqual(captured, []);
      continue;
    }
    surface.onPointerDown(second);
    surface.onPointerMove({ ...second, buttons: 0 });
    surface.onPointerCancel(second);
    surface.onLostPointerCapture(second);
    assert.deepEqual(captured, [17]);
    assert.equal(input.begin('keyboard'), false);
    for (let frame = 0; frame < 500 && s.phase === 'playing' && !s.swing.releaseReady; frame++) game.step();
    assert.equal(s.swing.releaseReady, true);
    assert.equal(s.inputHeld, true);
    if (release === 'touch cancel') surface.onPointerCancel(first);
    else if (release === 'capture loss') surface.onLostPointerCapture(first);
    else if (release === 'mouse chord') {
      surface.onPointerMove({ ...first, buttons: 3 });
      assert.equal(s.inputHeld, true);
      surface.onPointerMove({ ...first, buttons: 2 });
    } else surface.onPointerUp(first);
    // Browsers may report capture loss or release after the decisive event.
    surface.onLostPointerCapture(first);
    surface.onPointerUp(first);
    assert.equal(s.inputHeld, false);
    assert.equal(s.swing.engaged, false);
    const earned = release === 'touch up' || release === 'mouse chord';
    assert.equal(s.swing.releaseCandidate, earned);
    const events = s.events.filter(event => event.type === 'release');
    assert.equal(events.length, 1);
    assert.equal(events[0].canceled, !earned);
    const heading = s.heading;
    for (let frame = 0; frame < 60 && s.phase === 'playing' && s.turnsCompleted === 0; frame++) game.step();
    assert.equal(s.heading, heading);
    assert.equal(s.turnsCompleted, 1);
    assert.equal(s.slingshots, Number(earned));
  }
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
    isRunBest: state => Object.values(recordsBeaten(state, service.previousBest, service.previousBends)).some(Boolean),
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
  assert.equal(store.getState().recordParking, null);
  store.getState().startGame(42);
  Object.assign(integration.getGameRuntimeState(), { turnsCompleted: 3, score: 650, distance: 120 });
  store.getState().returnToMenu();
  assert.ok(store.getState().recordParking, 'breaking the bend record earns a scene even with a lower score');
  assert.equal(service.profile.lifetime.turns, 5);
  store.getState().startPractice(2); assert.equal(store.getState().mode, 'practice');
  assert.equal(store.getState().recordParking, null);
  store.getState().returnToMenu(); assert.equal(service.profile.lifetime.turns, 5);
  assert.equal(store.getState().recordParking, null);
});

test('the primary results action retries the current road mode and advances only a completed lesson', () => {
  const runtime = makeLoader({ '../profile/profileStore': { observeProgress() {} } })(root + 'store/gameStore.ts');
  const state = runtime.getGameRuntimeState;
  const select = () => runtime.selectResultAction(state());

  runtime.startPracticeRuntime(1);
  const first = state().runId;
  assert.equal(select(), null);
  runtime.startResultActionRuntime();
  assert.equal(state().runId, first);
  runtime.endGameRuntime();
  assert.equal(state().phase, 'crashing');
  assert.deepEqual(select(), { label: 'Retry lesson', lessonId: 1 });
  runtime.startResultActionRuntime();
  assert.equal(state().runId, first + 1);
  assert.equal(state().practice.lessonId, 1);
  assert.equal(state().phase, 'playing');

  state().phase = 'practiceComplete';
  assert.deepEqual(select(), { label: 'Retry lesson', lessonId: 1 });
  state().practice.completed = true;
  assert.deepEqual(select(), { label: 'Next lesson', lessonId: 2 });
  runtime.startResultActionRuntime();
  assert.equal(state().practice.lessonId, 2);
  assert.equal(state().phase, 'playing');

  state().phase = 'practiceComplete';
  state().practice.completed = true;
  assert.deepEqual(select(), { label: 'Let’s roll' });
  runtime.startResultActionRuntime();
  assert.equal(state().mode, 'endless');
  assert.equal(state().turnsCompleted, 0);
  runtime.endGameRuntime();
  assert.deepEqual(select(), { label: 'Retry' });
  runtime.startResultActionRuntime();
  assert.equal(state().mode, 'endless');
  assert.equal(state().phase, 'playing');
});

test('the extension cue opens and closes on the live precision window between HUD ticks', () => {
  const { overdriveReleaseReady } = load(root + 'track/exitLine.ts');
  const runtime = makeLoader({ '../profile/profileStore': { observeProgress() {} } })(root + 'store/gameStore.ts');
  for (const seed of [1, 7, 42]) {
    runtime.startGameRuntime(seed);
    const s = runtime.getGameRuntimeState();
    const input = {
      state: s,
      hold() { if (!s.inputHeld) runtime.triggerSlingRuntime(); },
      release() { if (s.inputHeld) runtime.releaseSlingRuntime(); },
    };
    let opened = false, closed = false;
    while (s.phase === 'playing' && s.turnsCompleted < 4 && s.elapsed < 25) {
      if (s.turnsCompleted < 3) controller(input);
      else input.hold();
      runtime.stepGameRuntime(1 / 60);
      const ready = overdriveReleaseReady(s);
      assert.equal(overdriveReleaseReady(runtime.useGameStore.getState()), ready, `road ${seed}, time ${s.elapsed.toFixed(3)}`);
      if (opened && !ready) { closed = true; break; }
      opened ||= ready;
    }
    assert.ok(opened && closed, `road ${seed} exercised both cue transitions`);
  }
});

test('the speed snapshot follows real launch and Gold Line acceleration between HUD updates', () => {
  const { goldReleaseReady } = load(root + 'track/exitLine.ts');
  const runtime = makeLoader({ '../profile/profileStore': { observeProgress() {} } })(root + 'store/gameStore.ts');
  runtime.startGameRuntime(42);
  const s = runtime.getGameRuntimeState();
  const store = runtime.useGameStore;
  const input = {
    state: s,
    hold() { if (!s.inputHeld) runtime.triggerSlingRuntime(); },
    release() { if (s.inputHeld) runtime.releaseSlingRuntime(); },
  };
  let releasedGold = false, returnedToPace = false;
  const accelerated = new Set();
  while (s.phase === 'playing' && s.turnsCompleted < 7 && s.elapsed < 25) {
    const arc = s.segments[s.activeArcIndex], exit = s.segments[s.activeArcIndex + 1];
    const atGoldBend = arc?.type === 'arc' && arc.bendCount === 6 && arc.id > s.lastScoredTurnId;
    if (atGoldBend && exit?.type === 'straight' && exit.goldLine) {
      if (!releasedGold && s.pathS >= arc.startS + exit.goldLine.catchDistance) {
        if (goldReleaseReady(s)) { input.release(); releasedGold = true; }
        else input.hold();
      } else if (!releasedGold) input.release();
    } else controller(input);
    const previousGain = s.speed - s.paceSpeed;
    runtime.stepGameRuntime(1 / 60);
    const gain = s.speed - s.paceSpeed;
    if (gain > previousGain + .6) {
      assert.equal(store.getState().speed, s.speed);
      accelerated.add(s.goldKickRemaining > 0 ? 'gold' : s.overdriveActive ? 'overdrive' : 'launch');
    }
    if (previousGain > 0 && gain === 0) {
      assert.equal(store.getState().speed, s.paceSpeed);
      returnedToPace = true;
    }
  }
  assert.deepEqual([...accelerated].sort(), ['gold', 'launch', 'overdrive']);
  assert.equal(s.goldLines, 1);
  assert.equal(s.turnsCompleted, 7);
  assert.ok(returnedToPace);
});

test('the record menu keeps the last passed landmark after its live road is pruned', () => {
  const service = new ProgressService(), profile = defaultProfile();
  profile.best.score = 100; profile.best.bends = 1; service.hydrate(profile);
  const runtime = makeLoader({ '../profile/profileStore': {
    observeProgress: (state, final) => service.observe(state, final),
    isRunBest: state => Object.values(recordsBeaten(state, service.previousBest, service.previousBends)).some(Boolean),
  } })(root + 'store/gameStore.ts');
  runtime.startGameRuntime(42);
  const s = runtime.getGameRuntimeState();
  const { isVillageArrival } = load(root + 'track/roadsidePlacement.ts');
  const arrival = road.extendTrack(s.segments, 32, 0, s.seed).find(segment => isVillageArrival(segment, s.seed));
  while (s.phase === 'playing' && s.turnsCompleted < 17 && s.elapsed < 80) {
    const arc = s.segments[s.activeArcIndex], exit = s.segments[s.activeArcIndex + 1];
    const active = arc?.type === 'arc' && s.pathS >= arc.startS && arc.id > s.lastScoredTurnId;
    const aim = active && math.normalizeAngle(arc.endHeading - Math.atan2(s.lateralOffset, exit?.length ?? 30) - s.heading) * arc.direction;
    const hold = active && aim > s.speed / arc.radius / 120;
    if (hold && !s.inputHeld) runtime.triggerSlingRuntime();
    else if (!hold && s.inputHeld) runtime.releaseSlingRuntime();
    runtime.stepGameRuntime(1 / 60);
  }
  assert.equal(s.turnsCompleted, 17);
  assert.ok(s.segments[0].id > arrival.id, 'the selected shop has streamed out of the live run');
  runtime.useGameStore.getState().returnToMenu();
  const menu = runtime.useGameStore.getState();
  assert.equal(menu.recordParking.place, 'Elm Vale');
  assert.ok(menu.recordParking.landmark.id.startsWith(`${arrival.id}:market:`));
  assert.ok(menu.segments.some(segment => segment.id === arrival.id));
  assert.equal(service.profile.lifetime.turns, 17);
  runtime.startGameRuntime(42);
  assert.equal(runtime.useGameStore.getState().recordParking, null);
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

test('same-road pennants use the furthest road coordinate, survive a shorter replay, and reset for fresh runs', () => {
  const integration=makeLoader({'../profile/profileStore':{observeProgress(){},isRunBest(){return true;}}})(root+'store/gameStore.ts');
  const store=integration.useGameStore;
  store.getState().startGame(42);
  let state=integration.getGameRuntimeState();state.furthestPathS=178;state.pathS=176;
  store.getState().replayRoad();assert.equal(integration.getReplayMarker(),178);
  state=integration.getGameRuntimeState();assert.equal(state.seed,42);state.furthestPathS=125;
  store.getState().replayRoad();assert.equal(integration.getReplayMarker(),178);
  state=integration.getGameRuntimeState();state.furthestPathS=229;
  store.getState().replayRoad();assert.equal(integration.getReplayMarker(),229);
  store.getState().startGame(42);assert.equal(integration.getReplayMarker(),null);
  store.getState().replayRoad();store.getState().startPractice();assert.equal(integration.getReplayMarker(),null);
});

test('the crash marker lies on the diagnosed wheel path and the neighboring asphalt boundary', () => {
  for(const seed of [7,42]) {
    const g=new GameEngine();g.start(seed);
    while(g.state.phase==='playing')g.step();
    const s=g.state, c=s.crashContact;
    assert.ok(/^(front|rear) (left|right)$/.test(c.wheel));
    assert.ok(Math.abs(math.roadClearance(c.point,s.segments,s.currentSegmentIndex,4))<.002);
    assert.deepEqual(c.point,c.path.at(-1));
    assert.ok(math.roadClearance(c.path.at(-2),s.segments,s.currentSegmentIndex,4)>=-1e-6);
    assert.ok(Math.abs(Math.hypot(c.velocity.x,c.velocity.z)-s.speed)<1e-8);
    const score=s.score, point=structuredClone(c);
    for(let f=0;f<120;f++)g.step();
    assert.deepEqual(g.state.crashContact,point);assert.equal(g.state.score,score);
  }
});

test('bend and Overdrive bests survive reload while existing profiles keep their records', () => {
  const old=defaultProfile(); delete old.best.bends; delete old.best.overdrives;
  old.best.chain=4; old.best.score=1725;
  const recovered=parseProfile(JSON.stringify(old));
  assert.equal(recovered.best.bends,4); assert.equal(recovered.best.overdrives,0);
  const service=new ProgressService(); service.hydrate(recovered);
  const game=new GameEngine(); game.start(42); service.observe(game.state);
  assert.equal(service.previousBends,4);
  Object.assign(game.state,{turnsCompleted:8,overdrives:1,score:5000});
  service.observe(game.state);
  assert.equal(service.previousBends,4,'the target stays fixed during this run');
  game.crash('outside'); service.observe(game.state);
  const loaded=parseProfile(JSON.stringify(service.profile));
  assert.equal(loaded.best.bends,8); assert.equal(loaded.best.overdrives,1); assert.equal(loaded.best.score,5000);
});

test('the bend record line follows the next record on a fresh road and lights only after scoring', () => {
  const { bendRecordLine } = load(root + 'track/bendRecordMark.ts');
  const profile = defaultProfile(); profile.best.bends = 2; profile.best.score = 100000;
  const service = new ProgressService(); service.hydrate(profile);
  const game = new GameEngine(); game.start(42); service.observe(game.state);
  const s = game.state;
  const target = s.segments.find(part => part.type === 'arc' && part.bendCount === 3);
  const location = { x: target.end.x, z: target.end.z, heading: target.endHeading };
  const mark = () => bendRecordLine(s, service.previousBends, service.bendRecord);
  assert.equal(mark(), null);
  let sawApproach = false;
  while (s.phase === 'playing' && s.turnsCompleted < 3) {
    controller(game); game.step();
    if (s.turnsCompleted === 3) s.events = [];
    service.observe(s);
    if (s.turnsCompleted < 3) {
      assert.equal(service.bendRecord, null);
      if (mark()) {
        sawApproach = true;
        assert.deepEqual(mark(), { ...location, earned: false, opacity: .9 });
      }
    }
  }
  assert.equal(s.turnsCompleted, 3);
  assert.ok(sawApproach);
  const record = service.bendRecord;
  assert.deepEqual(record, { runId: s.runId, turnId: target.id, time: s.elapsed });
  assert.deepEqual(mark(), { ...location, earned: true, opacity: 1 });
  game.setSettings({ reducedMotion: true });
  assert.deepEqual(mark(), { ...location, earned: true, opacity: .9 });
  while (s.phase === 'playing' && s.turnsCompleted < 4) { controller(game); game.step(); service.observe(s); }
  assert.equal(service.bendRecord, record);
  assert.equal(service.previousBends, 2);
  assert.equal(mark(), null);
  game.start(7); service.observe(game.state);
  assert.equal(service.previousBends, 4);
  assert.equal(service.bendRecord, null);
  game.crash('roadEdge'); service.observe(game.state);
  assert.equal(service.bendRecord, null);
  assert.equal(bendRecordLine(game.state, service.previousBends, null), null);
  game.startPractice(2); service.observe(game.state);
  assert.equal(bendRecordLine(game.state, service.previousBends, null), null);
});
