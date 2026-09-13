// Run the pure TypeScript simulation with Node's test runner; no native renderer or mocking of physics.
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  file = path.resolve(__dirname, '..', file);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('require', 'module', 'exports', code)(id => id.startsWith('.')
    ? load(path.resolve(path.dirname(file), id + '.ts')) : require(id), module, module.exports);
  return module.exports;
}
const root = 'components/sling-skid/';
const { GameEngine, gradeTurn, emptySwing } = load(root + 'store/gameEngine.ts');
const track = load(root + 'track/trackGenerator.ts');
const math = load(root + 'track/roadMath.ts');
const C = load(root + 'store/constants.ts');

function control(game) {
  const s = game.state;
  const arc = s.segments[s.activeArcIndex];
  if (!arc || arc.type !== 'arc') { game.release(); return; }
  if (s.pathS < arc.startS) { game.release(); return; }
  // A deliberate player policy: attach at entry, aim down the following straight, then release.
  // This is test input, never production steering or a replacement for human playtesting.
  const exit = s.segments[s.activeArcIndex + 1];
  const target = arc.endHeading - Math.atan2(s.lateralOffset, exit?.type === 'straight' ? exit.length : 30);
  const angleLeft = math.normalizeAngle(target - s.heading) * arc.direction;
  if (angleLeft > s.speed / arc.radius / 120) game.hold(); else game.release();
}
function nearExit({ progress = 0.94, lateral = 0, charged = 0.6, held = true, radius = 36, sweep = 0.8, direction = 1 } = {}) {
  const game = new GameEngine(); game.start(7);
  const segments = [track.createStraight({ x: 0, z: 0 }, 0, 32)];
  segments.push(track.createArc(segments[0].end, 0, radius, sweep, direction, 1, 32));
  segments.push(track.createStraight(segments[1].end, segments[1].endHeading, 100, 2, 32 + radius * sweep));
  const s = game.state;
  s.segments = segments;
  s.currentSegmentIndex = 1; s.activeArcIndex = 1; s.nextArcIndex = 1;
  s.pathS = 32 + radius * sweep * progress;
  const pose = math.segmentPose(segments[1], s.pathS - 32);
  s.carX = pose.x - Math.sin(pose.heading) * lateral; s.carZ = pose.z + Math.cos(pose.heading) * lateral;
  s.heading = pose.heading; s.roadHeading = pose.heading;
  s.velX = Math.cos(pose.heading) * s.speed; s.velZ = Math.sin(pose.heading) * s.speed;
  s.lateralOffset = lateral;
  s.previousPose = { x: s.carX, z: s.carZ, heading: s.heading };
  s.inputHeld = held;
  s.swing = { ...emptySwing(), anchorIndex: 1, turnId: 1, engaged: held, tension: 0.9,
    cornerProgress: progress, zoneProgress: progress, releaseWindow: progress >= 0.8,
    turnTime: 1.5, centralTime: 1.5, chargedTime: charged };
  return game;
}

test('seeded tracks stay connected, fair, immutable, and clear across 100 seeds and difficulty levels', () => {
  for (let seed = 0; seed < 100; seed++) {
    let segments = track.generateInitialTrack(seed);
    const original = JSON.stringify(segments);
    segments = track.extendTrack(segments, 100, 8000, seed);
    assert.equal(JSON.stringify(segments.slice(0, 16)), original);
    assert.deepEqual(track.generateInitialTrack(seed), segments.slice(0, 16));
    for (let i = 1; i < segments.length; i++) {
      const a = segments[i - 1], b = segments[i];
      assert.deepEqual(a.end, b.start);
      assert.equal(a.endHeading, b.startHeading);
      assert.equal(b.startS, a.startS + math.segmentLength(a));
      assert.equal(b.id, a.id + 1);
      assert.ok(!track.overlapsExistingRoad(b, segments.slice(0, i)), `overlap seed ${seed}, segment ${i}`);
      if (b.type === 'straight') assert.ok(b.length >= track.minimumApproachLength(b.startS));
      else { assert.ok(b.radius >= 20); assert.ok(Math.abs(b.endHeading) <= track.MAX_TRACK_HEADING + 1e-9); }
    }
  }
});

