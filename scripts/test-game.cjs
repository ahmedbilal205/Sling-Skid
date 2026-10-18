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
const pace = load(root + 'store/speedProgression.ts');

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

test('deliberate attachment and aimed releases sustain 100 varied courses beyond the old speed cap', () => {
  for (let seed = 0; seed < 100; seed++) {
    const game = new GameEngine(); game.start(seed);
    for (let i = 0; i < 60 * 150 && game.state.phase === 'playing'; i++) { control(game); game.step(); }
    assert.equal(game.state.phase, 'playing', `seed ${seed}, turn ${game.state.turnsCompleted}`);
    assert.ok(Math.abs(game.state.paceSpeed - pace.paceAtTime(150)) < 1e-8);
    assert.ok(game.state.turnsCompleted >= 40); assert.ok(game.state.slingshots > 0);
  }
});

test('pace reaches the requested milestones with linear increases between them', () => {
  const milestones = [[0, 50.4], [15, 74], [60, 98], [82, 115]];
  for (const [seconds, speed] of milestones) assert.ok(Math.abs(pace.paceAtTime(seconds) * 3.6 - speed) < 1e-9);
  for (let i = 1; i < milestones.length; i++) {
    const [start, from] = milestones[i - 1], [end, to] = milestones[i];
    for (const fraction of [.25, .5, .75]) {
      assert.ok(Math.abs(pace.paceAtTime(start + (end - start) * fraction) * 3.6 - (from + (to - from) * fraction)) < 1e-9);
    }
    assert.ok(pace.paceAtTime(end - 1e-6) < pace.paceAtTime(end));
    assert.ok(pace.paceAtTime(end + 1e-6) > pace.paceAtTime(end));
  }
});

test('uncapped late-run pace keeps increasing while its acceleration gradually decreases', () => {
  let previousRate = Infinity;
  for (const seconds of [82, 112, 142, 202, 300, 600, 3600, 86400]) {
    const rate = (pace.paceAtTime(seconds + .01) - pace.paceAtTime(seconds)) * 3.6 / .01;
    assert.ok(rate > 0 && rate < previousRate);
    previousRate = rate;
  }
  assert.ok(Math.abs((pace.paceAtTime(82.01) - pace.paceAtTime(82)) * 360 - .5) < .001);
  assert.ok(Math.abs((pace.paceAtTime(202.01) - pace.paceAtTime(202)) * 360 - .25) < .001);
  assert.ok(pace.paceAtTime(600) * 3.6 > 200);
});

test('road approach spacing follows the same uncapped pace curve at planned distance', () => {
  for (const seconds of [0, 15, 60, 82, 150, 300, 600, 3600]) {
    const distance = pace.paceDistanceAtTime(seconds);
    assert.ok(Math.abs(track.expectedPaceAtS(distance) - pace.paceAtTime(seconds)) < 1e-8);
    const readableLength = track.minimumApproachLength(distance) - C.ARC_CONTROL_LEAD;
    assert.ok(readableLength >= pace.paceAtTime(seconds) * (1 + C.BURST_SPEED_RATIO) * C.MIN_APPROACH_SECONDS);
    const derivative = (pace.paceDistanceAtTime(seconds + .0001) - distance) / .0001;
    assert.ok(Math.abs(derivative - pace.paceAtTime(seconds)) < .0001);
  }
  assert.ok(track.minimumApproachLength(50000) > track.minimumApproachLength(5000));
});

test('runtime pace milestones agree at 30/60/120 FPS and pause/retry cannot advance pace', () => {
  for (const fps of [30, 60, 120]) {
    const game = new GameEngine(); game.start(42);
    game.state.segments = track.extendTrack([track.createStraight({ x: 0, z: 0 }, 0, 100000)], 15, 0, 42);
    for (let frame = 1; frame <= fps * 150; frame++) {
      game.advance(1 / fps);
      if ([15, 60, 82, 150].includes(frame / fps)) {
        assert.equal(game.state.phase, 'playing');
        assert.ok(Math.abs(game.state.paceSpeed - pace.paceAtTime(frame / fps)) < 1e-8);
      }
    }
    const beforePause = game.state.paceSpeed, elapsed = game.state.elapsed;
    game.pause(); for (let frame = 0; frame < fps * 3; frame++) game.advance(1 / fps);
    assert.equal(game.state.paceSpeed, beforePause); assert.equal(game.state.elapsed, elapsed);
    game.resume(); for (let frame = 0; frame < fps * C.RESUME_SECONDS; frame++) game.advance(1 / fps);
    assert.equal(game.state.paceSpeed, beforePause); assert.equal(game.state.elapsed, elapsed);
    game.state.burstRemaining = .5; game.advance(1 / 30);
    assert.ok(game.state.speed > game.state.paceSpeed);
    assert.ok(Math.abs(game.state.paceSpeed - pace.paceAtTime(elapsed + 1 / 30)) < 1e-8);
    game.start(42); assert.equal(game.state.paceSpeed, C.INITIAL_SPEED); assert.equal(game.state.elapsed, 0);
  }
});