test('released motion never steers with the road, recenters, or retains a hidden pull', () => {
  const entry = new GameEngine(); entry.start(42);
  entry.state.carX = entry.state.segments[0].end.x - 1; entry.state.pathS = entry.state.carX;
  for (let i = 0; i < 12; i++) entry.step();
  assert.equal(entry.state.currentSegmentIndex, 1);
  assert.equal(entry.state.heading, 0); assert.equal(entry.state.carZ, 0);
  const straight = new GameEngine(); straight.start(42);
  straight.state.carZ = 1; straight.state.lateralOffset = 1;
  for (let i = 0; i < 60; i++) straight.step();
  assert.equal(straight.state.carZ, 1, 'no free recentering on straights');
  for (const direction of [-1, 1]) {
    const game = nearExit({ progress: 0.5, direction }); game.step();
    assert.ok(game.state.turnRate * direction > 0);
    game.release();
    const heading = game.state.heading;
    for (let i = 0; i < 10; i++) { game.step(); assert.equal(game.state.heading, heading); assert.equal(game.state.turnRate, 0); }
  }
});

test('coasting cannot finish the first bend and permanent holding cannot play the course', () => {
  for (let seed = 0; seed < 100; seed++) for (const held of [false, true]) {
    const game = new GameEngine(); game.start(seed); if (held) game.hold();
    for (let i = 0; i < 60 * 30 && game.state.phase === 'playing'; i++) game.step();
    assert.equal(game.state.phase, 'crashing', `seed ${seed}, held ${held}`);
    assert.ok(game.state.turnsCompleted <= (held ? 1 : 0));
    assert.equal(game.state.slingshots, 0);
  }
  const heldExit = nearExit({ progress: 0.999 }); heldExit.step();
  assert.equal(heldExit.state.turnsCompleted, 1);
  assert.equal(heldExit.state.swing.engaged, true, 'crossing the exit must not release the tether');
  const heading = heldExit.state.heading; heldExit.step();
  assert.ok(heldExit.state.heading > heading, 'holding keeps turning past the exit');
});

test('light, sweeping, and sharp turns recur throughout runs with varied directions', () => {
  const openings = new Set(); let sameDirectionPairs = 0;
  for (let seed = 0; seed < 100; seed++) {
    const arcs = track.extendTrack(track.generateInitialTrack(seed), 104, 0, seed).filter(s => s.type === 'arc');
    const kind = arc => arc.radius < 28 ? 'sharp' : arc.radius >= 44 ? 'gentle' : 'sweeper';
    openings.add(kind(arcs[0]));
    for (let i = 0; i + 2 < arcs.length; i += 3) {
      assert.deepEqual(arcs.slice(i, i + 3).map(kind).sort(), ['gentle', 'sharp', 'sweeper']);
    }
    for (let i = 1; i < arcs.length; i++) if (arcs[i].direction === arcs[i - 1].direction) sameDirectionPairs++;
  }
  assert.equal(openings.size, 3); assert.ok(sameDirectionPairs > 100);
});

test('sharp bends need more turning force while light bends give a wider release timing margin', () => {
  const light = nearExit({ progress: 0.5, radius: 52, sweep: 0.5 });
  const sharp = nearExit({ progress: 0.5, radius: 22, sweep: 1.2 });
  light.state.swing.tension = 1; sharp.state.swing.tension = 1;
  light.step(); sharp.step();
  assert.ok(sharp.state.turnRate > light.state.turnRate * 2);
  assert.ok(C.RELEASE_AIM_ANGLE / light.state.turnRate > C.RELEASE_AIM_ANGLE / sharp.state.turnRate * 2);
  const tooEarly = nearExit({ progress: 0.82, sweep: 1.2 }); tooEarly.step();
  assert.equal(tooEarly.state.swing.releaseWindow, true); assert.equal(tooEarly.state.swing.releaseReady, false);
  const aimed = nearExit({ progress: 0.97, sweep: 1.2 }); aimed.step();
  assert.equal(aimed.state.swing.releaseReady, true);
});

test('deliberate attachment and aimed releases sustain 100 varied courses through maximum pace', () => {
  for (let seed = 0; seed < 100; seed++) {
    const game = new GameEngine(); game.start(seed);
    for (let i = 0; i < 60 * 150 && game.state.phase === 'playing'; i++) { control(game); game.step(); }
    assert.equal(game.state.phase, 'playing', `seed ${seed}, turn ${game.state.turnsCompleted}`);
    assert.equal(game.state.paceSpeed, C.MAX_SPEED);
    assert.ok(game.state.turnsCompleted >= 40); assert.ok(game.state.slingshots > 0);
  }
});