test('held anchors can still follow tight bends above the former speed ceiling', () => {
  for (const seconds of [150, 300, 600, 1800]) for (const direction of [-1, 1]) {
    const game = nearExit({ progress: .5, radius: 20, sweep: 1.2, direction });
    game.state.elapsed = seconds;
    game.state.speed = game.state.paceSpeed = pace.paceAtTime(seconds);
    game.state.swing.tension = 1;
    game.step();
    assert.equal(game.state.phase, 'playing');
    assert.ok(Math.abs(game.state.turnRate - direction * game.state.speed / 20) < 1e-9,
      'the steering ceiling must not force a correctly aligned car outside a bend');
    const heading = game.state.heading;
    game.release(); game.step();
    assert.equal(game.state.turnRate, 0); assert.equal(game.state.heading, heading);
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
  const NodeSampler = require('three/src/renderers/common/nodes/NodeSampler.js').default;
  const { configureNativeShadows } = load('components/webgpu/native-shadows.ts');
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'react-native' } });
  try {
    const renderer = new THREE.WebGPURenderer({ canvas: {} });
    renderer.shadowMap.enabled = true;
    // Query the backend directly: this CPU-only probe does not initialize a GPU.
    assert.equal(renderer.backend.hasCompatibility(THREE.Compatibility.TEXTURE_COMPARE), true, 'reproduce the native detection gap');
    configureNativeShadows(renderer, 'android');
    assert.equal(renderer.backend.hasCompatibility(THREE.Compatibility.TEXTURE_COMPARE), false, 'shader, sampler and binding setup must use manual comparison');
    assert.equal(renderer.shadowMap.enabled, true, 'High retains actual shadows');
    assert.equal(renderer.shadowMap.type, THREE.PCFShadowMap);
    const configured = renderer.backend.hasCompatibility;
    const configuredBuilder = renderer.backend.createNodeBuilder;
    configureNativeShadows(renderer, 'android');
    assert.equal(renderer.backend.hasCompatibility, configured, 'already compatible backends are not wrapped again');
    assert.equal(renderer.backend.createNodeBuilder, configuredBuilder);

    // Exercise Three's real sampler builder, intercepting only the GPU allocation.
    let descriptor;
    renderer.backend.device = { createSampler(value) { descriptor = { ...value }; return {}; } };
    const depth = new THREE.DepthTexture(512, 512);
    depth.compareFunction = THREE.LessEqualCompare;
    const sampler = new NodeSampler('shadowSampler', new THREE.TextureNode(depth).compare(0.5));
    renderer.backend.textureUtils.updateSampler(sampler);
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
    renderer.backend.textureUtils.destroySampler(sampler);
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

test('at least 30 minutes / 650 turns of reference-pace streaming and retries retain bounded data', () => {
  const game = new GameEngine(42); game.start(42);
  for (let i = 0; i < 60 * 60 * 30 || game.state.turnsCompleted < 650; i++) {
    // Isolate resource lifetime from the simple test driver's high-speed timing
    // limits. Real progression is covered by the milestone and 100-course tests.
    game.state.elapsed = Math.min(game.state.elapsed, 82);
    control(game); game.step();
    assert.equal(game.state.phase, 'playing', `time ${game.state.elapsed}, speed ${game.state.speed * 3.6}, turn ${game.state.turnsCompleted}`);
    assert.ok(game.state.segments.length <= C.SEGMENT_BUFFER_AHEAD + C.SEGMENT_CULL_BEHIND + 3);
    assert.ok(game.state.events.length <= 32);
  }
  assert.ok(game.state.turnsCompleted > 600);
  assert.ok(game.state.segments[0].id > 1200);
  for (let seed = 0; seed < 50; seed++) {
    game.start(seed);
    assert.equal(game.state.segments.length, C.SEGMENT_BUFFER_AHEAD);
    assert.equal(game.state.events.length, 1);
    assert.equal(game.state.turnsCompleted, 0);
  }
});

test('streamed road bands reuse GPU attributes and release every buffer at teardown', () => {
  const { createRoadBand, updateRoadBand, ROAD_POINT_CAPACITY } = load(root + 'track/roadGeometry.ts');
  // Exercise the installed Three geometry manager with a tracking GPU-attribute
  // backend. A geometry swap followed by late disposal used to leak old vertex
  // buffers and delete the replacement's buffers in this version of Three.
  const Geometries = require('three/src/renderers/common/Geometries.js').default;
  const live = new Set(); let allocations = 0;
  const attributes = { update(attribute) { if (!live.has(attribute)) allocations++; live.add(attribute); },
    delete(attribute) { live.delete(attribute); } };
  const info = { memory: { geometries: 0 }, render: { calls: 0 } };
  const manager = new Geometries(attributes, info);
  const geometry = createRoadBand();
  const original = { ...geometry.attributes, index: geometry.index };
  const renderObject = { geometry, material: {}, getAttributes: () => Object.values(geometry.attributes) };
  let segments = track.generateInitialTrack(42);
  for (let step = 0; step < 2000; step++) {
    if (step % 200 === 0) segments = track.generateInitialTrack(step);
    const points = segments.slice(0, 12).flatMap((segment, i) => math.sampleRoad(segment, 1.6).slice(i ? 1 : 0));
    assert.ok(points.length + 3 < ROAD_POINT_CAPACITY, 'capacity includes the starting apron');
    updateRoadBand(geometry, points, 0, 8, 0.02, true);
    info.render.calls++;
    manager.updateForRender(renderObject);
    assert.equal(info.memory.geometries, 1);
    assert.equal(live.size, 4);
    assert.equal(geometry.drawRange.count, (points.length - 1) * 6);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      assert.ok(Math.abs(original.position.getX(i * 2) - (p.x - Math.sin(p.heading) * 4)) < 0.001);
      assert.ok(Math.abs(original.position.getZ(i * 2) - (p.z + Math.cos(p.heading) * 4)) < 0.001);
      assert.equal(original.normal.getY(i * 2), 1);
    }
    segments = track.extendTrack(segments, 1, 0, 42).slice(1);
  }
  assert.equal(allocations, 4, 'no new GPU attribute allocations as the map advances or resets');
  for (const [name, attribute] of Object.entries(original)) {
    assert.equal(name === 'index' ? geometry.index : geometry.getAttribute(name), attribute);
  }
  updateRoadBand(geometry, [{ x: 100000, z: 200000, heading: 0 }, { x: 100002, z: 200000, heading: 0 }], 0, 8, 0.02);
  assert.equal(geometry.boundingSphere.center.x, 100001, 'bounds ignore the unused buffer tail');
  assert.ok(geometry.boundingSphere.radius < 5);
  updateRoadBand(geometry, [], 0, 8, 0.02);
  assert.equal(geometry.drawRange.count, 0);
  assert.equal(geometry.boundingSphere.radius, 0);
  geometry.dispose();
  assert.equal(live.size, 0);
  assert.equal(info.memory.geometries, 0);
});

async function loadRiggedCar() {
  const THREE = require('three/webgpu');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const file = fs.readFileSync(path.resolve(__dirname, '../assets/models/police_car.rigged.glb'));
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const texture = new THREE.Texture();
  // Geometry/hierarchy/materials use the actual shipped GLB. Only image decoding needs a browser.
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'TestAtlas', loadTexture: () => Promise.resolve(texture) }));
  const scene = (await loader.parseAsync(bytes, '')).scene;
  const helpers = load(root + 'car/carRig.ts');
  return { ...helpers, rig: helpers.bindCarRig(scene), THREE, texture };
}

test('native car loading extracts Android release drawables before reading texture bytes', async () => {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const evaluate = (file, imports, globals = {}) => {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', ...Object.keys(globals), code)(id => {
      assert.ok(Object.hasOwn(imports, id), `Unexpected native dependency: ${id}`);
      return imports[id];
    }, module, module.exports, ...Object.values(globals));
    return module.exports;
  };
  const model = fs.readFileSync(path.resolve(__dirname, '../assets/models/police_car.rigged.glb'));
  const atlas = fs.readFileSync(path.resolve(__dirname, '../assets/models/police_car.texture.jpg'));
  for (const build of ['android-release', 'android-debug', 'ios-release']) {
    const metadata = [
      { name: 'police_car.rigged', type: 'glb', hash: 'model', width: null, height: null },
      { name: 'police_car.texture', type: 'jpg', hash: 'atlas', width: 2048, height: 2048 },
    ];
    const uri = id => build === 'android-release' ? `assets_models_${metadata[id].hash}`
      : build === 'android-debug' ? `http://localhost:8081/assets/${metadata[id].name}.${metadata[id].type}`
        : `file:///bundle/${metadata[id].name}.${metadata[id].type}`;
    const downloads = [], reads = [], files = new Map();
    // Run the installed Expo Asset implementation, including its Android drawable
    // "already downloaded" shortcut. Only native I/O and image decoding are doubled.
    const { Asset } = evaluate('node_modules/expo-asset/src/Asset.ts', {
      '@react-native/assets-registry/registry': { getAssetByID: id => metadata[id] },
      'expo-modules-core': { Platform: { OS: build.startsWith('android') ? 'android' : 'ios' } },
      './AssetSources': {}, './AssetUris': {}, './ImageAssets': {},
      './LocalAssets': { getLocalAssetUri: () => null },
      './PlatformUtils': { IS_ENV_WITH_LOCAL_ASSETS: false },
      './resolveAssetSource': { __esModule: true, default: id => ({ uri: uri(id) }) },
      './ExpoAsset': { downloadAsync: async (source, hash, type) => {
        downloads.push({ source, hash, type });
        const localUri = `file:///cache/${hash}.${type}`;
        files.set(localUri, hash === 'model' ? model : atlas);
        return localUri;
      } },
    });
    const imageAsset = Asset.fromModule(1);
    if (build === 'android-release') {
      assert.equal(imageAsset.downloaded, true);
      assert.equal((await imageAsset.downloadAsync()).localUri, uri(1));
      assert.equal(downloads.length, 0, 'ordinary downloadAsync skips drawable extraction');
    }
    let decoded = 0, closed = 0;
    const { loadCarAsset } = evaluate(root + 'car/loadCarAsset.ts', {
      'expo-asset': { Asset },
      'expo-file-system': { File: class {
        constructor(uri) { this.uri = uri; }
        async arrayBuffer() {
          assert.match(this.uri, /^file:\/\//, 'FileSystem cannot read a bare Android resource name');
          reads.push(this.uri);
          const file = files.get(this.uri);
          assert.ok(file, 'resource bytes must have been extracted first');
          return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
        }
      } },
      'three/addons/loaders/GLTFLoader.js': { GLTFLoader }, 'three/webgpu': require('three/webgpu'),
      '../../../assets/models/police_car.rigged.glb': 0,
      '../../../assets/models/police_car.texture.jpg': 1,
    }, { createImageBitmap: async bytes => {
      assert.deepEqual(Buffer.from(bytes), atlas);
      decoded++;
      return { width: 2048, height: 2048, close: () => closed++ };
    } });
    const scene = await loadCarAsset();
    const { bindCarRig, disposeCarAsset } = load(root + 'car/carRig.ts');
    try {
      assert.ok(bindCarRig(scene).body);
      assert.deepEqual(downloads, metadata.map((asset, id) => ({ source: uri(id), hash: asset.hash, type: asset.type })));
      assert.equal(reads.length, 2);
      assert.equal(decoded, 1, 'one shared decoded atlas per mounted car');
      if (build === 'android-release') assert.equal(imageAsset.localUri, uri(1), 'shared image metadata stays intact');
    } finally { disposeCarAsset(scene); }
    assert.equal(closed, 1);
  }
});

test('the shipped original-car rig matches the physics footprint and retains a compact textured livery', async () => {
  const { rig, THREE, disposeCarAsset } = await loadRiggedCar();
  try {
    let triangles = 0, primitives = 0, textured = 0;
    rig.scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      primitives++;
      triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
      if (mesh.material.map) { textured++; assert.ok(mesh.geometry.attributes.uv); }
    });
    assert.ok(triangles < 6000 && triangles > 3900);
    assert.ok(primitives <= 20); assert.equal(textured, 7, 'body, integrated lamps, and four textured wheels');
    const point = new THREE.Vector3();
    for (const wheel of rig.wheels) {
      wheel.steer.getWorldPosition(point);
      assert.ok(Math.abs(Math.abs(point.x) - C.WHEEL_HALF_TRACK) < 1e-6);
      assert.ok(Math.abs(Math.abs(point.z) - C.WHEEL_HALF_BASE) < 1e-6);
      const bounds = new THREE.Box3().setFromObject(wheel.spin);
      assert.ok(Math.abs(bounds.min.y) < 1e-5, 'tires rest on local ground plane');
      assert.ok(Math.abs(bounds.max.y - 2 * rig.wheelRadius) < .005);
      assert.ok(Math.abs(bounds.getSize(point).z - 2 * rig.wheelRadius) < .01, 'tires remain round');
    }
    assert.ok(rig.beacons.every(material => material.emissive.getHex() !== 0));
  } finally { disposeCarAsset(rig.scene); }
});

test('body roll and suspension move the tether socket without moving wheel contacts or steering pivots', async () => {
  const { rig, THREE, disposeCarAsset } = await loadRiggedCar();
  try {
    const contacts = rig.wheels.map(wheel => wheel.steer.getWorldPosition(new THREE.Vector3()));
    const socket = rig.socket.getWorldPosition(new THREE.Vector3());
    const trunk = new THREE.Raycaster(socket, new THREE.Vector3(0, -1, 0))
      .intersectObject(rig.scene.getObjectByName('Bodywork'), true)[0];
    assert.ok(trunk && trunk.distance > .04 && trunk.distance < .15, 'tow ring sits just above the trunk');
    rig.body.position.y += .04; rig.body.rotation.set(-.07, .12, -.1);
    rig.wheels[0].steer.rotation.y = -.35; rig.wheels[0].spin.rotation.x = 1.7;
    rig.scene.updateMatrixWorld(true);
    rig.wheels.forEach((wheel, i) => assert.ok(wheel.steer.getWorldPosition(new THREE.Vector3()).distanceTo(contacts[i]) < 1e-8));
    assert.ok(rig.socket.getWorldPosition(new THREE.Vector3()).distanceTo(socket) > .08);
    assert.equal(rig.wheels[1].spin.rotation.x, 0, 'wheel spin pivots are independent');
    assert.equal(rig.wheels[2].steer.rotation.y, 0, 'rear axle does not steer with the front');
  } finally { disposeCarAsset(rig.scene); }
});