test('render rate does not change score, position, events, or seeded input outcomes', () => {
  const outputs = [30, 60, 120].map(fps => {
    const game = new GameEngine(); game.start(42);
    // Inputs sampled at 30 Hz, identical timestamps for all rendering schedules.
    for (let sample = 0; sample < 30 * 60; sample++) {
      control(game);
      for (let frame = 0; frame < fps / 30; frame++) game.advance(1 / fps);
    }
    const s = game.state;
    return { score: s.score, x: s.carX, z: s.carZ, distance: s.distance, phase: s.phase,
      turns: s.turnsCompleted, slingshots: s.slingshots, ids: s.segments.map(x => x.id) };
  });
  assert.deepEqual(outputs[0], outputs[1]); assert.deepEqual(outputs[1], outputs[2]);
  assert.ok(outputs[0].distance > 500, JSON.stringify(outputs[0]));
});

test('distance scoring retains fractional points and does not reward holding on straights', () => {
  const a = new GameEngine(), b = new GameEngine(); a.start(1); b.start(1); b.hold();
  for (let i = 0; i < 60; i++) { a.step(); b.step(); }
  assert.ok(a.state.score > 12); assert.equal(a.state.score, a.state.distance);
  assert.equal(a.state.score, b.state.score);
});

test('a charged clean release rewards one completed exit, never the button press', () => {
  const game = nearExit(); game.release();
  assert.equal(game.state.slingshots, 0);
  for (let i = 0; i < 20; i++) game.step();
  assert.equal(game.state.turnsCompleted, 1); assert.equal(game.state.slingshots, 1);
  assert.ok(game.state.lastTurn.slingshot); assert.ok(game.state.burstRemaining > 0);
  assert.equal(game.state.events.filter(e => e.type === 'turn').length, 1);
  for (let i = 0; i < 80; i++) game.step();
  assert.equal(game.state.slingshots, 1); assert.equal(game.state.burstRemaining, 0);
});

test('early, uncharged, interrupted, and regrabbed releases do not earn bursts', () => {
  for (const variant of ['early', 'uncharged', 'interrupted', 'regrabbed', 'late']) {
    const game = nearExit({ progress: variant === 'early' ? 0.7 : 0.97, charged: variant === 'uncharged' ? 0 : 0.6 });
    if (variant !== 'late') game.release(variant !== 'interrupted');
    if (variant === 'regrabbed') game.hold();
    for (let i = 0; i < 50; i++) game.step();
    if (variant === 'late') game.release();
    assert.equal(game.state.slingshots, 0, variant);
  }
});

test('crossing the visible road edge crashes before exit rewards and freezes score', () => {
  const game = nearExit({ progress: 0.999, lateral: 3.8 }); game.release();
  game.step();
  assert.equal(game.state.phase, 'crashing'); assert.equal(game.state.score, 0);
  assert.equal(game.state.turnsCompleted, 0); assert.equal(game.state.inputHeld, false);
  for (let i = 0; i < 60; i++) game.step();
  assert.equal(game.state.phase, 'gameOver'); assert.equal(game.state.score, 0);
});

test('grade depends on line accuracy and exit angle; weak turns reset the chain', () => {
  const swing = { ...emptySwing(), turnTime: 2, centralTime: 1.8 };
  assert.equal(gradeTurn(swing, 0.1), 'perfect');
  assert.equal(gradeTurn({ ...swing, centralTime: 1.2 }, 0.2), 'good');
  assert.equal(gradeTurn(swing, 0.5), 'weak');
  const game = nearExit({ progress: 0.99 }); game.state.combo = 5;
  game.state.swing.centralTime = 0; game.release();
  for (let i = 0; i < 5; i++) game.step();
  assert.equal(game.state.lastTurn.quality, 'weak'); assert.equal(game.state.combo, 0);
  assert.equal(game.state.multiplier, 1);
});