test('car teardown disposes each shared GPU resource and decoded atlas once', async () => {
  const { rig, texture, disposeCarAsset } = await loadRiggedCar();
  const resources = new Set([texture]);
  let closed = 0; texture.image = { close: () => closed++ };
  rig.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    resources.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) resources.add(material);
  });
  const disposed = new Map();
  for (const resource of resources) resource.addEventListener('dispose', () => disposed.set(resource, (disposed.get(resource) ?? 0) + 1));
  disposeCarAsset(rig.scene);
  assert.equal(closed, 1);
  assert.equal(disposed.size, resources.size);
  for (const count of disposed.values()) assert.equal(count, 1);
});


test('native image uploads preserve GLB orientation despite the bridge optional-bool bug', () => {
  const THREE = require('three/webgpu');
  const { configureNativeTextureUploads } = load('components/webgpu/native-textures.ts');
  for (const platform of ['android', 'ios']) {
    const renderer = new THREE.WebGPURenderer({ canvas: {} });
    const image = Object.freeze({ width: 2, height: 2, rows: ['red/green', 'blue/yellow'] });
    let uploaded, destination, extent;
    // Reproduce RN-WGPU 0.4.2's optional<bool> presence check at the bridge boundary.
    renderer.backend.device = { queue: { copyExternalImageToTexture(source, target, size) {
      uploaded = Object.hasOwn(source, 'flipY') ? [...source.source.rows].reverse() : [...source.source.rows];
      // Three reuses and resets these descriptors after the synchronous GPU call.
      destination = { ...target, origin: { ...target.origin } }; extent = { ...size };
    } } };
    const descriptor = { size: { width: 2, height: 2 } };
    const texture = {};
    const utils = renderer.backend.textureUtils;
    utils._copyImageToTexture(image, texture, descriptor, 0, false, false);
    assert.deepEqual(uploaded, ['blue/yellow', 'red/green'], 'reproduce upside-down upload before the fix');
    configureNativeTextureUploads(renderer, platform);
    utils._copyImageToTexture(image, texture, descriptor, 0, false, false);
    assert.deepEqual(uploaded, image.rows, 'unflipped GLB pixels must match the web image');
    assert.equal(destination.texture, texture);
    const patched = utils._copyImageToTexture;
    configureNativeTextureUploads(renderer, platform);
    assert.equal(utils._copyImageToTexture, patched, 'do not wrap repeatedly on canvas resize');
    utils._copyImageToTexture(image, texture, descriptor, 3, true, true, 1);
    assert.deepEqual(uploaded, ['blue/yellow', 'red/green'], 'explicit true still flips exactly once');
    assert.deepEqual(destination.origin, { x: 0, y: 0, z: 3 });
    assert.equal(destination.mipLevel, 1); assert.equal(destination.premultipliedAlpha, true);
    assert.deepEqual(extent, { width: 2, height: 2, depthOrArrayLayers: 1 });
  }
  const web = new THREE.WebGPURenderer({ canvas: {} });
  const original = web.backend.textureUtils._copyImageToTexture;
  configureNativeTextureUploads(web, 'web');
  assert.equal(web.backend.textureUtils._copyImageToTexture, original);
});

test('lamps use original contoured body surfaces and native/web atlas bytes match', async () => {
  const { rig, disposeCarAsset } = await loadRiggedCar();
  try {
    const body = rig.scene.getObjectByName('Bodywork');
    const lamps = [];
    body.traverse(mesh => { if (mesh.isMesh && ['Headlights', 'Taillights'].includes(mesh.material.name)) lamps.push(mesh); });
    assert.equal(lamps.length, 2);
    for (const lamp of lamps) {
      assert.ok(lamp.material.map && lamp.material.emissiveMap, 'retain original lens detail in paint and glow');
      assert.ok(lamp.geometry.index.count >= 60, 'use the contoured lens faces, not a pasted rectangle');
      assert.deepEqual(lamp.position.toArray(), [0, 0, 0], 'lens geometry belongs to Bodywork');
    }
    assert.equal(rig.scene.getObjectByName('Headlight_-1'), undefined);
    assert.equal(rig.scene.getObjectByName('Taillight_-1'), undefined);
  } finally { disposeCarAsset(rig.scene); }
  const glb = fs.readFileSync(path.resolve(__dirname, '../assets/models/police_car.rigged.glb'));
  const jsonLength = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + jsonLength));
  assert.equal(json.images.length, 1);
  const view = json.bufferViews[json.images[0].bufferView];
  const imageOffset = 20 + jsonLength + 8 + (view.byteOffset ?? 0);
  assert.deepEqual(glb.subarray(imageOffset, imageOffset + view.byteLength),
    fs.readFileSync(path.resolve(__dirname, '../assets/models/police_car.texture.jpg')));
});

async function loadTrees() {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const file = fs.readFileSync(path.resolve(__dirname, '../assets/models/countryside_trees.glb'));
  const scene = (await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene;
  return { scene, file };
}

test('Blender trees have six distinct painted silhouettes, identity roots, and bounded geometry without textures', async () => {
  const { scene, file } = await loadTrees();
  const { TREE_VARIANTS } = load(root + 'track/treePlacement.ts');
  const jsonLength = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + jsonLength));
  assert.ok(file.length < 350000);
  assert.equal(json.images, undefined); assert.equal(json.textures, undefined);
  assert.equal(json.meshes.length, 6); assert.equal(json.materials.length, 1);
  let total = 0;
  for (const variant of TREE_VARIANTS) {
    const mesh = scene.getObjectByName(variant.name);
    assert.ok(mesh?.isMesh); assert.ok(!Array.isArray(mesh.material));
    assert.deepEqual(mesh.position.toArray(), [0, 0, 0]);
    assert.deepEqual(mesh.quaternion.toArray(), [0, 0, 0, 1]);
    assert.deepEqual(mesh.scale.toArray(), [1, 1, 1]);
    const { position, color } = mesh.geometry.attributes;
    assert.ok(color && mesh.material.vertexColors); assert.equal(color.count, position.count);
    assert.equal(mesh.geometry.attributes.uv, undefined, 'do not upload unused UV buffers');
    assert.equal(mesh.material.map, null); assert.equal(mesh.material.transparent, false);
    const colors = new Set();
    let minY = Infinity, maxY = -Infinity, maxRadius = 0;
    for (let i = 0; i < position.count; i++) {
      minY = Math.min(minY, position.getY(i)); maxY = Math.max(maxY, position.getY(i));
      maxRadius = Math.max(maxRadius, Math.hypot(position.getX(i), position.getZ(i)));
      colors.add([color.getX(i), color.getY(i), color.getZ(i)].map(v => v.toFixed(2)).join(','));
    }
    assert.ok(colors.size > 20, `${variant.name} has bark and painted canopy face variation`);
    assert.ok(minY > -0.1 && minY < 0.04, `${variant.name} is grounded: ${minY}`);
    assert.ok(maxY <= variant.height && maxY > variant.height * .9);
    assert.ok(maxRadius + .1 <= variant.radius, `${variant.name} canopy bounds leave room for wind`);
    const triangles = mesh.geometry.index.count / 3; total += triangles;
    assert.ok(triangles >= 400 && triangles <= 750);
    mesh.geometry.dispose();
  }
  for (const material of new Set(scene.children.map(mesh => mesh.material))) material.dispose();
  assert.ok(total <= 3500);
});