test('pause cancels held input, freezes time, and resumes only after an explicit countdown', () => {
  const game = nearExit(); game.hold(); game.pause();
  const distance = game.state.distance, pathS = game.state.pathS;
  game.advance(60);
  assert.equal(game.state.phase, 'paused'); assert.equal(game.state.pathS, pathS);
  assert.equal(game.state.inputHeld, false); game.resume();
  for (let i = 0; i < 89; i++) game.advance(1 / 60);
  assert.equal(game.state.phase, 'paused'); assert.equal(game.state.distance, distance);
  game.advance(1 / 60); assert.equal(game.state.phase, 'playing');
  game.pause(); game.resume(); game.pause();
  assert.equal(game.state.resumeCountdown, 0);
});

test('large frame gaps have bounded catch-up and retries reset all run state', () => {
  const game = nearExit(); game.advance(1000);
  assert.ok(game.state.elapsed <= C.FIXED_DT * C.MAX_SUBSTEPS + 1e-9);
  const runId = game.state.runId; game.setSettings({ sound: false }); game.start(88);
  assert.equal(game.state.runId, runId + 1); assert.equal(game.state.pathS, 0);
  assert.equal(game.state.burstRemaining, 0); assert.equal(game.state.lastTurn, null);
  assert.equal(game.state.inputHeld, false); assert.equal(game.state.settings.sound, false);
  assert.deepEqual(game.state.events.map(e => e.type), ['start']);
});

test('centerline segment offsets start at the shared endpoint, including the final segment', () => {
  const { buildCenterlinePath } = load(root + 'track/centerline.ts');
  const a = track.createStraight({ x: 0, z: 0 }, 0, 10);
  const b = track.createStraight(a.end, 0, 20, 1, 10);
  const result = buildCenterlinePath([a, b]);
  assert.deepEqual(result.segmentStartS, [0, 10]); assert.equal(result.totalLen, 30);
});

test('camera turn framing stays continuous and keeps the car visible at 30, 60, and 120 render FPS', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load('components/sling-skid/camera/CameraRig.ts');
  for (const size of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 1200, height: 800 }]) {
    const portrait = size.height > size.width;
    for (const fps of [30, 60, 120]) for (const seed of [0, 3, 6, 9]) {
      const game = new GameEngine(); game.start(seed);
      const rig = new CameraRig();
      const camera = new THREE.PerspectiveCamera(64, size.width / size.height, 0.1, 1000);
      const previousPosition = new THREE.Vector3(), previousStep = new THREE.Vector3();
      const step = new THREE.Vector3(), change = new THREE.Vector3(), ndc = new THREE.Vector3();
      const previousRotation = new THREE.Quaternion();
      for (let frame = 0; frame < fps * 60; frame++) {
        control(game); game.advance(1 / fps);
        const pose = game.renderPose();
        rig.update(camera, size, game.state, pose, 1 / fps);
        camera.updateMatrixWorld();
        step.subVectors(camera.position, previousPosition);
        if (frame > fps * 2 && game.state.phase === 'playing') {
          const label = `seed ${seed}, ${fps} FPS, width ${size.width}, frame ${frame}`;
          // Normalize frame-to-frame velocity changes to a 60 FPS sample. The old
          // post-smoothing correction / hook unlock produced spikes above 9 here.
          assert.ok(change.subVectors(step, previousStep).length() * (fps / 60) ** 2 < 0.9, `camera snap: ${label}`);
          assert.ok(camera.quaternion.angleTo(previousRotation) * fps / 60 < 0.06, `aim snap: ${label}`);
          ndc.set(pose.x, 0.55, pose.z).project(camera);
          assert.ok(Math.abs(ndc.x) <= (portrait ? C.CAMERA_CAR_SAFE_NDC_X_PORTRAIT : C.CAMERA_CAR_SAFE_NDC_X_LANDSCAPE), `car horizontal framing: ${label}`);
          assert.ok(ndc.y >= -(portrait ? C.CAMERA_CAR_SAFE_NDC_BOTTOM_PORTRAIT : C.CAMERA_CAR_SAFE_NDC_BOTTOM_LANDSCAPE), `car below HUD: ${label}`);
        }
        previousPosition.copy(camera.position); previousStep.copy(step); previousRotation.copy(camera.quaternion);
      }
      assert.ok(game.state.turnsCompleted > 8, 'exercise repeated hook changes, release fades, and track pruning');
    }
  }
});