test('tree placement is seeded, varied, clear of driving space, and stable across horizon and quality changes', () => {
  const { TREE_VARIANTS, TREE_POOL_CAPACITY, createTreePlacements } = load(root + 'track/treePlacement.ts');
  const seen = new Set(); let lowCount = 0, highCount = 0;
  for (let seed = 0; seed < 100; seed++) {
    const segments = track.extendTrack(track.generateInitialTrack(seed), 24, 0, seed);
    const houses = [{ x: 14, z: 20 }, { x: 65, z: -21 }];
    const window = segments.slice(0, 12), trees = createTreePlacements(window, seed, houses);
    assert.deepEqual(trees, createTreePlacements(window, seed, houses));
    highCount += trees.length; lowCount += trees.filter(tree => tree.low).length;
    const counts = TREE_VARIANTS.map(() => 0);
    for (const tree of trees) {
      seen.add(tree.variant); counts[tree.variant]++;
      const bounds = TREE_VARIANTS[tree.variant], radius = bounds.radius * tree.width;
      const clearance = C.ROAD_HALF_WIDTH + 1.6 + radius + bounds.height * tree.height * .45;
      for (const road of window) {
        assert.ok(math.distanceToSegment(tree, road) >= clearance);
        if (road.type === 'arc') assert.ok(Math.hypot(tree.x - road.center.x, tree.z - road.center.z) >= 5 + radius);
      }
      for (const house of houses) assert.ok(Math.hypot(tree.x - house.x, tree.z - house.z) >= 4 + radius);
    }
    assert.ok(counts.every(count => count <= TREE_POOL_CAPACITY), `seed ${seed} must not silently truncate trees`);
    // Surviving tree IDs retain their exact shape/pose when old segments are pruned
    // or new clearance checks suppress candidates at the hidden edge of the horizon.
    const shifted = new Map(createTreePlacements(segments.slice(1, 13), seed, houses).map(tree => [tree.id, tree]));
    for (const tree of trees) if (shifted.has(tree.id)) assert.deepEqual(tree, shifted.get(tree.id));
  }
  assert.equal(seen.size, 6); assert.ok(lowCount > highCount * .45 && lowCount < highCount * .65);
});

test('tree pools retain all GPU buffers through streaming, low/high changes and retries, then dispose once', async () => {
  const { scene } = await loadTrees();
  const THREE = require('three/webgpu');
  const { createTreeLibrary, updateTreeInstances } = load(root + 'track/treeLibrary.ts');
  const { createTreePlacements, TREE_POOL_CAPACITY } = load(root + 'track/treePlacement.ts');
  const library = createTreeLibrary(scene);
  const original = library.pools.map(pool => ({ pool, geometry: pool.geometry, matrix: pool.instanceMatrix,
    color: pool.instanceColor, phase: pool.geometry.getAttribute('treePhase') }));
  const resources = new Set([library.material]);
  const parent = new THREE.Group();
  library.pools.forEach(pool => { resources.add(pool); resources.add(pool.geometry); parent.add(pool); });
  const disposed = new Map();
  for (const resource of resources) resource.addEventListener('dispose', () => disposed.set(resource, (disposed.get(resource) ?? 0) + 1));
  let segments = track.generateInitialTrack(42);
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  for (let step = 0; step < 300; step++) {
    if (step % 50 === 0) segments = track.generateInitialTrack(step);
    const trees = createTreePlacements(segments.slice(0, 12), step < 50 ? 42 : step);
    const low = step % 2 === 0;
    updateTreeInstances(library, trees, low);
    library.pools.forEach((pool, variant) => {
      const expected = trees.filter(tree => tree.variant === variant && (!low || tree.low)).slice(0, TREE_POOL_CAPACITY);
      assert.equal(pool.count, expected.length); assert.equal(pool.visible, expected.length > 0);
      assert.equal(pool.castShadow, !low); assert.equal(pool.material, library.material);
      assert.equal(pool.geometry, original[variant].geometry);
      assert.equal(pool.instanceMatrix, original[variant].matrix);
      assert.equal(pool.instanceColor, original[variant].color);
      assert.equal(pool.geometry.getAttribute('treePhase'), original[variant].phase);
      expected.forEach((tree, i) => {
        pool.getMatrixAt(i, matrix); point.setFromMatrixPosition(matrix);
        assert.ok(Math.abs(point.x - tree.x) < .002 && Math.abs(point.z - tree.z) < .002);
        assert.ok(Math.abs(original[variant].phase.getX(i) - tree.phase) < 1e-6);
        assert.ok(Math.abs(original[variant].color.getX(i) - tree.tint) < 1e-6);
      });
    });
    segments = track.extendTrack(segments, 1, 0, 42).slice(1);
  }
  updateTreeInstances(library, [], true);
  assert.ok(library.pools.every(pool => pool.count === 0 && !pool.visible));
  library.dispose(); library.dispose();
  assert.equal(parent.children.length, 0, 'remove disposed pools from the live scene');
  assert.equal(disposed.size, resources.size);
  for (const count of disposed.values()) assert.equal(count, 1);
});

async function loadBuildings() {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const file = fs.readFileSync(path.resolve(__dirname, '../assets/models/countryside_buildings.glb'));
  const scene = (await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene;
  return { scene, file };
}

test('Blender buildings export six complete painted models and centered sails within mobile budgets', async () => {
  const THREE = require('three/webgpu');
  const { scene, file } = await loadBuildings();
  const { BUILDING_VARIANTS, WINDMILL_HUB } = load(root + 'track/buildingPlacement.ts');
  const jsonLength = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + jsonLength));
  assert.ok(file.length < 450000); assert.equal(json.meshes.length, 7); assert.equal(json.materials.length, 1);
  assert.equal(json.images, undefined); assert.equal(json.textures, undefined);
  let triangles = 0;
  for (const [index, name] of [...BUILDING_VARIANTS.map(v => v.name), 'Building_WindmillSails'].entries()) {
    const mesh = scene.getObjectByName(name);
    assert.ok(mesh?.isMesh && !Array.isArray(mesh.material));
    assert.deepEqual(mesh.position.toArray(), [0, 0, 0]);
    assert.deepEqual(mesh.quaternion.toArray(), [0, 0, 0, 1]);
    assert.deepEqual(mesh.scale.toArray(), [1, 1, 1]);
    assert.equal(mesh.material.vertexColors, true); assert.equal(mesh.material.transparent, false);
    assert.equal(mesh.geometry.attributes.uv, undefined);
    const { position, color } = mesh.geometry.attributes;
    assert.equal(position.count, color.count);
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    const count = mesh.geometry.index.count / 3;
    assert.ok(count >= 300 && count <= 1000); triangles += count;
    if (index < BUILDING_VARIANTS.length) {
      assert.ok(Math.abs(bounds.min.y) < .001, `${name} sits on the ground`);
      assert.ok(bounds.max.y <= BUILDING_VARIANTS[index].height);
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.hypot(position.getX(i), position.getZ(i)) < BUILDING_VARIANTS[index].radius);
      }
    } else {
      assert.ok(bounds.getCenter(new THREE.Vector3()).length() < .001, 'sails pivot around their center');
      assert.deepEqual(mesh.userData.hub, WINDMILL_HUB);
      assert.deepEqual(scene.getObjectByName('Building_Windmill').userData.rotorHub, WINDMILL_HUB);
    }
  }
  // Gable wall normals must face outward: inverted walls disappear with backface culling.
  const cottage = scene.getObjectByName('Building_Cottage'); scene.updateMatrixWorld(true);
  const front = new THREE.Raycaster(new THREE.Vector3(2.1, 1.1, 10), new THREE.Vector3(0, 0, -1)).intersectObject(cottage)[0];
  assert.ok(front && Math.abs(front.point.z - 1.8) < .005 && front.face.normal.z > .99);
  assert.equal(triangles, 4760);
  const materials = new Set();
  scene.traverse(mesh => { if (mesh.isMesh) { mesh.geometry.dispose(); materials.add(mesh.material); } });
  for (const material of materials) material.dispose();
});

test('buildings form seeded varied roadside plots with room for roofs, trees, anchors and sightlines across 100 seeds', () => {
  const { createBuildingPlacements, BUILDING_VARIANTS, BUILDING_POOL_CAPACITY, buildingRoadClearance } = load(root + 'track/buildingPlacement.ts');
  const { createTreePlacements, TREE_VARIANTS } = load(root + 'track/treePlacement.ts');
  const seen = new Set(); let high = 0, low = 0;
  for (let seed = 0; seed < 100; seed++) {
    const segments = track.extendTrack(track.generateInitialTrack(seed), 30, 0, seed);
    for (let start = 0; start < 30; start += 10) {
      const window = segments.slice(start, start + 12), buildings = createBuildingPlacements(window, seed);
      assert.deepEqual(buildings, createBuildingPlacements(window, seed));
      const counts = BUILDING_VARIANTS.map(() => 0);
      const later = new Map(createBuildingPlacements(segments.slice(start + 1, start + 13), seed).map(b => [b.id, b]));
      for (const building of buildings) {
        seen.add(building.variant); counts[building.variant]++; high++; if (building.low) low++;
        if (later.has(building.id)) assert.deepEqual(building, later.get(building.id));
        for (const road of window) {
          assert.ok(math.distanceToSegment(building, road) >= buildingRoadClearance(building));
          if (road.type === 'arc') assert.ok(Math.hypot(building.x - road.center.x, building.z - road.center.z) >= building.radius + 6);
        }
        for (const other of buildings) if (other !== building) {
          assert.ok(Math.hypot(building.x - other.x, building.z - other.z) >= building.radius + other.radius + 3);
        }
      }
      assert.ok(counts.every(count => count <= BUILDING_POOL_CAPACITY));
      for (const tree of createTreePlacements(window, seed, buildings)) for (const building of buildings) {
        assert.ok(Math.hypot(building.x - tree.x, building.z - tree.z) >= building.radius + 1 + TREE_VARIANTS[tree.variant].radius * tree.width);
      }
    }
  }
  assert.equal(seen.size, 6); assert.ok(low / high > .6 && low / high < .8);
  const straight = [track.createStraight({ x: 0, z: 0 }, 0, 300)];
  for (const building of createBuildingPlacements(straight, 42)) {
    assert.ok(Math.cos(building.rotation) * -Math.sign(building.z) > .99, 'front doors face the road on both sides');
  }
});

test('building bodies and windmill pools reuse buffers over streaming, quality changes and retries, and dispose once', async () => {
  const { scene } = await loadBuildings();
  const THREE = require('three/webgpu');
  const { createBuildingLibrary, updateBuildingInstances } = load(root + 'track/buildingLibrary.ts');
  const { createBuildingPlacements, BUILDING_VARIANTS } = load(root + 'track/buildingPlacement.ts');
  const library = createBuildingLibrary(scene), parent = new THREE.Group();
  const original = library.pools.map(pool => ({ matrix: pool.instanceMatrix, color: pool.instanceColor, geometry: pool.geometry }));
  const resources = new Set([library.material]), disposed = new Map();
  for (const pool of library.pools) { resources.add(pool); resources.add(pool.geometry); parent.add(pool); }
  for (const resource of resources) resource.addEventListener('dispose', () => disposed.set(resource, (disposed.get(resource) ?? 0) + 1));
  let segments = track.generateInitialTrack(42);
  for (let step = 0; step < 300; step++) {
    if (step % 50 === 0) segments = track.generateInitialTrack(step);
    const buildings = createBuildingPlacements(segments.slice(0, 12), step < 50 ? 42 : step), low = step % 2 === 0;
    updateBuildingInstances(library, buildings, low);
    library.pools.forEach((pool, index) => {
      const variant = index === BUILDING_VARIANTS.length ? 5 : index;
      assert.equal(pool.count, buildings.filter(b => b.variant === variant && (!low || b.low)).length);
      assert.equal(pool.castShadow, !low); assert.equal(pool.visible, pool.count > 0);
      assert.equal(pool.instanceMatrix, original[index].matrix); assert.equal(pool.instanceColor, original[index].color);
      assert.equal(pool.geometry, original[index].geometry); assert.equal(pool.material, library.material);
    });
    segments = track.extendTrack(segments, 1, 0, 42).slice(1);
  }
  updateBuildingInstances(library, [], true);
  assert.ok(library.pools.every(pool => pool.count === 0 && !pool.visible));
  library.dispose(); library.dispose();
  assert.equal(parent.children.length, 0); assert.equal(disposed.size, resources.size);
  for (const count of disposed.values()) assert.equal(count, 1);
});