test('camera settles without boundary oscillation and preserves pause, crash hold, and retry reset', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load('components/sling-skid/camera/CameraRig.ts');
  const size = { width: 390, height: 844 };
  for (const direction of [-1, 1]) {
    const game = nearExit({ direction }); game.setSettings({ reducedMotion: true });
    const rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, size.width / size.height, 0.1, 1000);
    const update = dt => rig.update(camera, size, game.state, game.renderPose(), dt);
    for (let frame = 0; frame < 600; frame++) update(1 / 60);
    const settled = camera.position.clone(), rotation = camera.quaternion.clone();
    for (let frame = 0; frame < 120; frame++) {
      update(1 / 60);
      assert.ok(camera.position.distanceTo(settled) < 1e-7, 'a fixed turn target cannot cause camera ping-pong');
      assert.ok(camera.quaternion.angleTo(rotation) < 1e-7);
    }
    assert.equal(camera.up.x, 0, 'reduced motion removes banking');
    const pausedPosition = camera.position.clone();
    game.pause(); update(10);
    assert.deepEqual(camera.position.toArray(), pausedPosition.toArray());
    game.resume(); for (let frame = 0; frame < 180; frame++) { game.advance(1 / 60); update(1 / 60); }
    game.crash('roadEdge'); const crashPosition = camera.position.clone();
    for (let frame = 0; frame < 120; frame++) { game.advance(1 / 60); update(1 / 60); }
    assert.deepEqual(camera.position.toArray(), crashPosition.toArray());
    game.start(7); update(1 / 60);
    const fresh = new CameraRig(), freshCamera = new THREE.PerspectiveCamera(64, size.width / size.height, 0.1, 1000);
    fresh.update(freshCamera, size, game.state, game.renderPose(), 1 / 60);
    assert.deepEqual(camera.position.toArray(), freshCamera.position.toArray(), 'retry clears spring velocities and old hook framing');
    assert.deepEqual(camera.quaternion.toArray(), freshCamera.quaternion.toArray());
  }
});

test('native presentation occurs once after the canvas frame, never during recursive shadow passes', () => {
  const { presentCanvasFrames } = load('components/webgpu/present-frame.ts');
  let target = null, presentations = 0;
  const renderer = {
    getRenderTarget: () => target,
    render(scene) {
      if (scene === 'world') {
        const before = presentations;
        target = 'shadow'; this.render('shadow'); target = null;
        assert.equal(presentations, before);
      }
      if (scene === 'failed') throw new Error('GPU failure');
    },
  };
  presentCanvasFrames(renderer, () => presentations++);
  renderer.render('world'); assert.equal(presentations, 1);
  target = 'offscreen'; renderer.render('texture'); assert.equal(presentations, 1);
  target = null; assert.throws(() => renderer.render('failed'));
  assert.equal(presentations, 1);
  renderer.render('world'); assert.equal(presentations, 2);
});