test('windmill sails turn around the exported hub while the tower stays fixed and paused motion stays frozen', async () => {
  const { scene } = await loadBuildings();
  const THREE = require('three/webgpu');
  const { createBuildingLibrary, updateBuildingInstances, animateWindmills } = load(root + 'track/buildingLibrary.ts');
  const { BUILDING_VARIANTS, WINDMILL_HUB } = load(root + 'track/buildingPlacement.ts');
  const library = createBuildingLibrary(scene);
  const building = { id: 'mill', variant: 5, x: 42, z: -20, rotation: .7, scale: 1.02, radius: 3.9 * 1.02, tint: 1, phase: .3, low: true };
  updateBuildingInstances(library, [building], false);
  const body = library.pools[5], sails = library.pools[6];
  const tower = new THREE.Matrix4(), matrix = new THREE.Matrix4(); body.getMatrixAt(0, tower);
  const start = Array.from(sails.instanceMatrix.array);
  const hub = new THREE.Vector3(...WINDMILL_HUB).applyMatrix4(tower);
  const vertex = new THREE.Vector3(), position = sails.geometry.attributes.position;
  for (let frame = 0; frame < 1500; frame++) {
    animateWindmills(library, 1/60, true); sails.getMatrixAt(0, matrix);
    assert.ok(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(hub) < 1e-5);
    if (frame % 60 === 0) for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(matrix);
      assert.ok(Math.hypot(vertex.x - building.x, vertex.z - building.z) <= building.radius);
      assert.ok(vertex.y <= BUILDING_VARIANTS[5].height * building.scale + .01);
      assert.ok(sails.boundingSphere.containsPoint(vertex), 'animated sails remain inside their culling bounds');
    }
  }
  assert.notDeepEqual(Array.from(sails.instanceMatrix.array), start);
  body.getMatrixAt(0, matrix); assert.deepEqual(matrix.toArray(), tower.toArray());
  const paused = Array.from(sails.instanceMatrix.array), time = library.time;
  for (let i = 0; i < 60; i++) animateWindmills(library, 1/60, false);
  assert.equal(library.time, time); assert.deepEqual(Array.from(sails.instanceMatrix.array), paused);
  updateBuildingInstances(library, [building], true);
  assert.deepEqual(Array.from(sails.instanceMatrix.array), paused, 'quality changes retain the current sail pose');
  library.dispose();
});

async function loadStation() {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const file = fs.readFileSync(path.resolve(__dirname, '../assets/models/sling_station.glb'));
  const scene = (await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene;
  return { scene, file };
}

test('the Blender sling station has compact painted hardware, an articulated docking eye and a separate clasp', async () => {
  const { scene, file } = await loadStation();
  const { ANCHOR_SOCKET, createAnchorLibrary } = load(root + 'track/anchorRig.ts');
  const length = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + length));
  assert.equal(json.meshes.length, 3); assert.equal(json.materials.length, 1);
  assert.equal(json.images, undefined); assert.equal(json.textures, undefined); assert.ok(file.length < 180000);
  let triangles = 0;
  for (const name of ['Anchor_Base', 'Anchor_Head', 'Grapple_Clasp']) {
    const mesh = scene.getObjectByName(name); assert.ok(mesh?.isMesh && !Array.isArray(mesh.material));
    assert.deepEqual(mesh.position.toArray(), [0, 0, 0]); assert.deepEqual(mesh.quaternion.toArray(), [0, 0, 0, 1]); assert.deepEqual(mesh.scale.toArray(), [1, 1, 1]);
    assert.ok(mesh.geometry.attributes.color); assert.equal(mesh.geometry.attributes.uv, undefined); assert.equal(mesh.material.transparent, false);
    triangles += mesh.geometry.index.count / 3;
    mesh.geometry.computeBoundingBox(); const box = mesh.geometry.boundingBox;
    if (name === 'Anchor_Base') { assert.ok(box.min.y >= 0 && box.min.y < .02); assert.ok(box.max.x < 1.4); }
    if (name === 'Anchor_Head') { assert.ok(box.max.y < 2.2); assert.deepEqual(mesh.userData.socket, ANCHOR_SOCKET); }
  }
  assert.equal(triangles, 2068);
  createAnchorLibrary(scene).dispose();
});

test('anchor sockets keep their identity through turns and pause while visual updates cannot alter the simulation', async () => {
  const { scene } = await loadStation();
  const THREE = require('three/webgpu');
  const { createAnchorLibrary, updateAnchorLibrary, getStationSocket } = load(root + 'track/anchorRig.ts');
  const library = createAnchorLibrary(scene); library.connect();
  const original = library.slots.map(slot => ({ base: slot.base.geometry, drum: slot.drum.geometry, socket: slot.socket }));
  const gaugeMatrix = library.gauge.instanceMatrix, gaugeColor = library.gauge.instanceColor;
  const seen = new Map(), point = new THREE.Vector3();
  const game = new GameEngine(); game.start(42);
  for (let frame = 0; frame < 3600; frame++) {
    control(game); game.step();
    const before = frame % 60 === 0 ? JSON.stringify(game.state) : null;
    updateAnchorLibrary(library, game.state, game.renderPose(), 1/60, frame % 200 < 100);
    if (before) assert.equal(JSON.stringify(game.state), before, 'presentation never mutates physics or rewards');
    const s = game.state;
    if (s.swing.engaged) {
      const socket = getStationSocket(s.swing.turnId); assert.ok(socket);
      if (seen.has(s.swing.turnId)) assert.equal(socket, seen.get(s.swing.turnId), 'a role change must not move a turn to a different slot');
      else seen.set(s.swing.turnId, socket);
      socket.getWorldPosition(point);
      const center = s.segments[s.swing.anchorIndex].center;
      assert.ok(Math.abs(Math.hypot(point.x - center.x, point.z - center.z) - 1.025) < 1e-6);
      assert.ok(point.y > 1.35 && point.y < 1.8);
    }
    assert.ok(library.gauge.count <= 24);
    assert.equal(library.gauge.instanceMatrix, gaugeMatrix); assert.equal(library.gauge.instanceColor, gaugeColor);
    library.slots.forEach((slot, i) => { assert.equal(slot.base.geometry, original[i].base); assert.equal(slot.drum.geometry, original[i].drum); assert.equal(slot.socket, original[i].socket); });
  }
  assert.ok(seen.size > 10);
  game.pause(); const time = library.time, positions = library.slots.map(slot => slot.head.position.toArray());
  for (let frame = 0; frame < 60; frame++) updateAnchorLibrary(library, game.state, game.renderPose(), 1/60, true);
  assert.equal(library.time, time); assert.deepEqual(library.slots.map(slot => slot.head.position.toArray()), positions);
  assert.ok(library.slots.every(slot => !slot.base.castShadow && !slot.drum.castShadow), 'Low applies while paused');
  game.start(7); updateAnchorLibrary(library, game.state, game.renderPose(), 1/60, false);
  assert.ok(library.slots.every(slot => slot.impact < 0 && slot.release < 0 && slot.completion < 0), 'retry clears impulses and ripples');
  library.dispose();
});