test('Android shadows use matching shader and GPU sampler comparison paths without a browser user agent', () => {
  const THREE = require('three/webgpu');
  const { configureNativeShadows } = load('components/webgpu/native-shadows.ts');
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'react-native' } });
  try {
    const renderer = new THREE.WebGPURenderer({ canvas: {} });
    renderer.shadowMap.enabled = true;
    assert.equal(renderer.hasCompatibility(THREE.Compatibility.TEXTURE_COMPARE), true, 'reproduce the native detection gap');
    configureNativeShadows(renderer, 'android');
    assert.equal(renderer.hasCompatibility(THREE.Compatibility.TEXTURE_COMPARE), false, 'shader builder must use manual comparison');
    assert.equal(renderer.backend.hasCompatibility(THREE.Compatibility.TEXTURE_COMPARE), false, 'sampler and binding setup must agree');
    assert.equal(renderer.shadowMap.enabled, true, 'High retains actual shadows');
    assert.equal(renderer.shadowMap.type, THREE.PCFShadowMap);
    const configured = renderer.backend.hasCompatibility;
    const configuredBuilder = renderer.backend.createNodeBuilder;
    configureNativeShadows(renderer, 'android');
    assert.equal(renderer.backend.hasCompatibility, configured, 'already compatible backends are not wrapped again');
    assert.equal(renderer.backend.createNodeBuilder, configuredBuilder);

    // Exercise Three's real sampler builder, intercepting only the GPU allocation.
    let descriptor;
    renderer.backend.device = { createSampler(value) { descriptor = value; return {}; } };
    const depth = new THREE.DepthTexture(512, 512);
    depth.compareFunction = THREE.LessEqualCompare;
    renderer.backend.textureUtils.updateSampler(depth);
    assert.equal(descriptor.compare, undefined, 'must not create a hardware comparison sampler on Adreno');
    assert.equal(descriptor.minFilter, 'nearest');
    assert.equal(descriptor.magFilter, 'nearest');

    // Older native Dawn reports compatibility mode. Its depth textures still return
    // scalar f32 when compareFunction is set; a vec4 .x swizzle fails compilation.
    renderer.backend.compatibilityMode = true;
    const builder = renderer.backend.createNodeBuilder(new THREE.Mesh(), renderer);
    const sample = texture => builder.generateTextureLoad(texture, 'shadow', 'coords', '0', null, null);
    assert.equal(sample(depth), 'textureLoad( shadow, coords, u32( 0 ) )');
    depth.compareFunction = null;
    assert.equal(sample(depth), 'textureLoad( shadow, coords, u32( 0 ) ).x', 'ordinary compatibility depth bindings remain vec4');
    renderer.backend.compatibilityMode = false;
    assert.equal(sample(depth), 'textureLoad( shadow, coords, u32( 0 ) )');
    assert.equal(sample(new THREE.Texture()), 'textureLoad( shadow, coords, u32( 0 ) )');
    depth.dispose();
  } finally {
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
    else delete globalThis.navigator;
  }
});

test('native shadow compatibility preserves other platforms and unrelated backend capabilities', () => {
  const THREE = require('three/webgpu');
  const { configureNativeShadows } = load('components/webgpu/native-shadows.ts');
  for (const platform of ['ios', 'web', 'android']) {
    const backend = {
      available: new Set([THREE.Compatibility.TEXTURE_COMPARE, 'supported-feature']),
      hasCompatibility(name) { return this.available.has(name); },
      createNodeBuilder() { throw new Error('not needed for capability queries'); },
    };
    const original = backend.hasCompatibility;
    const renderer = { backend, hasCompatibility(name) { return this.backend.hasCompatibility(name); } };
    configureNativeShadows(renderer, platform);
    assert.equal(renderer.hasCompatibility(THREE.Compatibility.TEXTURE_COMPARE), platform !== 'android');
    assert.equal(renderer.hasCompatibility('supported-feature'), true);
    assert.equal(renderer.hasCompatibility('unsupported-feature'), false);
    if (platform !== 'android') assert.equal(backend.hasCompatibility, original);
  }
});

test('bursts terminate on approach and pruning never loses an active anchor or scores twice', () => {
  const game = nearExit(); game.release();
  for (let i = 0; i < 20; i++) game.step();
  assert.ok(game.state.burstRemaining > 0);
  const s = game.state, straight = s.segments[s.currentSegmentIndex];
  s.pathS = straight.startS + straight.length - C.ARC_CONTROL_LEAD + 0.05;
  const pose = math.segmentPose(straight, straight.length - C.ARC_CONTROL_LEAD + 0.05);
  s.carX = pose.x; s.carZ = pose.z; s.heading = pose.heading; s.lateralOffset = 0; s.lateralVelocity = 0;
  game.step(); assert.equal(s.burstRemaining, 0);
  const run = new GameEngine(); run.start(2026);
  let sawPruning = false, lastTurn = -1, completed = 0;
  for (let i = 0; i < 60 * 150; i++) {
    control(run); run.step();
    const state = run.state;
    if (state.phase !== 'playing') break;
    if (state.segments[0].id > 0) sawPruning = true;
    if (state.activeArcIndex >= 0) assert.equal(state.segments[state.activeArcIndex].id, state.swing.turnId);
    if (state.lastTurn && state.lastTurn.turnId !== lastTurn) { assert.ok(state.lastTurn.turnId > lastTurn); lastTurn = state.lastTurn.turnId; completed++; }
    assert.equal(state.turnsCompleted, completed);
    assert.ok(state.segments.length <= C.SEGMENT_BUFFER_AHEAD + C.SEGMENT_CULL_BEHIND + 3);
  }
  assert.ok(sawPruning); assert.ok(completed > 5);
});