test('station teardown disposes shared resources once and a canceled load cannot clear the active docking registry', async () => {
  const THREE = require('three/webgpu');
  const { createAnchorLibrary, stationVisuals } = load(root + 'track/anchorRig.ts');
  const active = createAnchorLibrary((await loadStation()).scene); active.connect();
  const canceled = createAnchorLibrary((await loadStation()).scene); canceled.dispose();
  assert.equal(stationVisuals.slots, active.slots); assert.equal(stationVisuals.clasp, active.clasp);
  const parent = new THREE.Group(); parent.add(active.root, active.clasp);
  const resources = new Set([active.gauge]);
  for (const object of [active.root, active.clasp]) object.traverse(mesh => { if (mesh.isMesh) { resources.add(mesh.geometry); resources.add(mesh.material); } });
  const disposed = new Map();
  for (const resource of resources) resource.addEventListener('dispose', () => disposed.set(resource, (disposed.get(resource) ?? 0) + 1));
  active.dispose(); active.dispose();
  assert.equal(disposed.size, resources.size); for (const count of disposed.values()) assert.equal(count, 1);
  assert.equal(parent.children.length, 0); assert.equal(stationVisuals.clasp, null); assert.equal(stationVisuals.slots.length, 0);
});

test('the braided cable meets both sockets and keeps a finite camera-facing width across viewpoints and recoil', () => {
  const THREE = require('three/webgpu');
  const { createTowCable, updateTowCable, CABLE_POINTS } = load(root + 'car/towCable.ts');
  const cable = createTowCable(), geometry = cable.geometry;
  const attributes = { ...geometry.attributes }, index = geometry.index;
  const start = new THREE.Vector3(1200, 1.1, -430), end = new THREE.Vector3(1240, 1.63, -410);
  const camera = new THREE.Vector3(), cameraUp = new THREE.Vector3(0, 1, 0);
  const middle = new THREE.Vector3(), left = new THREE.Vector3(), right = new THREE.Vector3();
  for (let frame = 0; frame < 1000; frame++) {
    const extension = .02 + (frame % 100) / 100 * .98, angle = frame * .07;
    camera.set(start.x + Math.cos(angle) * 30, 8 + frame % 70, start.z + Math.sin(angle) * 30);
    updateTowCable(cable, { start, end, camera, cameraUp, viewScale: .002, extension, tension: frame % 60 / 60, time: frame / 60, release: 1 - extension, attachAge: 1, reducedMotion: frame % 2 === 0 });
    const position = geometry.attributes.position;
    for (const i of [0, 39, CABLE_POINTS - 1]) {
      left.fromBufferAttribute(position, i * 4); right.fromBufferAttribute(position, i * 4 + 3);
      middle.copy(left).add(right).multiplyScalar(.5);
      const width = left.distanceTo(right); assert.ok(width >= .115 && width <= .401);
      const side = left.clone().sub(right).normalize(), view = camera.clone().sub(middle).normalize();
      assert.ok(Math.abs(side.dot(view)) < .002, 'rope width faces the camera, including near end-on views');
      if (i === 0) assert.ok(middle.distanceTo(start) < .001);
      if (i === CABLE_POINTS - 1) assert.ok(middle.distanceTo(start.clone().lerp(end, extension)) < .001);
    }
    assert.equal(geometry.attributes.position, attributes.position); assert.equal(geometry.attributes.color, attributes.color); assert.equal(geometry.index, index);
    assert.ok(Array.from(position.array).every(Number.isFinite));
  }
  const zero = new THREE.Vector3(0, 1, 0);
  updateTowCable(cable, { start: zero, end: zero, camera: zero, cameraUp, viewScale: .002, extension: 0, tension: 1, time: 0, release: 0, attachAge: 0, reducedMotion: true });
  assert.ok(Array.from(geometry.attributes.position.array).every(Number.isFinite)); assert.ok(cable.tangent.length() > .99);
  assert.equal(geometry.index.count / 3, 474); geometry.dispose();
});

test('the sling sweep stays clear of tree crowns and buildings on 100 seeded courses in both turn directions', () => {
  const { distanceToSlingSweep } = load(root + 'track/slingClearance.ts');
  const { createBuildingPlacements } = load(root + 'track/buildingPlacement.ts');
  const { createTreePlacements, TREE_VARIANTS } = load(root + 'track/treePlacement.ts');
  const seen = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const segments = track.generateInitialTrack(seed);
    const buildings = createBuildingPlacements(segments, seed);
    const props = [...buildings, ...createTreePlacements(segments, seed, buildings).map(tree =>
      ({ ...tree, radius: TREE_VARIANTS[tree.variant].radius * tree.width }))];
    for (const arc of segments.filter(s => s.type === 'arc')) {
      seen.add(arc.direction);
      assert.equal(distanceToSlingSweep(arc.center, arc), 0);
      for (let sample = 0; sample <= 20; sample++) {
        const pose = math.segmentPose(arc, math.segmentLength(arc) * sample / 20);
        const middle = { x: (pose.x + arc.center.x) / 2, z: (pose.z + arc.center.z) / 2 };
        assert.ok(distanceToSlingSweep(middle, arc) < 1e-7);
        for (const prop of props) {
          const dx = pose.x - arc.center.x, dz = pose.z - arc.center.z;
          const along = Math.max(0, Math.min(1, ((prop.x - arc.center.x) * dx + (prop.z - arc.center.z) * dz) / (dx * dx + dz * dz)));
          assert.ok(Math.hypot(prop.x - arc.center.x - along * dx, prop.z - arc.center.z - along * dz) >= prop.radius + 1 - 1e-7,
            `seed ${seed}, turn ${arc.id}: props must clear the whole cable, not just its anchor`);
        }
      }
    }
  }
  assert.equal(seen.size, 2);
});
