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
const { stationPosition } = load(root + 'track/stationPlacement.ts');
const C = load(root + 'store/constants.ts');
const pace = load(root + 'store/speedProgression.ts');

function control(game, allowReward = true) {
  const s = game.state;
  const arc = s.segments[s.activeArcIndex];
  if (!arc || arc.type !== 'arc') { game.release(allowReward); return; }
  if (s.pathS < arc.startS) { game.release(allowReward); return; }
  // A deliberate player policy: attach at entry, aim down the following straight, then release.
  // This is test input, never production steering or a replacement for human playtesting.
  const exit = s.segments[s.activeArcIndex + 1];
  const target = arc.endHeading - Math.atan2(s.lateralOffset, exit?.type === 'straight' ? exit.length : 30);
  const angleLeft = math.normalizeAngle(target - s.heading) * arc.direction;
  if (angleLeft > s.speed / arc.radius / 120) game.hold(); else game.release(allowReward);
}
function nearExit({ progress = 0.99, lateral = 0, charged = 0.6, held = true, radius = 36, sweep = 0.8, direction = 1 } = {}) {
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
      if (b.type === 'straight') {
        assert.ok(b.length >= (b.quickSwitch ? track.minimumSwitchLength(b.startS) : track.minimumApproachLength(b.startS)));
        if (b.bendCount > 0 && b.bendCount % 6 === 0) {
          assert.ok(b.length >= track.minimumApproachLength(b.startS, 2), `recovery approach on road ${seed}, bend ${b.bendCount}`);
        }
        const outgoing = segments[i + 1];
        if (b.quickSwitch && outgoing?.type === 'arc') {
          assert.equal(a.direction, b.sameDirection ? outgoing.direction : -outgoing.direction);
          if (b.sameDirection) assert.ok(outgoing.sweepAngle >= .72 - 1e-9);
        }
      }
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
  assert.equal(heldExit.state.turnsCompleted, 0, 'give a brief chance to release just past the tangent');
  assert.equal(heldExit.state.swing.engaged, true, 'crossing the exit must not release the tether');
  const heading = heldExit.state.heading; heldExit.step();
  assert.ok(heldExit.state.heading > heading, 'holding keeps turning past the exit');
});

test('light, sweeping, and sharp turns recur throughout runs with varied directions', () => {
  const openings = new Set(); let sameDirectionPairs = 0;
  let laterSharpFirst = 0, laterSweeperFirst = 0;
  for (let seed = 0; seed < 100; seed++) {
    const road = track.extendTrack(track.generateInitialTrack(seed), 104, 0, seed);
    const arcs = road.filter(s => s.type === 'arc');
    const linkStarts = new Set(road.filter(s => s.type === 'straight' && s.quickSwitch === 1).map(s => s.bendCount));
    const kind = arc => arc.profile;
    openings.add(kind(arcs[0]));
    for (let i = 0; i + 2 < arcs.length; i += 3) {
      assert.deepEqual(arcs.slice(i, i + 3).map(kind).sort(), ['gentle', 'sharp', 'sweeper']);
      if (arcs[i].bendCount % 18 === 16) {
        const [first, second, exit] = arcs.slice(i, i + 3);
        if (first.bendCount > 18 && linkStarts.has(first.bendCount - 2)) continue;
        const sharpFirst = kind(first) === 'sharp';
        if (first.bendCount === 16) assert.equal(sharpFirst, false);
        else if (sharpFirst) laterSharpFirst++;
        else laterSweeperFirst++;
        const [sharp, sweeper] = sharpFirst ? [first, second] : [second, first];
        assert.equal(kind(sharp), 'sharp');
        assert.equal(kind(sweeper), 'sweeper');
        assert.equal(kind(exit), 'gentle');
        assert.equal(sharp.direction, -sweeper.direction);
        assert.ok(math.segmentLength(sweeper) > math.segmentLength(sharp));
        if (sharpFirst) assert.ok(sweeper.sweepAngle >= 1.18 - 1e-9);
      }
    }
    for (let i = 1; i < arcs.length; i++) if (arcs[i].direction === arcs[i - 1].direction) sameDirectionPairs++;
  }
  assert.equal(openings.size, 3); assert.ok(sameDirectionPairs > 100);
  assert.ok(laterSharpFirst >= 25 && laterSweeperFirst >= 25);
});

test('returning to Elm Vale varies when the pair comes and preserves the final Gold approach', () => {
  for (const [seed, visit, first, sameSide] of [[0, 30, 34, false], [1, 30, 32, false], [2, 48, 50, true], [7, 66, 68, true]]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    const road = track.extendTrack(s.segments, 130, 15000, seed);
    const exits = road.filter(segment => segment.type === 'straight' && segment.bendCount > visit && segment.bendCount <= visit + 6);
    assert.deepEqual(exits.filter(segment => segment.quickSwitch).map(segment => segment.bendCount), [first]);
    const gold = exits.at(-1);
    assert.equal(gold.bendCount, visit + 6);
    assert.ok(gold.goldLine && gold.length >= track.minimumApproachLength(gold.startS, 2));
    if (first === visit + 4) continue;

    const arc = road.find(segment => segment.type === 'arc' && segment.bendCount === first);
    const next = road.find(segment => segment.type === 'arc' && segment.bendCount === first + 1);
    assert.equal(arc.profile, 'sharp');
    assert.equal(next.profile, 'sweeper');
    assert.equal(arc.direction === next.direction, sameSide);
    assert.ok(math.segmentLength(arc) + 6 < math.segmentLength(next));

    let cue, released = -1;
    let reward, poweredCatch;
    for (let tick = 0; tick < 16000 && s.phase === 'playing' && s.turnsCompleted < visit + 7; tick++) {
      const bend = s.segments[s.activeArcIndex];
      if (bend?.type === 'arc' && (bend.bendCount === first || bend.bendCount === first + 1) &&
          bend.id > s.lastScoredTurnId && s.pathS >= bend.startS) {
        if (bend.id !== released) {
          game.hold();
          if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) cue ??= tick;
          if (cue !== undefined && tick - cue >= 5) { game.release(); released = bend.id; cue = undefined; }
        }
      } else control(game);
      game.step();
      if (s.turnsCompleted === first + 1) reward = s.lastTurn.linkedLaunch;
      if (s.swing.engaged && s.swing.turnId === next.id && s.speed > s.paceSpeed * 1.05) poweredCatch = true;
    }
    assert.equal(poweredCatch, true);
    assert.equal(reward, true);
    assert.equal(s.turnsCompleted, visit + 7);
  }
});

test('sharp bends need more turning force and readiness accounts for the following straight', () => {
  const light = nearExit({ progress: 0.5, radius: 52, sweep: 0.5 });
  const sharp = nearExit({ progress: 0.5, radius: 22, sweep: 1.2 });
  light.state.swing.tension = 1; sharp.state.swing.tension = 1;
  light.step(); sharp.step();
  assert.ok(sharp.state.turnRate > light.state.turnRate * 2);
  const tooEarly = nearExit({ progress: 0.82, sweep: 1.2 }); tooEarly.step();
  assert.equal(tooEarly.state.swing.releaseWindow, true); assert.equal(tooEarly.state.swing.releaseReady, false);
  const aimed = nearExit({ progress: 0.99, sweep: 1.2 }); aimed.step();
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

test('a clean early lift adds speed before it pays and only pulls once per turn', () => {
  const aligned = () => {
    const game = nearExit({ progress: .91 });
    const s = game.state;
    s.heading = s.segments[s.activeArcIndex].endHeading;
    s.previousPose.heading = s.heading;
    return game;
  };
  const game = aligned(), s = game.state, heading = s.heading;
  game.release();
  assert.ok(s.events.at(-1).kick);
  assert.equal(s.slingshots, 0);
  assert.equal(s.launchChain, 0);
  game.step();
  assert.ok(s.speed >= s.paceSpeed * (1 + C.RELEASE_KICK_MIN_RATIO - 1e-9));
  assert.equal(s.turnRate, 0);
  assert.equal(s.heading, heading);
  assert.equal(s.burstRemaining, 0);
  assert.equal(s.slingshots, 0);
  for (let i = 0; i < 20 && s.slingshots === 0; i++) game.step();
  assert.equal(s.slingshots, 1);
  assert.equal(s.launchChain, 1);
  game.step();
  assert.ok(s.speed >= s.paceSpeed * (1 + C.BURST_SPEED_RATIO - 1e-9));

  for (const variant of ['regrip', 'cancel', 'pause', 'practice', 'late']) {
    const interrupted = variant === 'late' ? nearExit() : aligned();
    const state = interrupted.state;
    if (variant === 'practice') state.mode = 'practice';
    interrupted.release();
    if (variant === 'regrip') { interrupted.hold(); interrupted.release(); }
    if (variant === 'cancel') interrupted.release(false);
    if (variant === 'pause') {
      interrupted.pause(); interrupted.resume();
      while (state.phase === 'paused') interrupted.step();
    }
    interrupted.step();
    assert.equal(state.speed, state.paceSpeed, variant);
    const kicks = state.events.filter(event => event.type === 'release' && event.kick);
    assert.equal(kicks.length, variant === 'practice' || variant === 'late' ? 0 : 1, variant);
  }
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

test('a Close call follows the actual wheel and interruption clears a pending payoff', () => {
  const { WHEELS, wheelClearances, wheelPoint } = load(root + 'track/wheelContacts.ts');
  for (const [seed, aim, delay, interruption] of [[2, 7, 0], [42, 8, .25], [2, 7, 0, 'cancel'], [42, 8, .25, 'pause']]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, poses = [], clearances = [];
    let firstReleased = false, interrupted = false, award;
    for (let tick = 0; tick < 600 && s.phase === 'playing' && !award; tick++) {
      const arc = s.segments[s.activeArcIndex];
      if (s.turnsCompleted === 0) {
        if (!firstReleased && arc?.type === 'arc' && s.pathS >= arc.startS + delay) {
          const remaining = math.normalizeAngle(arc.endHeading + aim * .014 * arc.direction - s.heading) * arc.direction;
          if (remaining > 0) game.hold();
          else { game.release(); firstReleased = true; }
        } else game.release();
      } else control(game);
      poses.push({ x: s.carX, z: s.carZ, heading: s.heading });
      game.step();
      award = s.events.find(e => e.type === 'closeCall');
      if (interruption && !interrupted && s.edgeRecovery.recoveryTime > 0 && s.turnsCompleted === 2) {
        if (interruption === 'pause') {
          game.pause(); game.resume();
          while (s.phase === 'paused') game.step();
        } else game.release(false);
        interrupted = true;
        assert.equal(s.edgeRecovery.closestWheel, -1);
      }
    }
    assert.equal(s.phase, 'playing');
    if (interruption) {
      assert.equal(interrupted, true);
      assert.equal(s.closeCalls, 0);
      continue;
    }
    assert.equal(s.closeCalls, 1);
    assert.equal(award.points, 20);
    assert.equal(award.turnId, s.lastTurn.turnId);
    assert.equal(s.lastTurn.points, 60);
    assert.equal(s.multiplier, 1);
    assert.equal(award.wheel, 'front left');
    assert.equal(award.side, -1);
    const wheel = WHEELS.find(w => w.name === award.wheel), prior = poses.at(-4);
    assert.deepEqual(award.from, wheelPoint(prior.x, prior.z, Math.cos(prior.heading), Math.sin(prior.heading), wheel));
    assert.deepEqual(award.point, wheelPoint(s.carX, s.carZ, Math.cos(s.heading), Math.sin(s.heading), wheel));
    assert.ok(wheelClearances(s.carX, s.carZ, s.heading, s.segments, s.currentSegmentIndex, clearances) >= .75);
  }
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

test('precise releases can still launch out of short bends at 150 km/h and above', () => {
  // These two light bends used to lose the entire safe window before reaching
  // full charge, even after holding beyond the centred release.
  for (const { seed, bend } of [{ seed: 10, bend: 79 }, { seed: 50, bend: 126 }]) {
    const game = new GameEngine(); game.start(seed);
    const state = game.state;
    let released = false;
    for (let step = 0; step < 60 * 300 && state.phase === 'playing' && state.turnsCompleted < bend; step++) {
      const road = state.segments[state.activeArcIndex];
      const held = state.swing.engaged;
      control(game);
      if (road?.type === 'arc' && road.bendCount === bend && held && !state.inputHeld) {
        assert.ok(state.paceSpeed * 3.6 > 150);
        assert.equal(state.swing.releaseReady, true);
        assert.ok(state.swing.chargedTime >= C.CHARGE_SECONDS);
        assert.equal(state.swing.releaseCandidate, true);
        released = true;
      }
      game.step();
    }
    assert.equal(released, true, `road ${seed}, bend ${bend}`);
    assert.equal(state.phase, 'playing');
    assert.equal(state.turnsCompleted, bend);
    assert.equal(state.lastTurn.quality, 'perfect');
    assert.equal(state.lastTurn.slingshot, true);
  }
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

test('road lighting follows the seed and recolours the same mounted field material', () => {
  const { DAYLIGHT, roadLight } = load(root + 'scene/roadLight.ts');
  const { pastureMaterial } = load(root + 'track/surfaces.ts');
  const game = new GameEngine();
  assert.equal(roadLight(game.state), DAYLIGHT);
  const looks = new Set(), grass = pastureMaterial(), colorNode = grass.material.colorNode;
  for (let seed = 0; seed < 100; seed++) {
    game.start(seed);
    const lighting = roadLight(game.state);
    looks.add(lighting);
    grass.setPalette(lighting.field);
    assert.equal(grass.material.colorNode, colorNode);
    game.setSettings({ quality: 'low', reducedMotion: true });
    game.step();
    assert.equal(roadLight(game.state), lighting);
    game.start(seed);
    assert.equal(roadLight(game.state), lighting);
  }
  game.startPractice(2);
  assert.equal(roadLight(game.state), DAYLIGHT);
  assert.equal(looks.size, 3);
  grass.material.dispose();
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

test('phone framing shows the opening winch before the catch and pans smoothly between winches', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { ANCHOR_SOCKET } = load(root + 'track/anchorRig.ts');
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    for (let seed = 0; seed < 100; seed++) {
      const game = new GameEngine(), rig = new CameraRig();
      const camera = new THREE.PerspectiveCamera(64, size.width / size.height, .1, 280);
      game.start(seed);
      const s = game.state;
      const firstConnector = s.segments[2].quickSwitch;
      const car = new THREE.Vector3(), previous = new THREE.Vector3(), winch = new THREE.Vector3();
      for (let frame = 0; s.phase === 'playing' && s.turnsCompleted < 12; frame++) {
        const pose = game.renderPose();
        rig.update(camera, size, s, pose, 1 / 60);
        camera.updateMatrixWorld();
        car.set(pose.x, .55, pose.z).project(camera);
        if (frame > 0) {
          assert.ok(Math.hypot(car.x - previous.x, car.y - previous.y) < .054,
            `screen pan jumped after bend ${s.turnsCompleted} on road ${seed} at ${size.width}px`);
        }
        previous.copy(car);
        const firstCatch = s.turnsCompleted === 0;
        const secondCatch = firstConnector && s.turnsCompleted === 1 && s.swing.engaged &&
          s.swing.cornerProgress > .12 && s.swing.cornerProgress < .91;
        if (firstCatch || secondCatch) {
          const anchor = math.currentAnchor(s);
          const station = stationPosition(anchor);
          winch.set(station.x, ANCHOR_SOCKET[1], station.z).project(camera);
          assert.ok(Math.abs(winch.x) < (firstCatch ? .88 : .91) && winch.y > -.49 && winch.y < .66 && Math.abs(winch.z) <= 1,
            `winch ${anchor.bendCount} offscreen on road ${seed} at ${size.width}px, frame ${frame}`);
        }
        control(game); game.advance(1 / 60);
      }
      assert.equal(s.turnsCompleted, 12);
    }
  }
});

test('Overdrive increases the projected shoulder motion with full motion enabled', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 720 }]) {
    const game = new GameEngine(); game.start(42);
    const s = game.state;
    const camera = new THREE.PerspectiveCamera(64, size.width / size.height, .1, 280);
    const quietCamera = camera.clone(), rig = new CameraRig(), quietRig = new CameraRig();
    let launchTime = Infinity, projectionGain = 0;
    for (let frame = 0; frame < 900 && s.phase === 'playing'; frame++) {
      control(game); game.step();
      const pose = game.renderPose();
      rig.update(camera, size, s, pose, 1/60);
      quietRig.update(quietCamera, size, { ...s, settings: { ...s.settings, reducedMotion: true } }, pose, 1/60);
      if (s.overdriveActive) launchTime = Math.min(s.elapsed, launchTime);
      if (s.elapsed < launchTime + .34) continue;
      const dx = Math.cos(pose.heading), dz = Math.sin(pose.heading);
      const a = new THREE.Vector3(pose.x - 2*dx - 5.3*dz, .015, pose.z - 2*dz + 5.3*dx);
      const b = new THREE.Vector3(a.x + dx, a.y, a.z + dz);
      function projectedLength(view) {
        view.updateMatrixWorld();
        const first = a.clone().project(view), second = b.clone().project(view);
        return Math.hypot((first.x - second.x) * size.width, (first.y - second.y) * size.height);
      }
      projectionGain = projectedLength(camera) / projectedLength(quietCamera);
      break;
    }
    assert.ok(projectionGain > 1.08, `Overdrive shoulder motion at ${size.width}px`);
  }
});

test('the crash view gives Retry space beside the wreck and wheel marker on small screens', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { Wreck } = load(root + 'crash/wreck.ts');
  for (const size of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) for (const seed of [7, 42]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, rig = new CameraRig();
    const camera = new THREE.PerspectiveCamera(64, size.width / size.height, .1, 280);
    while (s.phase === 'playing') {
      game.step();
      rig.update(camera, size, s, game.renderPose(), 1 / 60);
    }
    assert.ok(s.crashContact);
    const wreck = new Wreck(s.crashContact, []), point = s.crashContact.point;
    for (let frame = 0; frame < 48; frame++) {
      game.step(); wreck.advanceTo(s.crashElapsed);
      rig.update(camera, size, s, wreck, 1 / 60);
    }
    camera.updateMatrixWorld();
    for (const p of [new THREE.Vector3(wreck.x, .6, wreck.z), new THREE.Vector3(point.x, .04, point.z)]) {
      p.project(camera);
      assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1);
      assert.ok(size.width < size.height ? p.y > .1 : p.x < .04);
    }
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
    assert.equal(live.size, 5); // position, normal, color, grain UV and indices
    assert.equal(geometry.drawRange.count, (points.length - 1) * 6);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      assert.ok(Math.abs(original.position.getX(i * 2) - (p.x - Math.sin(p.heading) * 4)) < 0.001);
      assert.ok(Math.abs(original.position.getZ(i * 2) - (p.z + Math.cos(p.heading) * 4)) < 0.001);
      assert.equal(original.normal.getY(i * 2), 1);
    }
    segments = track.extendTrack(segments, 1, 0, 42).slice(1);
  }
  assert.equal(allocations, 5, 'no new GPU attribute allocations as the map advances or resets');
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

test('the body leans with corner load and returns smoothly after release at each frame rate', () => {
  const { BodyRoll } = load(root + 'car/bodyRoll.ts');
  let at60;
  for (const fps of [60, 30, 120]) {
    const sharp = new BodyRoll(), light = new BodyRoll(), mirrored = new BodyRoll();
    for (let frame = 0; frame < fps; frame++) {
      sharp.update(.9, 20, 1 / fps);
      light.update(.36, 16, 1 / fps);
      mirrored.update(-.9, 20, 1 / fps);
    }
    assert.ok(-sharp.angle > Math.abs(light.angle) * 2.5);
    assert.equal(mirrored.angle, -sharp.angle);
    const loaded = sharp.angle;
    const samples = [];
    for (let frame = 1; frame <= fps * .5; frame++) {
      sharp.update(0, 20, 1 / fps);
      if (frame === 1) assert.ok(sharp.angle / loaded > .8, 'releasing preserves the first frame of chassis load');
      if (frame === fps / 10 || frame === fps / 5 || frame === fps / 2) samples.push(sharp.angle);
    }
    assert.ok(samples[0] < 0);
    assert.ok(samples[1] > 0 && samples[1] < .009, 'the body briefly rises on the loaded side');
    assert.ok(Math.abs(samples[2]) < .001);
    if (fps === 60) at60 = samples;
    else for (let i = 0; i < samples.length; i++) assert.ok(Math.abs(samples[i] - at60[i]) < 1e-10);
    sharp.reset();
    sharp.update(0, 20, 1 / fps);
    assert.equal(sharp.angle, 0);
    mirrored.reset();
    sharp.recover(-1);
    mirrored.recover(1);
    for (let frame = 1; frame <= fps / 2; frame++) {
      sharp.update(0, 20, 1 / fps);
      mirrored.update(0, 20, 1 / fps);
      assert.equal(sharp.angle, -mirrored.angle);
      if (frame === fps / 10) assert.ok(sharp.angle > .02 && sharp.angle < .023);
    }
    assert.ok(Math.abs(sharp.angle) < .001);
  }
});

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
      'react-native': { AssetRegistry: { getAssetByID: id => metadata[id] } },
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
        if (road.type === 'arc') {
          const station = stationPosition(road);
          assert.ok(Math.hypot(tree.x - station.x, tree.z - station.z) >= 5 + radius);
        }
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
          if (road.type === 'arc') {
            const station = stationPosition(road);
            assert.ok(Math.hypot(building.x - station.x, building.z - station.z) >= building.radius + 6);
          }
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
      const center = stationPosition(s.segments[s.swing.anchorIndex]);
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

test('the launch wake stays on the driven path and lights only the new stroke at a Gold Line', () => {
  const { BurstWakeGeometry } = load(root + 'car/burstWakeGeometry.ts');
  const { wheelPoint, WHEELS } = load(root + 'track/wheelContacts.ts');
  const game = new GameEngine(); game.start(42);
  const s = game.state, wake = new BurstWakeGeometry();
  const { geometry } = wake;
  const { position, color } = geometry.attributes;
  const index = geometry.index;
  s.speed = s.paceSpeed * 1.26;
  s.burstRemaining = 1;
  s.overdriveActive = true;
  const start = { x: 0, z: 0, heading: 0 };
  assert.equal(wake.update(s, start), false, 'the wake grows from the first wheel position');
  s.elapsed = 1 / 60;
  assert.equal(wake.update(s, { x: .3, z: .05, heading: .19 }), true);
  const rearCenters = () => [1, 4].map(vertex => [position.getX(vertex), position.getZ(vertex)]);
  const before = rearCenters();
  const warm = Array.from(color.array.slice(4, 7));
  s.elapsed = 2 / 60;
  s.goldKickRemaining = C.GOLD_LINE_KICK_SECONDS;
  const next = { x: .6, z: .12, heading: .24 };
  wake.update(s, next);
  assert.deepEqual(rearCenters(), before);
  assert.deepEqual(Array.from(color.array.slice(4, 7)), warm);
  assert.ok(color.getY(13) > color.getY(1), 'only the new segment takes on the brighter Gold color');
  const rear = wheelPoint(next.x, next.z, Math.cos(next.heading), Math.sin(next.heading), { ...WHEELS[2], fore: WHEELS[2].fore - .55 });
  assert.ok(Math.abs(position.getX(13) - rear.x) < 1e-6);
  assert.ok(Math.abs(position.getZ(13) - rear.z) < 1e-6);

  s.elapsed = 3 / 60; s.burstRemaining = 0; s.goldKickRemaining = 0; s.overdriveActive = false;
  wake.update(s, next);
  const fadedLength = geometry.drawRange.count;
  assert.ok(fadedLength > 0 && color.getW(1) < color.getW(13));
  s.elapsed = 4 / 60; s.burstRemaining = 1;
  wake.update(s, { x: 1.2, z: .3, heading: .32 });
  assert.equal(geometry.drawRange.count, fadedLength, 'a new boost leaves a break after coasting');
  for (let step = 5; step < 180; step++) {
    s.elapsed = step / 60;
    wake.update(s, { x: step * .3, z: .3, heading: 0 });
    assert.ok(geometry.drawRange.count <= index.count);
  }
  assert.equal(geometry.attributes.position, position);
  assert.equal(geometry.attributes.color, color);
  assert.equal(geometry.index, index);
  const version = position.version;
  s.phase = 'paused';
  assert.equal(wake.update(s, next), true);
  assert.equal(position.version, version);
  s.settings.reducedMotion = true;
  assert.equal(wake.update(s, next), false);
  s.settings.reducedMotion = false;
  game.start(7);
  assert.equal(wake.update(game.state, start), false);
  geometry.dispose();
});

test('two banked launches leave a stronger tyre wake before Overdrive', () => {
  const { BurstWakeGeometry } = load(root + 'car/burstWakeGeometry.ts');
  for (const [seed, secondWidth] of [[42, .48], [1, .54]]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, wake = new BurstWakeGeometry();
    const { geometry } = wake;
    const { position, color } = geometry.attributes;
    const widths = new Map();
    const cores = new Map();
    for (let tick = 0; tick < 900 && s.phase === 'playing' && s.turnsCompleted < 4; tick++) {
      control(game);
      game.step();
      if (!wake.update(s, { x: s.carX, z: s.carZ, heading: s.heading }) || s.swing.releaseCandidate ||
          s.burstRemaining <= .28 || s.speed <= s.paceSpeed * 1.14 || widths.has(s.turnsCompleted)) continue;
      const last = Math.max(...geometry.index.array.subarray(0, geometry.drawRange.count));
      const width = Math.hypot(position.getX(last) - position.getX(last - 2), position.getZ(last) - position.getZ(last - 2));
      widths.set(s.turnsCompleted, Math.round(width * 100) / 100);
      cores.set(s.turnsCompleted, { red: color.getX(last - 1), blue: color.getZ(last - 1) });
    }
    assert.deepEqual([...widths.values()], [.36, secondWidth, .56]);
    assert.ok(cores.get(2).blue > cores.get(2).red, 'the second trail stays in the cool launch palette');
    assert.ok(cores.get(3).red > cores.get(3).blue, 'gold appears on the verified Overdrive');
    geometry.dispose();
  }
});

test('the Overdrive flares follow earned power with the game muted and give reduced motion a steady signal', () => {
  const { createOverdriveFlare, updateOverdriveFlare } = load(root + 'car/overdriveFlare.ts');
  const flare = createOverdriveFlare();
  const geometry = flare.geometry, positions = geometry.attributes.position;
  const game = new GameEngine(); game.start(42); game.setSettings({ sound: false });
  const s = game.state;
  let pose;
  for (let tick = 0; tick < 900 && s.phase === 'playing' && !flare.visible; tick++) {
    control(game);
    game.step();
    pose = game.renderPose();
    updateOverdriveFlare(flare, s, pose);
    if (s.turnsCompleted < 3) assert.equal(flare.visible, false);
  }
  assert.equal(s.overdrives, 1);
  assert.equal(flare.visible, true);
  assert.equal(flare.position.x, pose.x);
  assert.equal(flare.position.z, pose.z);
  assert.equal(flare.rotation.y, -pose.heading);
  assert.ok(flare.material.opacity > .9);
  assert.equal(positions.count, 24);

  game.setSettings({ reducedMotion: true });
  updateOverdriveFlare(flare, s, pose);
  assert.equal(flare.visible, true);
  const reducedScale = flare.scale.x, reducedOpacity = flare.material.opacity;
  s.speed = s.paceSpeed * 1.1;
  updateOverdriveFlare(flare, s, pose);
  assert.equal(flare.scale.x, reducedScale);
  assert.equal(flare.material.opacity, reducedOpacity);
  game.pause();
  updateOverdriveFlare(flare, s, pose);
  assert.equal(flare.visible, true);
  assert.equal(flare.material.opacity, reducedOpacity);
  game.start(42);
  updateOverdriveFlare(flare, game.state, game.renderPose());
  assert.equal(flare.visible, false);
  assert.equal(flare.geometry.attributes.position, positions);
  geometry.dispose();
  flare.material.dispose();
});

test('an aligned lift unloads the tyres before the first launch pays and stops drawing on a regrip', () => {
  const { BurstWakeGeometry } = load(root + 'car/burstWakeGeometry.ts');
  const wake = new BurstWakeGeometry();
  const game = new GameEngine();
  for (const regrip of [false, true]) {
    game.start(42);
    const s = game.state;
    const sample = () => wake.update(s, { x: s.carX, z: s.carZ, heading: s.heading });
    game.hold();
    for (let tick = 0; tick < 480 && !(s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS); tick++) game.step();
    assert.equal(s.swing.releaseReady, true);
    assert.equal(sample(), false);
    game.release();
    assert.equal(s.events.at(-1).aligned, true);
    sample();
    game.step();
    assert.equal(s.burstRemaining, 0);
    assert.equal(s.slingshots, 0);
    assert.equal(sample(), true);
    assert.equal(wake.geometry.drawRange.count, 24);
    if (regrip) {
      game.hold();
      assert.equal(s.swing.engaged, true);
      game.step();
      assert.equal(s.swing.releaseCandidate, false);
      assert.equal(s.slingshots, 0);
      sample();
      assert.equal(wake.geometry.drawRange.count, 24, 'the existing scuff fades without adding another segment');
    } else {
      for (let tick = 0; tick < 60 && s.slingshots === 0; tick++) { game.step(); sample(); }
      assert.equal(s.slingshots, 1);
      assert.ok(s.burstRemaining > 0);
    }
  }
  wake.geometry.dispose();
});

test('a charged release sends a recoil wave toward the car and keeps its success color tied to verification', () => {
  const THREE = require('three/webgpu');
  const { createTowCable, updateTowCable, CABLE_POINTS } = load(root + 'car/towCable.ts');
  const cable = createTowCable();
  const pose = { start: new THREE.Vector3(0, 1, 0), end: new THREE.Vector3(41, 1.63, 0),
    camera: new THREE.Vector3(4, 20, -12), cameraUp: new THREE.Vector3(0, 1, 0), viewScale: .002,
    extension: .76, tension: .35, time: 1, release: .25, attachAge: 1, reducedMotion: false, signal: 'charged' };
  const peak = () => cable.pulse.indexOf(Math.max(...cable.pulse)) / (CABLE_POINTS - 1);
  const deflection = () => Math.max(...cable.centers.filter((_, index) => index % 3 === 2).map(Math.abs));
  const ink = new THREE.Color();
  function sample() {
    const color = cable.geometry.attributes.color, vertex = Math.round(peak() * (CABLE_POINTS - 1)) * 4 + 1;
    return ink.setRGB(color.getX(vertex), color.getY(vertex), color.getZ(vertex));
  }
  updateTowCable(cable, pose);
  const smallFlick = deflection();
  updateTowCable(cable, { ...pose, releaseEnergy: 1 });
  const firstPeak = peak();
  assert.ok(firstPeak > .65 && deflection() > smallFlick * 4);
  assert.ok(sample().r > sample().b, 'charge and release stay warm before verification');
  updateTowCable(cable, { ...pose, release: .65, releaseEnergy: 1, payoff: 'launch' });
  assert.ok(firstPeak - peak() > .38 && peak() < .32, 'the snap travels from the clasp toward the car');
  assert.ok(sample().b > sample().r);
  updateTowCable(cable, { ...pose, release: .65, releaseEnergy: 1, payoff: 'overdrive' });
  assert.ok(sample().r > sample().b);
  updateTowCable(cable, { ...pose, release: .65, releaseEnergy: 1, payoff: 'launch', reducedMotion: true });
  assert.equal(deflection(), 0); assert.ok(cable.pulse.every(value => value === 0));
  assert.ok(sample().b > sample().r, 'reduced motion keeps the static launch color');
  cable.geometry.dispose();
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
      const station = stationPosition(arc);
      assert.equal(distanceToSlingSweep(station, arc), 0);
      for (let sample = 0; sample <= 20; sample++) {
        const pose = math.segmentPose(arc, math.segmentLength(arc) * sample / 20);
        const middle = { x: (pose.x + station.x) / 2, z: (pose.z + station.z) / 2 };
        assert.ok(distanceToSlingSweep(middle, arc) < 1e-7);
        for (const prop of props) {
          const dx = pose.x - station.x, dz = pose.z - station.z;
          const along = Math.max(0, Math.min(1, ((prop.x - station.x) * dx + (prop.z - station.z) * dz) / (dx * dx + dz * dz)));
          assert.ok(Math.hypot(prop.x - station.x - along * dx, prop.z - station.z - along * dz) >= prop.radius + 1 - 1e-7,
            `seed ${seed}, turn ${arc.id}: props must clear the whole cable, not just its anchor`);
        }
      }
    }
  }
  assert.equal(seen.size, 2);
});

test('seed 7 and 42 keep the car readable through twelve bends at each screen size', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  for (const [width,height] of [[320,568],[390,844],[768,1024],[1200,800]]) for (const seed of [7,42]) {
    const game = new GameEngine(); game.start(seed);
    const camera = new THREE.PerspectiveCamera(64,width/height,.1,280), rig = new CameraRig();
    const nose = new THREE.Vector3(), tail = new THREE.Vector3(), winch = new THREE.Vector3();
    const yard = load(root+'track/buildingPlacement.ts').createBuildingPlacements(game.state.segments,seed)
      .find(b => b.variant === 5 && b.id.includes(':yard:'));
    let smallest = Infinity, millFrames = 0, swingFrames = 0, visibleWinchFrames = 0;
    while (game.state.phase === 'playing' && game.state.turnsCompleted < 12) {
      control(game); game.advance(1/60);
      const p = game.renderPose();
      rig.update(camera,{width,height},game.state,p,1/60); camera.updateMatrixWorld();
      const dx = Math.cos(p.heading)*1.9, dz = Math.sin(p.heading)*1.9;
      nose.set(p.x+dx,.6,p.z+dz).project(camera); tail.set(p.x-dx,.6,p.z-dz).project(camera);
      const { swing } = game.state;
      if (height > width && swing.engaged && swing.cornerProgress >= .16 && swing.cornerProgress <= .9) {
        const anchor = math.currentAnchor(game.state);
        assert.equal(anchor.id, swing.turnId);
        const station = stationPosition(anchor);
        winch.set(station.x, 1.5, station.z).project(camera);
        swingFrames++;
        if (Math.abs(winch.x) <= .91 && Math.abs(winch.y) <= .8 && Math.abs(winch.z) <= 1) visibleWinchFrames++;
      }
      if (game.state.turnsCompleted === 6 && width===390) {
        const hub = new THREE.Vector3(yard.x,5.25,yard.z).project(camera);
        if (Math.abs(hub.x)<.95 && Math.abs(hub.y)<.86) millFrames++;
      }
      smallest = Math.min(smallest,Math.hypot((nose.x-tail.x)*width/2,(nose.y-tail.y)*height/2));
    }
    assert.equal(game.state.turnsCompleted,12);
    if (width===390) assert.ok(millFrames>=60,'windmill visible on the recovery straight for at least a second');
    if (height > width) assert.ok(visibleWinchFrames >= swingFrames * .985 && swingFrames > 100, `winch on road ${seed} at ${width}px`);
    assert.ok(smallest >= 28, 'projected car length '+smallest+' px at '+width+' px, seed '+seed);
  }
});

test('Mill Farm keeps a barn, silo and turning mill together beyond bend six across 100 seeds', () => {
  const {createBuildingPlacements} = load(root+'track/buildingPlacement.ts');
  const {roadsideItems,district,FENCE_POST_OFFSET} = load(root+'track/roadsidePlacement.ts');
  let sameDirection = 0, rightLeft = 0, leftRight = 0;
  const finishLengths = new Map();
  for (let seed=0; seed<100; seed++) {
    const road = track.generateInitialTrack(seed), arcs = road.filter(seg=>seg.type==='arc');
    const yard = createBuildingPlacements(road,seed).filter(b=>b.id.includes(':yard:'));
    assert.deepEqual(yard.map(b=>b.variant).sort(),[2,5]);
    assert.ok(yard.every(b=>b.low));
    assert.ok(Math.abs(Math.hypot(yard[0].x-yard[1].x,yard[0].z-yard[1].z)-13)<1e-8);
    assert.equal(district(6,seed),0);
    assert.equal(new Set([district(6,seed),district(12,seed),district(18,seed)]).size,3);
    const items=roadsideItems(road,seed);
    assert.ok(items.some(p=>p.kind==='gate')); assert.ok(items.some(p=>p.kind==='bird'));
    for (const p of items) assert.ok(road.every(seg=>math.distanceToSegment(p,seg)>6));
    const panels = items.filter(p => p.segment === arcs[5].id && p.kind === 'fence');
    assert.equal(panels.length, 3);
    const finish = arcs[5];
    const pull = Math.round(10 * math.segmentLength(finish) / track.expectedPaceAtS(finish.startS));
    finishLengths.set(pull, (finishLengths.get(pull) ?? 0) + 1);
    for (const p of panels) for (const end of [-1, 1]) {
      const post = { x: p.x + Math.cos(p.angle) * FENCE_POST_OFFSET * end, z: p.z + Math.sin(p.angle) * FENCE_POST_OFFSET * end };
      assert.ok(road.every(seg => math.distanceToSegment(post, seg) >= 6.1));
    }
    if(arcs.slice(1,6).some((arc,i)=>arc.direction===arcs[i].direction))sameDirection++;
    if(arcs[4].direction===1 && arcs[5].direction===-1)rightLeft++;
    if(arcs[4].direction===-1 && arcs[5].direction===1)leftRight++;
  }
  assert.ok(sameDirection>30 && rightLeft>20 && leftRight>20);
  assert.deepEqual([...finishLengths.keys()].sort((a,b)=>a-b), [16,18,21]);
  assert.ok([...finishLengths.values()].every(count => count >= 20));
});

test('record parking selects passed, rendered landmarks and composes the farmstead in portrait', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { selectRecordParking } = load(root + 'scene/recordParking.ts');
  const { visibleScenery, visibleTrackSegments, sceneryNeighborhood } = load(root + 'track/visibleScenery.ts');
  for (let seed = 0; seed < 100; seed++) {
    const engine = new GameEngine(); engine.start(seed);
    const fullRoad = track.extendTrack(engine.state.segments, 30, 0, seed);
    const farm = fullRoad.findIndex(segment => segment.type === 'straight' && segment.bendCount === 6);
    const segments = fullRoad.slice(farm - 3, farm + 13);
    const currentSegmentIndex = 3;
    const recovery = segments[currentSegmentIndex];
    const roadState = { segments, currentSegmentIndex, seed, crashContact: { side: -1 } };
    const early = selectRecordParking({ ...roadState, furthestPathS: recovery.startS + .5 });
    assert.ok(!early.landmark?.id.includes(':yard:'), 'the mill is still ahead');
    const passed = recovery.startS + Math.min(recovery.length - 1, 45);
    const parking = selectRecordParking({ ...roadState, furthestPathS: passed });
    assert.equal(parking.place, 'Mill Farm');
    assert.equal(parking.dustSide, -1);
    assert.ok(parking.landmark?.id.includes(':yard:'));
    const placement = { segments, currentSegmentIndex: parking.segmentIndex };
    const { houses } = visibleScenery(visibleTrackSegments(placement), sceneryNeighborhood(placement), seed);
    assert.ok(houses.some(house => house.low && house.id === parking.landmark.id));
    assert.ok(recovery.startS + math.projectRoadDistance(parking.landmark, recovery) <= passed);
    assert.ok(parking.pathS <= passed);
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1280, 720]]) {
      const camera = new THREE.PerspectiveCamera(58, width / height, .1, 280), rig = new CameraRig();
      rig.update(camera, { width, height }, { ...engine.state, phase: 'menu' }, parking.pose, 1 / 60, false, parking.landmark);
      camera.updateMatrixWorld();
      const car = new THREE.Vector3(parking.pose.x, .62, parking.pose.z).project(camera);
      const mill = new THREE.Vector3(parking.landmark.x, parking.landmark.height, parking.landmark.z).project(camera);
      if (height > width) {
        assert.ok(Math.abs(car.x) < .5 && car.y > (height < 680 ? .16 : -.18));
        assert.ok(Math.abs(mill.x) < .5 && mill.y > car.y && mill.y <= (height < 680 ? .66 : .56));
      } else {
        assert.ok(car.x > -.5 && car.x < -.13 && car.y > -.7);
        assert.ok(mill.x > -.5 && mill.x < -.1 && mill.y < .65);
      }
    }
  }
});

test('Mill Farm rewards a clean carry, shows a rail graze, and can tip on the end post', () => {
  const { Wreck } = load(root + 'crash/wreck.ts');
  const { visibleScenery, visibleTrackSegments, sceneryNeighborhood } = load(root + 'track/visibleScenery.ts');
  function drive(steer, fps, seed = 42, reduced = false, hasScenery = true) {
    const g = new GameEngine(); g.start(seed); g.setSettings({reducedMotion:reduced,quality:reduced?'low':'high'});
    const carries = new Set();
    // These are replayed inputs at simulation tick boundaries on each render schedule.
    let tick = 0;
    while(g.state.phase==='playing' && g.state.turnsCompleted<8 && tick<6000) {
      for(let sub=0;sub<120/fps;sub++) {
        if(tick%2===0) steer(g);
        g.advance(1/120);tick++;
        if(g.state.carriedTurnId>=0)carries.add(g.state.carriedTurnId);
      }
    }
    const s=g.state, c=s.crashContact;
    const props = hasScenery ? visibleScenery(visibleTrackSegments(s), sceneryNeighborhood(s), seed).kit : [];
    const w=c && new Wreck(c, props);
    if(w) for(let f=1;f<=fps*2;f++)w.advanceTo(f/fps);
    return {turns:s.turnsCompleted, score:s.score, shots:s.slingshots, close:s.closeCalls,
      carries:[...carries], cause:s.crashCause, c, damage:w && [...w.damage], posts:w && [...w.fencePostsHit],
      roll:w?.restRoll, tipped:w?.tipped, loose:w?.loose, skids:w?.skids};
  }
  function firstBend(offset, delay = 0) {
    let released = false;
    return game => {
      const s = game.state, bend = s.segments[s.activeArcIndex];
      if (s.turnsCompleted > 0) control(game);
      else if (bend?.type === 'arc' && s.pathS >= bend.startS + delay) {
        const angleLeft = math.normalizeAngle(bend.endHeading + offset * .014 * bend.direction - s.heading) * bend.direction;
        if (angleLeft > 0 && !released) game.hold();
        else { game.release(); released = true; }
      } else game.release();
    };
  }
  function earlyFifthRelease() {
    let released = false;
    return game => {
      const s = game.state, bend = s.segments[s.activeArcIndex];
      if (released) game.release();
      else if (bend?.type !== 'arc' || bend.bendCount !== 5) control(game);
      else if (s.pathS >= bend.startS + math.segmentLength(bend) * .91) { game.release(); released = true; }
      else if (s.pathS >= bend.startS) game.hold();
    };
  }
  const clean=drive(firstBend(-2),60);
  assert.equal(clean.turns,8);assert.ok(clean.shots>0 && clean.carries.length>0);
  const recovery=drive(firstBend(8,.25),60);assert.ok(recovery.close>0);
  const graze=drive(firstBend(-48),60);
  assert.ok(graze.damage.some(([id,d])=>id.includes('/fence/')&&!d.hard));
  assert.equal(graze.tipped,false);
  const wreckRoad = 42;
  const wreck=drive(earlyFifthRelease(),60,wreckRoad);
  assert.equal(wreck.turns,5);
  assert.equal(wreck.tipped,true);
  assert.equal(Math.abs(wreck.roll),Math.PI/2);
  assert.deepEqual(wreck.damage.map(([id,d])=>[id,d.hard]),[['11/fence/2',true]]);
  assert.deepEqual(wreck.posts.map(([id])=>id),['11/fence/2/end']);
  assert.equal(wreck.c.path.length,33);assert.deepEqual(wreck.c.path.at(-1),wreck.c.point);
  assert.ok(wreck.loose.length<=16);
  assert.ok(wreck.skids.length > 0 && wreck.skids.at(-1).time < graze.skids.at(-1).time);
  assert.deepEqual(drive(earlyFifthRelease(),30,wreckRoad,true),wreck);
  assert.deepEqual(drive(earlyFifthRelease(),120,wreckRoad),wreck);
  const noScenery = drive(earlyFifthRelease(),60,wreckRoad,false,false);
  assert.equal(noScenery.tipped,false);
  assert.equal(noScenery.score,wreck.score);
  assert.deepEqual(noScenery.c,wreck.c);
  assert.deepEqual(noScenery.damage,[]);
});

test('pulling tyre marks follow their own rear wheel paths and load the outside tire', () => {
  const { REAR_WHEELS, writeRearSkid } = load(root + 'car/rearSkid.ts');
  const { wheelPoint } = load(root + 'track/wheelContacts.ts');
  const from = { x: 0, z: 0, heading: 0 };
  for (const direction of [-1, 1]) {
    const arc = track.createArc(from, from.heading, 20, .8, direction);
    const to = math.segmentPose(arc, 2.2);
    const pair = REAR_WHEELS.map(wheel => {
      const mark = {};
      writeRearSkid(mark, from, to, wheel, direction * .8, 30);
      const a = wheelPoint(from.x, from.z, Math.cos(from.heading), Math.sin(from.heading), wheel);
      const b = wheelPoint(to.x, to.z, Math.cos(to.heading), Math.sin(to.heading), wheel);
      const half = (mark.length - .045) / 2;
      const dx = Math.cos(mark.angle) * half, dz = Math.sin(mark.angle) * half;
      assert.ok(Math.hypot(mark.x - dx - a.x, mark.z - dz - a.z) < 1e-9);
      assert.ok(Math.hypot(mark.x + dx - b.x, mark.z + dz - b.z) < 1e-9);
      return mark;
    });
    const [outside, inside] = direction > 0 ? pair : pair.toReversed();
    assert.ok(outside.length > inside.length);
    assert.ok(outside.width > inside.width);
    assert.notEqual(outside.angle, inside.angle);
  }
});

test('wreck tyre traces come from the rendered wheel contacts and stop when the car lifts', () => {
  const THREE = require('three/webgpu');
  const {Wreck, WRECK_STEP, WRECK_SKID_LIMIT} = load(root+'crash/wreck.ts');
  const {WHEELS} = load(root+'track/wheelContacts.ts');
  const contact = {x:0,z:0,heading:.5,velocity:{x:18,z:6},point:{x:1,z:1},path:[],wheel:'front right',side:1,lateralSpeed:4,turnRate:.08};
  const wreck = new Wreck(contact, []);
  wreck.y = 1.2;
  const probe = new THREE.Vector3(), rotation = new THREE.Euler();
  let previous = 0;
  for (let frame = 1; frame <= 240; frame++) {
    wreck.advanceTo(frame * WRECK_STEP);
    if (frame <= 24) assert.equal(wreck.skids.length, 0);
    rotation.set(wreck.pitch, Math.PI / 2 - wreck.heading, wreck.roll, 'YXZ');
    for (; previous < wreck.skids.length; previous++) {
      const mark = wreck.skids[previous], wheel = WHEELS.find(w => w.name === mark.wheel);
      probe.set(-wheel.side, -.56, wheel.fore).applyEuler(rotation);
      assert.ok(probe.y + wreck.y <= .100001);
      const endX = mark.x + Math.cos(mark.angle) * (mark.length - .026) / 2;
      const endZ = mark.z + Math.sin(mark.angle) * (mark.length - .026) / 2;
      assert.ok(Math.hypot(endX - wreck.x - probe.x, endZ - wreck.z - probe.z) < 1e-8);
    }
  }
  assert.ok(wreck.skids.length > 0 && wreck.skids.length <= WRECK_SKID_LIMIT);
  const inverted = new Wreck(contact, []);
  inverted.tipped = true;
  inverted.roll = inverted.restRoll = Math.PI;
  inverted.advanceTo(2);
  assert.equal(inverted.skids.length, 0);
});

test('wreck debris and bales respond only to contacts and stay within their bounded pools', () => {
  const {Wreck} = load(root+'crash/wreck.ts');
  const contact={x:0,z:0,heading:0,velocity:{x:8,z:12},point:{x:1,z:3},path:[],wheel:'front right',side:1,lateralSpeed:9,turnRate:0};
  const item=(id,kind,x,z)=>({id,kind,x,z,angle:0,segment:0,ordinal:0});
  const props=[item('hit','fence',1,2),item('spared','fence',-12,2),item('remote','bale',12,9)];
  const w=new Wreck(contact,props);w.advanceTo(2);
  assert.ok(w.damage.has('hit'));assert.ok(!w.damage.has('spared')&&!w.damage.has('remote'));
  const bale=new Wreck(contact,[item('bale','bale',2,2)]);bale.advanceTo(2);
  assert.equal(bale.loose.length,1);assert.equal(bale.loose[0].kind,'Bale');
  const stopped=JSON.stringify(bale.loose);bale.advanceTo(20);assert.equal(JSON.stringify(bale.loose),stopped);
});

test('the Blender roadside kit exports each contact part with color in a single compact GLB', () => {
  const file=fs.readFileSync(path.resolve(__dirname,'../assets/models/roadside.glb'));
  const manifest=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
  const {KIT}=load(root+'track/roadsidePlacement.ts');
  assert.ok(file.length<150000);assert.equal(manifest.textures?.length??0,0);
  for(const part of KIT) {
    const node=manifest.nodes.find(n=>n.name===part);assert.ok(node,part);
    const mesh=manifest.meshes[node.mesh];assert.equal(mesh.primitives.length,1);
    assert.ok(mesh.primitives[0].attributes.COLOR_0!==undefined);
  }
});

test('each seeded village arrival keeps its clock, shop and workshop together at Low detail', () => {
  const { isVillageArrival, roadsideItems } = load(root + 'track/roadsidePlacement.ts');
  const { createBuildingPlacements } = load(root + 'track/buildingPlacement.ts');
  for (let seed = 0; seed < 100; seed++) {
    const road = track.extendTrack(track.generateInitialTrack(seed), 30, 0, seed);
    const index = road.findIndex(segment => isVillageArrival(segment, seed));
    const entry = road[index];
    assert.equal(entry.bendCount, seed % 2 === 1 ? 7 : 13);
    const window = road.slice(index - 3, index + 12);
    const props = roadsideItems(window, seed).filter(item => item.segment === entry.id);
    const clock = props.find(item => item.kind === 'clock');
    assert.ok(clock && props.some(item => item.kind === 'board'), `road ${seed}`);
    const market = segments => createBuildingPlacements(segments, seed)
      .filter(building => building.id.startsWith(`${entry.id}:market:`));
    const buildings = market(window);
    assert.deepEqual(buildings.map(building => building.variant), [3, 4]);
    assert.deepEqual(buildings, market(road.slice(index - 4, index + 11)));
    const side = item => (item.z - entry.start.z) * Math.cos(entry.startHeading)
      - (item.x - entry.start.x) * Math.sin(entry.startHeading);
    assert.ok(buildings.every(building => building.low && side(building) * side(clock) > 0));
  }
});

test('the first flock wakes for a fast launch and stays perched at ordinary pace or reduced motion', () => {
  const { roadsideItems } = load(root + 'track/roadsidePlacement.ts');
  const { roadsideWake, birdPose } = load(root + 'track/roadsideMotion.ts');
  for (const seed of [7, 42]) for (const mode of ['coast', 'launch', 'reduced']) {
    const game = new GameEngine(); game.start(seed);
    game.setSettings({ reducedMotion: mode === 'reduced' });
    const s = game.state;
    const straight = s.segments.find(segment => segment.type === 'straight' && segment.bendCount === 3);
    const perch = roadsideItems(s.segments, seed).find(item => item.kind === 'bird' && item.segment === straight.id);
    assert.ok(perch);
    let power = 0;
    for (let frame = 0; frame < 1400 && s.phase === 'playing' && s.turnsCompleted < 4; frame++) {
      control(game, mode !== 'coast' || s.segments[s.activeArcIndex]?.bendCount !== 3);
      game.step();
      power = Math.max(power, roadsideWake(perch, s));
    }
    assert.equal(power > 0, mode === 'launch');
    game.pause();
    assert.equal(roadsideWake(perch, s), 0);
  }
  const pose = {};
  assert.ok(birdPose(.1, .8, 0, pose));
  assert.ok(pose.height > 1.18 && pose.outward > 0);
  assert.ok(birdPose(.1, .8, 2, pose));
  assert.equal(pose.height, 1.18);
  assert.equal(birdPose(2, .8, 2, pose), false);
});

test('the recovery flock takes off only after Triple Link and its bank stays off the road', () => {
  const { roadsideItems } = load(root + 'track/roadsidePlacement.ts');
  const { roadsideWake, birdPose } = load(root + 'track/roadsideMotion.ts');
  for (const seed of [7, 42]) {
    function play(mode) {
      const game = new GameEngine(); game.start(seed);
      game.setSettings({ quality: mode === 'low' ? 'low' : 'high', reducedMotion: mode === 'reduced' });
      const s = game.state;
      let perch, awardAt, takeoffAt;
      for (let frame = 0; frame < 2800 && s.phase === 'playing' && s.turnsCompleted < 13; frame++) {
        control(game, mode !== 'broken' || s.segments[s.activeArcIndex]?.bendCount !== 11);
        game.step();
        const straight = s.segments[s.currentSegmentIndex];
        if (straight.type !== 'straight' || straight.bendCount !== 12) continue;
        perch ??= roadsideItems(s.segments, seed).find(item => item.segment === straight.id && item.kind === 'bird');
        assert.equal(perch?.perch?.trigger, 'tripleLink', 'both districts have a checked perch');
        if (s.lastTurn?.tripleLink) awardAt ??= s.elapsed;
        if (roadsideWake(perch, s)) {
          takeoffAt ??= s.elapsed;
          assert.ok(awardAt !== undefined && takeoffAt > awardAt);
        }
      }
      assert.equal(s.turnsCompleted, 13);
      assert.equal(takeoffAt !== undefined, mode === 'full' || mode === 'low');
      if (takeoffAt !== undefined) assert.ok(takeoffAt - awardAt < .55);
      const pose = {};
      for (let i = 0; i < 3; i++) for (let age = 0; age < 1.8; age += 1 / 60) {
        if (!birdPose(age, 1, i, pose, perch.perch)) continue;
        assert.ok(7.25 + pose.outward - .85 > C.ROAD_HALF_WIDTH, 'even the wing tip stays off the road');
      }
      return [s.score, s.distance, s.overdrives, s.slingshots];
    }
    const full = play('full');
    assert.deepEqual(play('low'), full);
    assert.deepEqual(play('reduced'), full);
    play('broken');
  }
});

test('the Mill Farm flock flies on the verified Gold crossing and peels out over the field', () => {
  const { roadsideItems } = load(root + 'track/roadsidePlacement.ts');
  const { roadsideWake, birdPose } = load(root + 'track/roadsideMotion.ts');
  const { goldCatchDistance, goldReleaseReady } = load(root + 'track/exitLine.ts');
  const records = new Map();
  for (const seed of [7, 42, 83]) for (const mode of ['centre', 'gold', 'reduced']) {
    const game = new GameEngine(); game.start(seed);
    game.setSettings({ reducedMotion: mode === 'reduced', quality: mode === 'reduced' ? 'low' : 'high' });
    const s = game.state;
    const exit = s.segments.find(segment => segment.type === 'straight' && segment.bendCount === 6);
    const perch = roadsideItems(s.segments, seed).find(prop => prop.kind === 'bird' && prop.segment === exit.id);
    assert.equal(perch?.perch?.trigger, 'goldLine');
    let catchMark, released = false, crossing, wake;
    for (let tick = 0; tick < 2400 && s.phase === 'playing' && s.turnsCompleted < 7; tick++) {
      const candidate = s.segments[s.nextArcIndex];
      const arc = s.segments[s.activeArcIndex]?.bendCount === 6 ? s.segments[s.activeArcIndex] : candidate;
      if (mode !== 'centre' && s.turnsCompleted === 5 && arc?.bendCount === 6 && s.pathS >= arc.startS - C.ARC_CONTROL_LEAD) {
        if (!released && !s.inputHeld) {
          catchMark ??= goldCatchDistance(s, arc, exit);
          if (s.pathS >= arc.startS + catchMark) game.hold();
        }
        if (s.inputHeld && goldReleaseReady(s)) { game.release(); released = true; }
      } else control(game);
      game.step();
      if (s.goldLines) crossing ??= s.elapsed;
      if (roadsideWake(perch, s)) {
        wake ??= s.elapsed;
        assert.equal(roadsideWake(perch, { ...s, phase: 'paused' }), 0);
        assert.equal(roadsideWake(perch, { ...s, lastGoldLineId: exit.id - 1 }), 0);
      }
    }
    assert.equal(s.turnsCompleted, 7);
    assert.equal(s.goldLines, mode === 'centre' ? 0 : 1);
    assert.equal(wake, mode === 'gold' ? crossing : undefined);
    const result = [s.score, s.speed, s.distance, s.heading];
    if (mode === 'gold') records.set(seed, result);
    if (mode === 'reduced') assert.deepEqual(result, records.get(seed));
  }
  const pose = {}, perch = { height: 1.18, trigger: 'goldLine' };
  for (let i = 0; i < 3; i++) {
    assert.ok(birdPose(.44 + i * .09, 1, i, pose, perch));
    assert.ok(pose.outward < .25 && pose.height > perch.height);
    assert.ok(birdPose(1.40 + i * .09, 1, i, pose, perch));
    assert.ok(pose.outward > 4 && pose.yaw > .8 && pose.height > 3);
    assert.equal(birdPose(2.46 + i * .09, 1, i, pose, perch), false);
  }
});

test('Long Meadow keeps a clear flock site and only a boosted pass raises the sheep', () => {
  const { district, FLOCK_RADIUS, roadsideItems } = load(root + 'track/roadsidePlacement.ts');
  const { roadsideWake, sheepHeadPitch } = load(root + 'track/roadsideMotion.ts');
  const { distanceToSlingSweep } = load(root + 'track/slingClearance.ts');
  for (let seed = 0; seed < 100; seed++) {
    const road = track.extendTrack(track.generateInitialTrack(seed), 30, 0, seed);
    const expectedBend = seed % 2 ? 13 : track.firstTripleLinkStart(seed) === 7 ? 10 : 7;
    const index = road.findIndex(segment => segment.type === 'straight' &&
      segment.bendCount === expectedBend && district(segment.bendCount, seed) === 1);
    const entry = road[index];
    const window = road.slice(index - 3, index + 12);
    const flock = segments => roadsideItems(segments, seed).find(item => item.kind === 'sheep' && item.segment === entry.id);
    const site = flock(window);
    assert.ok(site, `flock on road ${seed}`);
    assert.deepEqual(site, flock(road.slice(index - 4, index + 11)));
    for (const segment of window) {
      assert.ok(math.distanceToSegment(site, segment) >= C.ROAD_HALF_WIDTH + FLOCK_RADIUS);
      if (segment.type === 'arc') assert.ok(distanceToSlingSweep(site, segment) >= FLOCK_RADIUS);
    }
  }

  for (const seed of [2, 7, 42]) for (const mode of ['launch', 'coast', 'reduced']) {
    const game = new GameEngine(); game.start(seed);
    game.setSettings({ reducedMotion: mode === 'reduced' });
    const s = game.state, bend = seed % 2 ? 13 : track.firstTripleLinkStart(seed) === 7 ? 10 : 7;
    const segments = track.extendTrack(s.segments, 30, 0, seed);
    const entry = segments.findIndex(segment => segment.type === 'straight' && segment.bendCount === bend);
    const flock = roadsideItems(segments.slice(entry - 3, entry + 12), seed)
      .find(item => item.kind === 'sheep' && item.segment === segments[entry].id);
    let woke = false;
    while (s.phase === 'playing' && s.turnsCompleted <= bend) {
      control(game, mode !== 'coast' || s.segments[s.activeArcIndex]?.bendCount !== bend);
      game.step();
      woke ||= roadsideWake(flock, s) > 0;
    }
    assert.equal(woke, mode === 'launch');
    assert.equal(s.turnsCompleted, bend + 1);
  }
  const grazing = sheepHeadPitch(-1, .8, 0);
  assert.ok(sheepHeadPitch(.18, .8, 0) > grazing + .8);
  assert.equal(sheepHeadPitch(.18, .8, 2), grazing);
  assert.equal(sheepHeadPitch(2, .8, 2), grazing);
});

test('the early hold waits for the road stripe and a canceled hold leaves no latent pull', () => {
  const buffered = new GameEngine(), atEntry = new GameEngine();
  buffered.start(42); atEntry.start(42); buffered.hold();
  const first = atEntry.state.segments[1];
  assert.equal(math.queuedAnchor(buffered.state).id, first.id);
  assert.equal(buffered.state.events.at(-1).type, 'queueCatch');
  assert.equal(buffered.state.events.at(-1).turnId, first.id);
  buffered.hold();
  assert.equal(buffered.state.events.filter(e => e.type === 'queueCatch').length, 1);
  while (atEntry.state.pathS < first.startS) {
    atEntry.step(); buffered.step();
    assert.equal(buffered.state.heading, atEntry.state.heading);
    assert.equal(buffered.state.carZ, atEntry.state.carZ);
  }
  assert.equal(buffered.state.events.some(e => e.type === 'attach'), false);
  atEntry.hold();
  for (let i=0; i<30; i++) { buffered.step(); atEntry.step(); }
  assert.deepEqual(buffered.renderPose(), atEntry.renderPose());
  assert.equal(buffered.state.events.filter(e=>e.type==='attach').length,1);
  assert.equal(atEntry.state.events.some(e => e.type === 'queueCatch'), false);
  assert.equal(math.queuedAnchor(buffered.state), undefined);

  buffered.start(42); buffered.hold(); buffered.release(false);
  assert.equal(math.queuedAnchor(buffered.state), undefined);
  while (buffered.state.phase==='playing') buffered.step();
  assert.equal(buffered.state.events.some(e=>e.type==='attach'),false);
  assert.equal(buffered.state.crashContact.correction,'grab');

  buffered.start(42); buffered.hold(); buffered.pause();
  assert.equal(buffered.state.inputHeld, false);
  assert.equal(math.queuedAnchor(buffered.state), undefined);
});

test('an early exit that crashes before a queued catch points back to the previous bend', () => {
  const { crashTip } = load(root + 'ui/feedbackPolicy.ts');
  for (const deliberate of [true, false]) {
    const game = new GameEngine(); game.start(10); game.hold();
    const s = game.state;
    const next = s.segments.find(segment => segment.type === 'arc' && segment.bendCount === 2);
    while (s.phase === 'playing' && s.swing.cornerProgress < .70) game.step();
    game.release(deliberate);
    let queuedCatch = false;
    while (s.phase === 'playing' && s.elapsed < 12) {
      if (s.turnsCompleted === 1 && !queuedCatch) {
        game.hold();
        queuedCatch = s.inputHeld;
        assert.equal(s.swing.engaged, false);
      }
      game.step();
    }
    assert.equal(s.phase, 'crashing');
    assert.equal(queuedCatch, true);
    assert.equal(s.turnsCompleted, 1);
    assert.ok(s.pathS < next.startS);
    assert.equal(s.crashCause, 'roadEdge');
    assert.equal(s.crashContact.wheel, 'front right');
    assert.equal(s.crashContact.correction, deliberate ? 'previousLater' : null);
    assert.equal(crashTip(s.crashContact.correction), deliberate ? 'Release a little later on the previous bend.' : null);
  }
});

test('a centred or deliberately queued first launch carries speed into the second swing for the same turn points', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  function play(seed, holdFrames, allowReward = true, queue = 'none') {
    const game = new GameEngine(); game.start(seed); game.hold();
    const s = game.state;
    let cueFrame = -1, releaseHeading, queued = false, peak = 0, feedback = '';
    for (let frame = 0; frame < 420 && s.phase === 'playing' && s.currentSegmentIndex < 3; frame++) {
      if (cueFrame < 0 && s.swing.releaseReady) cueFrame = frame;
      if (cueFrame >= 0 && frame === cueFrame + holdFrames) {
        releaseHeading = s.heading;
        game.release(allowReward);
      }
      if (s.turnsCompleted === 1 && !queued && queue !== 'none') {
        game.hold();
        if (queue === 'canceled') game.release(false);
        queued = true;
      }
      game.step();
      if (releaseHeading !== undefined) assert.equal(s.heading, releaseHeading);
      if (s.turnsCompleted === 1 && !feedback) feedback = selectDrivingFeedback(s, 0, []).recovery;
      peak = Math.max(peak, s.speed / s.paceSpeed - 1);
    }
    assert.equal(s.phase, 'playing');
    assert.equal(s.currentSegmentIndex, 3);
    const turn = s.lastTurn;
    const burst = s.events.find(event => event.type === 'burst');
    game.hold(); game.step();
    assert.equal(s.swing.engaged, true);
    const secondCatch = s.speed / s.paceSpeed - 1;
    const entryTime = s.elapsed;
    for (let i = 0; i < 24; i++) game.step();
    assert.equal(s.phase, 'playing');
    assert.equal(s.speed, s.paceSpeed, 'the carry tapers before the release window');
    return { turn, peak, burst, secondCatch, feedback, entryTime };
  }
  for (const [seed, holdFrames] of [[7, 11], [42, 8]]) {
    const wide = play(seed, 0);
    const centred = play(seed, holdFrames);
    const canceled = play(seed, holdFrames, false);
    assert.equal(wide.turn.quality, 'perfect');
    assert.equal(centred.turn.quality, 'perfect');
    assert.equal(wide.turn.points, centred.turn.points);
    assert.ok(wide.turn.slingshot && centred.turn.slingshot);
    assert.ok(centred.peak - wide.peak > .04);
    assert.equal(centred.burst.precision, centred.turn.launchPrecision);
    assert.equal(centred.turn.centredCarry, true);
    assert.equal(centred.feedback, 'SPEED INTO NEXT BEND');
    assert.ok(centred.secondCatch > .07 && centred.secondCatch < centred.peak);
    assert.equal(wide.turn.centredCarry, undefined);
    assert.equal(wide.secondCatch, 0);
    assert.equal(canceled.burst, undefined);
    assert.equal(canceled.turn.launchPrecision, 0);
    assert.equal(canceled.secondCatch, 0);
  }
  for (const seed of [15, 71]) {
    const early = play(seed, 6, true, 'pressed');
    const late = play(seed, 6);
    const canceled = play(seed, 6, true, 'canceled');
    const wide = play(seed, 0, true, 'pressed');
    assert.ok(early.turn.launchPrecision >= .5 && early.turn.launchPrecision < C.CENTERED_CARRY_PRECISION);
    assert.equal(early.turn.centredCarry, true);
    assert.equal(early.feedback, 'SPEED INTO NEXT BEND');
    assert.ok(early.secondCatch > .05 && early.entryTime < late.entryTime - .08);
    for (const ordinary of [late, canceled, wide]) {
      assert.equal(ordinary.turn.slingshot, true);
      assert.equal(ordinary.turn.points, early.turn.points);
      assert.equal(ordinary.turn.centredCarry, undefined);
      assert.equal(ordinary.secondCatch, 0);
    }
  }
  assert.equal(play(7, 6, true, 'pressed').secondCatch, 0, 'a tighter second swing starts at base pace');
});

test('a clean-looking early release that misses the following straight earns no launch', () => {
  const unsafe = nearExit({progress:.97}), safe = nearExit({progress:.97}), canceled = nearExit({progress:.97});
  unsafe.state.launchChain = safe.state.launchChain = C.OVERDRIVE_CHAIN - 1;
  const arc = safe.state.segments[1];
  canceled.state.heading = safe.state.heading = arc.endHeading;
  unsafe.release(); safe.release(); canceled.release(false);
  assert.equal(unsafe.state.swing.releaseCandidate,false);
  assert.equal(safe.state.swing.releaseCandidate,true);
  assert.equal(unsafe.state.events.at(-1).aligned, undefined);
  assert.equal(canceled.state.events.at(-1).aligned, undefined);
  for(let i=0;i<20;i++){unsafe.step();safe.step();}
  assert.equal(unsafe.state.lastTurn.quality,'perfect','the bend itself can still merit the grade');
  assert.equal(unsafe.state.slingshots,0);
  assert.equal(unsafe.state.launchChain,0);
  assert.equal(unsafe.state.lastTurn.missedOverdrive,true);
  assert.equal(unsafe.state.lastTurn.overdrivePoints, undefined);
  assert.equal(safe.state.slingshots,1);
  assert.equal(safe.state.overdrives,1);
  assert.equal(safe.state.lastTurn.missedOverdrive,undefined);
});

test('consecutive centred releases carry speed into a broad third catch before and after Overdrive', () => {
  function play(seed, secondLaunchBend, firstCue, interrupt = false) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    const finalBend = secondLaunchBend + 1;
    let payload, catchGain, load, banked, overdrives, releasedTurn = -1, regripped = false, settled = false;
    for (let tick = 0; tick < 2500 && s.phase === 'playing' && s.turnsCompleted < finalBend; tick++) {
      const arc = s.segments[s.activeArcIndex];
      if (interrupt && !regripped && arc?.bendCount === secondLaunchBend && s.swing.engaged && s.swing.cornerProgress > .5) {
        game.release(false);
        game.hold();
        regripped = true;
      }
      const releaseOnCue = arc?.bendCount === secondLaunchBend && firstCue || secondLaunchBend === 2 && arc?.bendCount === finalBend;
      if (releaseOnCue && s.pathS >= arc.startS && arc.id > s.lastScoredTurnId) {
        if (releasedTurn !== arc.id) {
          game.hold();
          if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) { game.release(); releasedTurn = arc.id; }
        }
      } else control(game);
      const before = s.turnsCompleted;
      game.step();
      if (before === secondLaunchBend - 1 && s.turnsCompleted === secondLaunchBend) {
        payload = s.lastTurn; banked = s.launchChain; overdrives = s.overdrives;
      }
      if (s.swing.engaged && s.segments[s.swing.anchorIndex]?.bendCount === finalBend) {
        catchGain ??= s.speed / s.paceSpeed - 1;
        load ??= s.events.find(event => event.type === 'attach' && event.turnId === s.swing.turnId)?.carryLoad;
        if (s.swing.releaseReady) settled = s.speed === s.paceSpeed;
      }
    }
    assert.equal(s.turnsCompleted, finalBend);
    assert.equal(s.lastTurn.overdrive, true);
    assert.equal(payload.quality, 'perfect');
    assert.equal(payload.slingshot, true);
    assert.equal(banked, 2);
    assert.equal(settled, true);
    return { payload, catchGain, load, overdrives };
  }

  for (const secondLaunchBend of [2, 8]) {
    const seed = 7;
    const centred = play(seed, secondLaunchBend, false), wide = play(seed, secondLaunchBend, true);
    assert.equal(centred.payload.points, wide.payload.points);
    assert.equal(centred.payload.centredCarry, true);
    assert.ok(centred.catchGain > .06 && centred.catchGain < .11);
    assert.ok(centred.load > 0);
    assert.equal(wide.payload.centredCarry, undefined);
    assert.equal(wide.catchGain, 0);
    assert.equal(wide.load, undefined);
    if (secondLaunchBend === 2) assert.equal(centred.overdrives, 0);
  }
  const smoothOpening = play(42, 2, false);
  assert.ok(smoothOpening.payload.launchPrecision >= C.CENTERED_CARRY_PRECISION);
  assert.equal(smoothOpening.payload.centredCarry, undefined);
  assert.equal(smoothOpening.catchGain, 0);
  const interrupted = play(7, 2, false, true);
  assert.equal(interrupted.payload.centredCarry, undefined);
  assert.equal(interrupted.catchGain, 0);
  const tighter = play(42, 8, false);
  assert.ok(tighter.payload.launchPrecision >= C.CENTERED_CARRY_PRECISION);
  assert.equal(tighter.payload.centredCarry, undefined, 'a tighter next swing keeps its normal entry speed');
  assert.equal(tighter.catchGain, 0);
});

test('queuing the next cable during a centred Overdrive carries speed into a broad catch', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  function play(seed, style) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let released = false, queued = false, result, catchGain, carryLoad, carried, feedback, settled = false;
    for (let tick = 0; tick < 5_000 && s.phase === 'playing' && s.turnsCompleted < 22; tick++) {
      const arc = s.segments[s.activeArcIndex];
      const road = s.segments[s.currentSegmentIndex];
      if ((style === 'wide' || style === 'canceled release') && arc?.bendCount === 21 &&
          arc.id > s.lastScoredTurnId && s.pathS >= arc.startS) {
        if (!released) {
          game.hold();
          if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) {
            game.release(style !== 'canceled release');
            released = true;
          }
        }
      } else if (style !== 'late catch' && s.turnsCompleted === 21 && road.type === 'straight') {
        if (!queued) {
          game.hold();
          if (style === 'canceled queue') game.release(false);
          queued = true;
        }
      } else control(game);
      game.step();
      if (s.turnsCompleted === 21) {
        result ??= s.lastTurn;
        if (s.lastTurn.centredCarry) {
          carried = true;
          feedback ??= selectDrivingFeedback(s, 3, []).recovery;
        }
      }
      if (s.swing.engaged && s.segments[s.swing.anchorIndex]?.bendCount === 22) {
        catchGain ??= s.speed / s.paceSpeed - 1;
        carryLoad ??= s.events.find(event => event.type === 'attach' && event.turnId === s.swing.turnId)?.carryLoad;
        if (s.swing.releaseReady) settled = s.speed === s.paceSpeed;
      }
    }
    assert.equal(s.turnsCompleted, 22);
    assert.ok(result);
    assert.ok(settled);
    return { result, catchGain, carryLoad, carried, feedback };
  }
  for (const seed of [1, 7, 42]) {
    const queued = play(seed, 'queued');
    assert.equal(queued.result.overdrivePoints, C.OVERDRIVE_STREAK_POINTS);
    assert.ok(queued.carried && queued.catchGain > .08 && queued.catchGain < .12);
    assert.ok(queued.carryLoad > 0);
    assert.match(queued.feedback, /SPEED CARRIED/);
    for (const style of ['wide', 'late catch', 'canceled queue', 'canceled release']) {
      const ordinary = play(seed, style);
      assert.equal(ordinary.carried, undefined);
      assert.equal(ordinary.catchGain, 0);
      assert.equal(ordinary.result.overdrive, style !== 'canceled release');
      if (ordinary.result.overdrive) {
        assert.equal(ordinary.result.overdrivePoints, queued.result.overdrivePoints);
        assert.equal(ordinary.result.points, queued.result.points);
      }
    }
  }
});

test('Overdrive banks a flat streak award while the turn still pays for its own grade', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  for (const [seed, firstCyan, quality] of [[1, true, 'weak'], [42, false, 'perfect']]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, turns = [];
    let releasedTurn = -1;
    for (let tick = 0; tick < 900 && s.phase === 'playing' && s.turnsCompleted < 3; tick++) {
      const arc = s.segments[s.activeArcIndex];
      if (!firstCyan) control(game);
      else if (arc?.type === 'arc' && s.pathS >= arc.startS && arc.id > s.lastScoredTurnId && arc.id !== releasedTurn) {
        game.hold();
        if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) {
          game.release(); releasedTurn = arc.id;
        }
      }
      game.step();
      if (s.turnsCompleted > turns.length) turns.push(s.lastTurn);
    }
    assert.equal(turns.length, 3);
    const [first, second, third] = turns;
    assert.equal(first.overdrivePoints, undefined);
    assert.equal(second.overdrivePoints, undefined);
    assert.equal(third.quality, quality);
    assert.equal(s.multiplier, quality === 'weak' ? 1 : 4);
    assert.equal(third.points, (quality === 'weak' ? C.SCORE_WEAK + C.BURST_SCORE : C.SCORE_PERFECT + C.BURST_SCORE) * s.multiplier);
    assert.equal(third.overdrivePoints, C.OVERDRIVE_STREAK_POINTS);
    assert.ok(third.points + third.overdrivePoints > second.points);
    const totalTurnPoints = first.points + second.points + third.points + third.overdrivePoints;
    assert.equal(Math.round(s.score - s.distance * C.SCORE_PER_METER), totalTurnPoints + s.closeCalls * 20);
    assert.equal(selectDrivingFeedback({ ...s, edgeWarning: 1 }, 3, []).title, '', 'danger still takes priority');
    const feedback = selectDrivingFeedback({ ...s, edgeWarning: 0 }, 3, []);
    assert.equal(feedback.title, 'OVERDRIVE');
    assert.equal(feedback.points, `+${C.OVERDRIVE_STREAK_POINTS}`);
    assert.equal(feedback.recovery, `${quality === 'weak' ? 'WIDE' : 'PERFECT'} TURN +${third.points.toLocaleString()}${quality === 'weak' ? ' · ×1' : ''}`);
    game.crash('roadEdge'); game.step();
    assert.equal(Math.round(s.score - s.distance * C.SCORE_PER_METER), totalTurnPoints + s.closeCalls * 20);
  }
});

test('three connected launches earn a faster Overdrive, which ends before the next paid turn', () => {
  for (const seed of [7,42]) {
    const game=new GameEngine();game.start(seed);
    while (game.state.phase==='playing' && game.state.turnsCompleted<3) { control(game);game.step(); }
    const s=game.state;
    assert.equal(s.turnsCompleted,3);
    assert.equal(s.slingshots,3);
    assert.equal(s.overdrives,1);
    assert.equal(s.launchChain,0);
    assert.ok(s.burstRemaining >= C.OVERDRIVE_SECONDS && s.burstRemaining <= C.OPENING_OVERDRIVE_MAX_SECONDS);
    assert.deepEqual(s.events.filter(e => e.type === 'burst').map(e => e.launchStep), [1, 2]);
    assert.equal(s.events.filter(e=>e.type==='overdrive').length,1);
    game.step();
    assert.ok(Math.abs(s.speed / s.paceSpeed - 1 - C.OVERDRIVE_SPEED_RATIO) < 1e-9);
    for (let i=0;i<Math.ceil(60*C.OPENING_OVERDRIVE_MAX_SECONDS)+1;i++) { control(game);game.step(); }
    assert.equal(s.overdriveActive,false);
    assert.equal(s.burstRemaining,0);
    game.start(seed);
    assert.equal(game.state.overdrives,0);
    assert.equal(game.state.launchChain,0);
  }

  const broken=nearExit({charged:0,progress:.99});broken.state.launchChain=2;
  broken.release();
  for(let i=0;i<20;i++)broken.step();
  assert.equal(broken.state.turnsCompleted,1);assert.equal(broken.state.launchChain,0);
  assert.equal(broken.state.overdrives,0);
  assert.equal(broken.state.lastTurn.overdrivePoints, undefined);
});

test('earned opening Overdrive carries into the fourth catch and fades during the swing', () => {
  function drive(seed, interruptFirst = false) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let atCatch, atMidpoint, attach;
    for (let frame = 0; frame < 1800 && s.phase === 'playing' && s.turnsCompleted < 6; frame++) {
      control(game, !(interruptFirst && s.turnsCompleted === 0));
      game.step();
      const bend = s.segments[s.currentSegmentIndex];
      if (bend.type === 'arc' && bend.bendCount === 4 && s.swing.engaged) {
        atCatch ??= s.speed / s.paceSpeed;
        attach ??= s.events.find(event => event.type === 'attach' && event.turnId === bend.id);
        if (s.swing.cornerProgress >= .5) atMidpoint ??= s.speed / s.paceSpeed;
      }
    }
    assert.equal(s.turnsCompleted, 6, `carry through Mill Farm on road ${seed}`);
    assert.equal(atMidpoint, 1);
    if (atCatch - 1 >= .05) assert.ok(Math.abs(attach.carryLoad - Math.min(1, (atCatch - 1) / C.LINKED_BURST_SPEED_RATIO)) < 1e-9);
    else assert.equal(attach.carryLoad, undefined);
    return atCatch;
  }
  let carried = 0;
  for (let seed = 0; seed < 100; seed++) {
    const gained = drive(seed);
    assert.ok(gained >= 1 && gained <= 1 + C.OVERDRIVE_SPEED_RATIO, `speed at the fourth catch on road ${seed}: ${gained}`);
    carried += +(gained > 1.03);
  }
  assert.ok(carried >= 95, `opening Overdrive carries meaningful speed on ${carried} roads`);
  for (const seed of [7, 42]) assert.equal(drive(seed, true), 1);
});

test('a boosted catch loads the correct winch once, even after immediate regrip or cancellation', () => {
  for (const queued of [false, true]) for (const canceled of [false, true]) {
    const game = new GameEngine(); game.start(42);
    const s = game.state;
    for (let i = 0; i < 600 && s.turnsCompleted < 3; i++) { control(game); game.step(); }
    const arc = s.segments[s.nextArcIndex];
    assert.equal(arc.bendCount, 4);
    if (queued) game.hold();
    while (s.pathS < arc.startS && s.phase === 'playing') game.step();
    if (queued) game.step();
    else game.hold();
    const attach = s.events.at(-1);
    assert.equal(attach.type, 'attach');
    assert.equal(attach.turnId, arc.id);
    assert.ok(attach.carryLoad >= .5);
    game.release(!canceled);
    game.hold();
    const regrip = s.events.at(-1);
    assert.equal(regrip.type, 'attach');
    assert.equal(regrip.turnId, arc.id);
    assert.equal(regrip.carryLoad, undefined);
  }
});

test('a near miss on the first Overdrive can carry through bend four and begin a new streak', () => {
  const { recentlyMissedOverdrive, selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  let reset = 0, clearedFourth = 0, bankedAgain = 0;
  for (let seed = 0; seed < 100; seed++) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let cue, released = false, missed = false;
    for (let frame = 0; frame < 1500 && s.phase === 'playing' && s.turnsCompleted < 5; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.bendCount === 3 && arc.id > s.lastScoredTurnId && s.pathS >= arc.startS) {
        if (s.swing.releaseReady) cue ??= frame;
        if (cue !== undefined && frame >= cue + 13) { game.release(); released = true; }
        else if (!released) game.hold();
      } else control(game);
      const before = s.turnsCompleted;
      game.step();
      if (before === 2 && s.turnsCompleted === 3) {
        missed = !!s.lastTurn.missedOverdrive;
        assert.equal(recentlyMissedOverdrive(s), missed);
        if (missed) {
          reset++;
          assert.equal(s.lastTurn.quality, 'perfect');
          assert.equal(s.multiplier, 4);
          assert.equal(s.launchChain, 0);
          assert.equal(selectDrivingFeedback(s, 0, []).title, 'PERFECT TURN');
          assert.equal(recentlyMissedOverdrive({ ...s, phase: 'paused' }), false);
          assert.equal(recentlyMissedOverdrive({ ...s, elapsed: s.elapsed + .7 }), false);
        }
      }
    }
    clearedFourth += +(s.turnsCompleted >= 4);
    bankedAgain += +(missed && s.turnsCompleted === 5 && s.launchChain === 1);
  }
  assert.ok(reset >= 15 && reset <= 30, `late third releases that reset the streak: ${reset}`);
  assert.ok(clearedFourth >= 97, `roads that carry through bend four: ${clearedFourth}`);
  assert.ok(bankedAgain >= reset - 4, `near misses that bank another launch by bend five: ${bankedAgain}`);
});

test('an early release on the wide bend after a streak miss earns a comeback and restarts Overdrive', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  const { roadsideItems } = load(root + 'track/roadsidePlacement.ts');
  const { birdPose, roadsideWake } = load(root + 'track/roadsideMotion.ts');
  function drive(seed, fourthDelay, award = true, breakFifth = false) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let cue = -1, previousBend = -1, released = false, prompted = false;
    let fourth, burst, payout, heading, launchChain, peak = 0, atFifthCatch, settledOnFifth;
    for (let frame = 0; frame < 1800 && s.phase === 'playing' && s.turnsCompleted < 6; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.type === 'arc' && (arc.bendCount === 3 || arc.bendCount === 4) &&
          arc.id > s.lastScoredTurnId && s.pathS >= arc.startS) {
        if (arc.id !== previousBend) { previousBend = arc.id; cue = -1; released = false; }
        if (cue < 0 && s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) {
          cue = frame;
          if (arc.bendCount === 4) prompted = selectDrivingFeedback(s, 0, []).text === 'RELEASE · COMEBACK';
        }
        if (!released && cue >= 0 && frame >= cue + (arc.bendCount === 3 ? 13 : fourthDelay)) {
          game.release(arc.bendCount === 3 || award); released = true;
        } else if (!released) game.hold();
      } else control(game, !(breakFifth && arc?.bendCount === 5));
      const before = s.turnsCompleted;
      game.step();
      if (before === 2 && s.turnsCompleted === 3) {
        assert.equal(s.lastTurn.missedOverdrive, true);
        assert.equal(s.launchChain, 0);
      }
      if (before === 3 && s.turnsCompleted === 4) {
        fourth = s.lastTurn;
        heading = s.heading;
        burst = s.events.findLast(event => event.type === 'burst' && event.time === s.elapsed);
        launchChain = s.launchChain;
      }
      if (s.turnsCompleted === 4) {
        if (!payout?.title) payout = selectDrivingFeedback(s, 0, []);
        peak = Math.max(peak, s.speed / s.paceSpeed - 1);
        if (s.swing.engaged && s.segments[s.swing.anchorIndex]?.bendCount === 5) {
          atFifthCatch ??= s.speed / s.paceSpeed;
          if (s.swing.cornerProgress >= .5) settledOnFifth ??= s.speed === s.paceSpeed;
        }
      }
    }
    assert.equal(s.turnsCompleted, 6);
    const sixth = s.lastTurn;
    const rebuild = s.events.findLast(event => event.type === 'overdrive' && event.time === s.elapsed);
    const rebuildTitle = selectDrivingFeedback(s, 0, []).title;
    const perch = roadsideItems(s.segments, seed).find(item => item.kind === 'bird' && item.segment === sixth.turnId + 1);
    let flight;
    for (let tick = 0; tick < 45 && s.phase === 'playing' && !flight; tick++) {
      game.step();
      if (!roadsideWake(perch, s)) continue;
      assert.equal(roadsideWake(perch, { ...s, settings: { ...s.settings, reducedMotion: true } }), 0);
      assert.equal(roadsideWake(perch, { ...s, phase: 'paused' }), 0);
      flight = s.goldLines ? 'gold' : 'comeback';
    }
    return { fourth, burst, payout, heading, launchChain, peak, atFifthCatch, settledOnFifth, overdrives: s.overdrives,
      comebackOverdrives: s.comebackOverdrives, prompted, sixth, rebuild, rebuildTitle, flight };
  }
  for (const seed of [15, 28]) {
    const earned = drive(seed, 0), interrupted = drive(seed, 0, false), late = drive(seed, 9);
    assert.ok(earned.prompted && interrupted.prompted && late.prompted);
    assert.equal(earned.fourth.comebackLaunch, true);
    assert.equal(earned.fourth.quality, 'weak');
    assert.equal(earned.fourth.points, C.SCORE_WEAK + C.BURST_SCORE);
    assert.equal(earned.payout.title, 'COMEBACK SLINGSHOT');
    assert.equal(earned.burst.comeback, true);
    assert.equal(earned.launchChain, 1);
    assert.ok(earned.peak >= .2 - 1e-9 && earned.peak < C.LINKED_BURST_SPEED_RATIO);
    assert.ok(earned.atFifthCatch > 1.1 && earned.atFifthCatch < 1.17);
    assert.equal(earned.settledOnFifth, true);
    assert.equal(earned.overdrives, 1);
    assert.equal(earned.comebackOverdrives, 1);
    assert.equal(earned.sixth.comebackOverdrive, true);
    assert.equal(earned.sixth.overdrivePoints, C.OVERDRIVE_STREAK_POINTS);
    assert.equal(earned.rebuild.comeback, true);
    assert.equal(earned.rebuildTitle, 'COMEBACK OVERDRIVE');
    assert.equal(earned.flight, seed === 15 ? 'gold' : 'comeback');
    assert.equal(earned.heading, interrupted.heading);
    for (const miss of [interrupted, late]) {
      assert.equal(miss.fourth.comebackLaunch, undefined);
      assert.equal(miss.fourth.points, C.SCORE_WEAK);
      assert.equal(miss.burst, undefined);
      assert.equal(miss.launchChain, 0);
      assert.equal(miss.atFifthCatch, 1);
      assert.equal(miss.overdrives, 0);
      assert.equal(miss.comebackOverdrives, 0);
      assert.notEqual(miss.flight, 'comeback');
    }
  }
  const broken = drive(28, 0, true, true);
  assert.equal(broken.fourth.comebackLaunch, true);
  assert.equal(broken.comebackOverdrives, 0);
  assert.notEqual(broken.flight, 'comeback');
  const pose = {}, perch = { height: 1.18, trigger: 'goldLine' };
  for (let i = 0; i < 3; i++) {
    assert.ok(birdPose(.5 + i * .09, 1, i, pose, perch, true));
    assert.ok(pose.outward > .5 && pose.height > 2.8);
    assert.equal(birdPose(2.11 + i * .09, 1, i, pose, perch, true), false);
  }
});

test('a queued hold can catch a wide first-Overdrive miss before the fourth bend', () => {
  const { recoveryCatchLead } = load(root + 'track/exitLine.ts');
  function drive(seed, queued, interrupt = false) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, arc = s.segments.find(segment => segment.bendCount === 4 && segment.type === 'arc');
    let thirdCue, queuedAt, firstCatch, fourth, released = false;
    for (let tick = 0; tick < 1500 && s.phase === 'playing' && s.turnsCompleted < 5; tick++) {
      const active = s.segments[s.activeArcIndex];
      if (s.turnsCompleted === 2 && active?.type === 'arc' && active.bendCount === 3 && s.pathS >= active.startS) {
        if (s.swing.releaseReady) thirdCue ??= tick;
        if (thirdCue !== undefined && tick - thirdCue >= 13) game.release();
        else game.hold();
      } else if (s.turnsCompleted === 3 && s.pathS < arc.startS) {
        if (queued && queuedAt === undefined) {
          game.hold();
          queuedAt = tick;
          assert.equal(s.inputHeld, true);
          assert.equal(s.swing.engaged, false);
        }
        if (interrupt && tick === queuedAt + 1) game.release(false);
      } else if (s.turnsCompleted === 3) {
        if (!released && s.swing.releaseReady) { game.release(); released = true; }
        else if (!released) game.hold();
      } else control(game);
      const before = s.turnsCompleted;
      const lead = recoveryCatchLead(s, arc);
      game.step();
      if (before === 2 && s.turnsCompleted === 3) {
        assert.equal(s.lastTurn.missedOverdrive, true);
        assert.equal(s.launchChain, 0);
        assert.equal(s.burstRemaining, 0);
      }
      if (s.swing.engaged && s.swing.turnId === arc.id && firstCatch === undefined) {
        firstCatch = arc.startS - s.pathS;
        if (firstCatch > 0) assert.ok(firstCatch <= lead);
      }
      if (before === 3 && s.turnsCompleted === 4) fourth = s.lastTurn;
      assert.equal(s.segments.find(segment => segment.id === arc.id), arc, 'the recovery uses the seeded bend');
    }
    return { firstCatch, fourth, bends: s.turnsCompleted, crash: s.crashContact?.wheel };
  }
  for (const seed of [30, 94]) {
    const catchEarly = drive(seed, true);
    const atEntry = drive(seed, false);
    const interrupted = drive(seed, true, true);
    assert.ok(catchEarly.firstCatch > 2 && catchEarly.firstCatch < 3);
    assert.equal(catchEarly.bends, 5);
    assert.equal(catchEarly.fourth.comebackLaunch, true);
    assert.equal(catchEarly.fourth.quality, 'weak');
    assert.equal(catchEarly.fourth.points, C.SCORE_WEAK + C.BURST_SCORE);
    assert.equal(atEntry.bends, 3);
    assert.ok(atEntry.firstCatch <= 0 && atEntry.crash);
    assert.deepEqual(interrupted, atEntry);
  }
  assert.ok(drive(15, true).firstCatch <= 0, 'ordinary wide arrivals still use the usual entry');
});

test('a late second launch can be saved by a queued catch and rebuilt with three fresh launches', () => {
  const { recoveryCatchLead } = load(root + 'track/exitLine.ts');
  function drive(seed, input) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, rescueArc = s.segments.find(segment => segment.type === 'arc' && segment.bendCount === 3);
    let secondCue, secondReleased = false, firstCatch, miss, save;
    const fresh = [];
    for (let tick = 0; tick < 1_500 && s.phase === 'playing' && s.turnsCompleted < 6; tick++) {
      const arc = s.segments[s.activeArcIndex];
      if (s.turnsCompleted === 1 && arc?.bendCount === 2 && s.pathS >= arc.startS) {
        if (!secondReleased && s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) secondCue ??= tick;
        if (!secondReleased && secondCue !== undefined && tick - secondCue >= 14) {
          game.release(input !== 'canceled lift');
          secondReleased = true;
        } else if (!secondReleased) game.hold();
      } else if (s.turnsCompleted === 2) {
        if (input !== 'late catch' || s.pathS >= rescueArc.startS) game.hold();
      } else control(game);
      const before = s.turnsCompleted;
      const lead = recoveryCatchLead(s, rescueArc);
      game.step();
      if (before === 1 && s.turnsCompleted === 2) {
        miss = s.lastTurn;
        assert.equal(s.launchChain, 0);
        assert.equal(s.burstRemaining, 0);
      }
      if (s.swing.engaged && s.swing.turnId === rescueArc.id && firstCatch === undefined) {
        firstCatch = rescueArc.startS - s.pathS;
        if (firstCatch > 0) assert.ok(lead >= firstCatch);
      }
      if (before === 2 && s.turnsCompleted === 3) save = s.lastTurn;
      if (before >= 3 && s.turnsCompleted > before) fresh.push(s.lastTurn);
      if (s.turnsCompleted < 4) assert.equal(s.segments.find(segment => segment.id === rescueArc.id), rescueArc);
    }
    return { miss, firstCatch, save, fresh, bends: s.turnsCompleted, phase: s.phase, comeback: s.comebackOverdrives };
  }
  for (const seed of [7, 14]) {
    const rescued = drive(seed, 'queue');
    const atEntry = drive(seed, 'late catch');
    const canceled = drive(seed, 'canceled lift');
    assert.equal(rescued.miss.missedSecondLaunch, true);
    assert.equal(rescued.miss.quality, 'perfect');
    assert.equal(rescued.miss.slingshot, false);
    assert.ok(rescued.firstCatch > 1.5 && rescued.firstCatch < 2);
    assert.equal(rescued.save.earlyRecoveryCatch, true);
    assert.equal(rescued.save.points, C.SCORE_WEAK);
    assert.equal(rescued.save.slingshot, false);
    assert.equal(rescued.bends, 6);
    assert.equal(rescued.fresh.length, 3);
    assert.ok(rescued.fresh.every(turn => turn.slingshot));
    assert.equal(rescued.comeback, 1);
    assert.equal(atEntry.miss.points, rescued.miss.points);
    assert.equal(atEntry.bends, 2);
    assert.equal(atEntry.phase, 'crashing');
    assert.equal(canceled.miss.missedSecondLaunch, undefined);
    assert.equal(canceled.bends, 2);
  }
});

test('a later missed Overdrive can be saved by an early catch and rebuilt with three fresh launches', () => {
  const { recoveryCatchLead } = load(root + 'track/exitLine.ts');
  const { birdPose, roadsideWake } = load(root + 'track/roadsideMotion.ts');
  const { sceneryNeighborhood, visibleScenery, visibleTrackSegments } = load(root + 'track/visibleScenery.ts');
  function drive(seed, bend, lateTicks, input) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let cue, latchDistance, saved, events = [], interrupted = false, cursor = 0;
    const fresh = [];
    for (let tick = 0; tick < 15000 && s.phase === 'playing' && s.turnsCompleted < bend + 4; tick++) {
      const active = s.segments[s.activeArcIndex], next = s.segments[s.nextArcIndex];
      if (s.turnsCompleted === bend - 1 && active?.bendCount === bend && s.pathS >= active.startS) {
        assert.ok(s.overdrives > 0);
        assert.equal(s.launchChain, 2);
        if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) cue ??= tick;
        if (cue !== undefined && tick - cue >= lateTicks) game.release();
        else game.hold();
      } else if (s.turnsCompleted === bend) {
        if (input === 'usual' && s.pathS < next.startS) game.release();
        else if (s.swing.engaged && s.swing.turnId === next.id && s.swing.releaseReady) game.release();
        else game.hold();
        if (input === 'interrupt' && s.swing.earlyRecoveryCatch && s.pathS >= next.startS && !interrupted) {
          game.release(false);
          game.hold();
          interrupted = true;
        }
      } else control(game);
      const before = s.turnsCompleted;
      const lead = next?.type === 'arc' ? recoveryCatchLead(s, next) : 0;
      game.step();
      if (s.turnsCompleted === bend && before === bend - 1) {
        assert.equal(s.lastTurn.missedOverdrive, true);
        assert.equal(s.launchChain, 0);
        assert.equal(s.burstRemaining, 0);
      }
      if (next?.bendCount === bend + 1 && s.swing.turnId === next.id && s.swing.engaged && latchDistance === undefined) {
        latchDistance = next.startS - s.pathS;
        if (latchDistance > 0) assert.ok(latchDistance <= lead && lead <= C.ARC_CONTROL_LEAD);
      }
      if (s.turnsCompleted === bend + 1 && before === bend) saved = s.lastTurn;
      if (s.turnsCompleted > bend + 1 && s.turnsCompleted > before) fresh.push(s.lastTurn);
      for (const event of s.events) {
        if (event.id <= cursor) continue;
        cursor = event.id;
        if (event.type === 'carry' && event.recovered && event.turnId === saved?.turnId) events.push(event);
      }
    }
    const run = { phase: s.phase, bends: s.turnsCompleted, latchDistance, saved, events, fresh, interrupted, score: s.score, distance: s.distance };
    if (s.turnsCompleted !== bend + 4) return run;
    const exit = s.segments[s.currentSegmentIndex];
    const { kit } = visibleScenery(visibleTrackSegments(s), sceneryNeighborhood(s), seed);
    const perch = kit.find(item => item.kind === 'bird' && item.segment === exit.id);
    assert.equal(perch?.perch?.trigger, 'comeback');
    const approach = { segments: s.segments, currentSegmentIndex: s.currentSegmentIndex - 1 };
    const approachKit = visibleScenery(visibleTrackSegments(approach), sceneryNeighborhood(approach), seed).kit;
    assert.deepEqual(approachKit.find(item => item.id === perch.id), perch);
    assert.equal(roadsideWake(perch, s), 0, 'takeoff waits for actual acceleration');
    game.step();
    const power = roadsideWake(perch, s);
    game.setSettings({ quality: 'low' });
    assert.equal(roadsideWake(perch, s), power);
    game.setSettings({ reducedMotion: true });
    assert.equal(roadsideWake(perch, s), 0);
    const pose = {};
    for (let i = 0; i < 3; i++) for (let age = 0; age < 2.1; age += 1 / 60) {
      if (birdPose(age, power, i, pose, perch.perch)) {
        assert.ok(math.distanceToSegment(perch, exit) + pose.outward - .96 > C.ROAD_HALF_WIDTH);
      }
    }
    return { ...run, power };
  }

  for (const [seed, bend, delay] of [[7, 9, 12], [0, 39, 8]]) {
    const queued = drive(seed, bend, delay, 'queue');
    const usual = drive(seed, bend, delay, 'usual');
    const canceled = drive(seed, bend, delay, 'interrupt');
    assert.equal(usual.phase, 'crashing');
    assert.equal(usual.bends, bend);
    assert.ok(queued.latchDistance > 2);
    assert.equal(queued.saved.earlyRecoveryCatch, true);
    assert.equal(queued.saved.points, C.SCORE_WEAK);
    assert.equal(queued.saved.slingshot, false);
    assert.equal(queued.events.length, 1);
    assert.equal(queued.events[0].entryTurnId, queued.saved.turnId + 2);
    assert.equal(queued.fresh.length, 3);
    assert.ok(queued.fresh.every(turn => turn.slingshot));
    assert.equal(queued.fresh[2].comebackOverdrive, true);
    assert.ok(queued.power > .99);
    assert.equal(canceled.interrupted, true);
    assert.equal(canceled.saved.earlyRecoveryCatch, undefined);
    assert.equal(canceled.events.length, 0);
    assert.equal(canceled.fresh[2].overdrive, true);
    assert.equal(canceled.fresh[2].comebackOverdrive, undefined);
    assert.equal(canceled.power, 0);
    assert.equal(canceled.score, queued.score);
    assert.equal(canceled.distance, queued.distance);
  }
});

test('a high-speed comeback carries its burst into the next ordinary catch', () => {
  const game = new GameEngine(); game.start(42);
  const s = game.state, releaseCues = new Map();
  let earned, catchSpeed, faded;
  for (let tick = 0; tick < 12_000 && s.phase === 'playing' && s.turnsCompleted < 46; tick++) {
    const arc = s.segments[s.activeArcIndex];
    const bend = arc?.bendCount;
    if (arc?.type === 'arc' && (bend === 43 || bend === 44) && arc.id > s.lastScoredTurnId && s.pathS >= arc.startS) {
      const delay = bend === 43 ? 8 : 0;
      if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS && !releaseCues.has(bend)) releaseCues.set(bend, tick);
      const cue = releaseCues.get(bend);
      if (cue !== undefined && tick - cue >= delay) game.release();
      else game.hold();
    } else control(game, bend !== 40);
    const before = s.turnsCompleted;
    game.step();
    if (before === 42 && s.turnsCompleted === 43) assert.equal(s.lastTurn.missedOverdrive, true);
    if (before === 43 && s.turnsCompleted === 44) earned = s.lastTurn.comebackLaunch;
    if (s.swing.engaged && s.segments[s.swing.anchorIndex]?.bendCount === 45) {
      catchSpeed ??= s.speed / s.paceSpeed;
      if (s.swing.cornerProgress >= .5) faded ??= s.speed === s.paceSpeed;
    }
  }
  assert.equal(earned, true);
  assert.ok(catchSpeed > 1.10 && catchSpeed < 1.17);
  assert.equal(faded, true);
  assert.equal(s.turnsCompleted, 46);
});

test('an extension boosts once and banks a launch toward the next Overdrive', () => {
  const { canExtendOverdrive } = load(root + 'track/exitLine.ts');
  function play(seed, fourthRelease) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let fourth, available = false, burstTime = 0, bankedOnFourth = 0, bankedOnFifth = 0;
    let fifthCatchGain, settledInFifth = false;
    while (s.phase === 'playing' && s.turnsCompleted < 6) {
      const arc = s.segments[s.activeArcIndex];
      const onFourth = s.turnsCompleted === 3;
      if (onFourth && fourthRelease === 'wide' && arc?.type === 'arc' && arc.bendCount === 4 && s.pathS >= arc.startS) {
        if (s.inputHeld && s.swing.releaseReady) game.release();
        else if (s.swing.missedRelease === 'none') game.hold();
      } else control(game, !onFourth || fourthRelease !== 'interrupted');
      const previous = s.turnsCompleted;
      game.step();
      if (s.turnsCompleted === 3 && !s.overdriveActive) available ||= canExtendOverdrive(s);
      if (previous === 3 && s.turnsCompleted === 4) {
        fourth = s.lastTurn;
        burstTime = s.burstRemaining;
        bankedOnFourth = s.launchChain;
        assert.equal(canExtendOverdrive(s), false);
      }
      if (s.turnsCompleted === 4 && s.swing.engaged && s.segments[s.swing.anchorIndex]?.bendCount === 5) {
        const gain = s.speed / s.paceSpeed - 1;
        fifthCatchGain ??= gain;
        settledInFifth ||= gain < 1e-8;
      }
      if (previous === 4 && s.turnsCompleted === 5) {
        assert.equal(s.overdrives, 1, 'only the initial activation counts as a full Overdrive so far');
        assert.equal(s.lastTurn.overdriveExtended, false);
        bankedOnFifth = s.launchChain;
      }
    }
    assert.equal(s.turnsCompleted, 6);
    assert.equal(s.events.some(event => event.type === 'overdrive' && event.extended), s.overdriveExtensions > 0);
    assert.ok(available, 'the extension opportunity survives the first burst taper');
    return { fourth, burstTime, bankedOnFourth, bankedOnFifth, fifthCatchGain, settledInFifth,
      extensions: s.overdriveExtensions, activations: s.overdrives };
  }
  for (const seed of [7, 15, 42]) {
    const centred = play(seed, 'centred');
    const wide = play(seed, 'wide');
    const interrupted = play(seed, 'interrupted');
    assert.equal(centred.extensions, 1);
    assert.equal(centred.fourth.overdriveExtended, true);
    assert.equal(centred.fourth.overdrivePoints, undefined);
    assert.ok(centred.burstTime >= C.OVERDRIVE_SECONDS);
    assert.equal(centred.bankedOnFourth, 1);
    assert.equal(centred.bankedOnFifth, 2);
    assert.equal(centred.activations, 2);
    assert.ok(centred.fifthCatchGain >= .15 && centred.fifthCatchGain <= C.OVERDRIVE_SPEED_RATIO);
    assert.ok(centred.fifthCatchGain > wide.fifthCatchGain && centred.settledInFifth);
    assert.equal(wide.extensions, 0);
    assert.equal(wide.fourth.slingshot, true);
    assert.equal(wide.fourth.points, centred.fourth.points);
    assert.equal(wide.bankedOnFourth, 1);
    assert.equal(wide.activations, 2);
    assert.equal(interrupted.extensions, 0);
    assert.equal(interrupted.fourth.slingshot, false);
    assert.equal(interrupted.bankedOnFourth, 0);
    assert.equal(interrupted.fifthCatchGain, 0);
    assert.equal(interrupted.activations, 1);
  }
});

test('a slightly late release can launch but canceled exits and permanent hold cannot', () => {
  for(const action of ['release','cancel','hold']) {
    const game=nearExit({progress:.999});game.step();
    assert.equal(game.state.currentSegmentIndex,2);
    assert.equal(game.state.swing.releaseWindow,true);
    if(action!=='hold')game.release(action==='release');
    for(let i=0;i<20;i++)game.step();
    assert.equal(game.state.slingshots,action==='release'?1:0);
  }
});

test('buffered presses across the exit keep the earned release and catch only the next anchor', () => {
  const { hasCriticalInstruction } = load(root + 'ui/feedbackPolicy.ts');
  for (const quickSwitch of [undefined, 1]) for (const allowReward of [true, false]) {
    const game = nearExit({ progress: .999 });
    const s = game.state, bend = s.segments[1];
    s.segments[2] = { ...track.createStraight(bend.end, bend.endHeading, 18, 2, s.segments[2].startS), quickSwitch };
    const link = s.segments[2];
    s.segments.push(track.createArc(link.end, link.endHeading, 32, .88, -1, 3, link.startS + link.length));
    game.step();
    assert.equal(s.currentSegmentIndex, 2);
    assert.equal(s.activeArcIndex, 1);
    assert.equal(s.turnsCompleted, 0);
    game.release(allowReward);
    game.hold();
    assert.equal(s.inputHeld, true);
    assert.equal(s.swing.engaged, false);
    assert.equal(hasCriticalInstruction(s), false, 'a queued catch cannot request another release');
    const releasedHeading = s.heading;
    game.step();
    assert.equal(s.heading, releasedHeading);
    assert.equal(s.slingshots, allowReward ? 1 : 0);
    assert.equal(s.lastTurn.turnId, 1);
    while (s.currentSegmentIndex === 2 && s.phase === 'playing') game.step();
    assert.equal(s.phase, 'playing');
    assert.equal(s.currentSegmentIndex, 3);
    game.step();
    assert.equal(s.swing.engaged, true);
    assert.equal(s.swing.turnId, 3);
    assert.equal(s.events.filter(event => event.type === 'attach').length, 1);
  }
});

test('an early-release regrip can save a run and must earn its next launch', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  for (const seed of [7, 42]) for (const recoveryGap of [Infinity, .09, .24]) for (const interrupted of [false, true]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let releasedAt = Infinity, fourthTurn;
    let recoveryCatches = 0, savedTurns = 0, consumed = 0;
    for (let frame = 0; frame < 1600 && s.phase === 'playing' && s.turnsCompleted < 5; frame++) {
      const bend = s.segments[s.activeArcIndex];
      if (releasedAt === Infinity && bend?.bendCount === 4 && s.swing.engaged && s.swing.cornerProgress >= .70) {
        releasedAt = s.elapsed;
        game.release();
        if (interrupted) game.release(false);
      }
      if (s.turnsCompleted < 4 && releasedAt !== Infinity && s.elapsed - releasedAt < recoveryGap) game.release();
      else control(game);
      game.step();
      if (s.turnsCompleted === 4) fourthTurn = s.lastTurn;
      for (const event of s.events) {
        if (event.id <= consumed) continue;
        consumed = event.id;
        if (event.type === 'attach' && event.recovery) recoveryCatches++;
        if (event.type === 'carry' && event.recovered) {
          savedTurns++;
          const arrival = s.segments[s.currentSegmentIndex];
          assert.equal(arrival.type, 'arc');
          assert.equal(arrival.bendCount, 5);
          assert.equal(event.turnId, fourthTurn.turnId);
          assert.equal(event.entryTurnId, arrival.id);
          const feedback = selectDrivingFeedback(s, 0, []);
          assert.equal(feedback.title, 'TURN SAVED');
          assert.equal(feedback.points, '×5 MULTIPLIER KEPT');
        }
      }
    }
    const regrab = Number.isFinite(recoveryGap);
    const saved = recoveryGap === .24 && !interrupted;
    assert.equal(!!fourthTurn.recoveryCatch, saved);
    assert.equal(savedTurns, saved ? 1 : 0);
    assert.equal(recoveryCatches, saved ? 1 : 0, 'only a deliberate recovery plays the stronger catch');
    assert.equal(s.turnsCompleted, regrab ? 5 : 4);
    assert.equal(s.phase, regrab ? 'playing' : 'crashing');
    if (recoveryGap !== .09) assert.equal(fourthTurn.slingshot, false);
    if (recoveryGap === .24) assert.equal(s.lastTurn.slingshot, true);
  }
});

test('a verified recovery slingshot adds time to the burst and counts once toward Overdrive', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  function play(seed, interrupt = false, allowReward = true) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let earlyRelease, regripped = false;
    for (let frame = 0; frame < 720 && s.phase === 'playing' && s.turnsCompleted < 2; frame++) {
      if (s.turnsCompleted !== 1) control(game);
      else if (earlyRelease === undefined && s.swing.engaged && s.swing.cornerProgress >= .70) {
        earlyRelease = s.elapsed;
        game.release();
        if (interrupt) game.release(false);
      } else if (earlyRelease !== undefined && !regripped) {
        if (s.elapsed - earlyRelease >= .25 - 1e-8) { game.hold(); regripped = true; }
      } else control(game, allowReward);
      game.step();
    }
    assert.equal(s.turnsCompleted, 2);
    assert.ok(regripped);
    const burst = s.events.findLast(event => event.type === 'burst' && event.time === s.elapsed);
    return { s, burst };
  }

  const recovery = play(42);
  const turn = recovery.s.lastTurn;
  assert.equal(turn.recoverySlingshot, true);
  assert.equal(recovery.burst.recovered, true);
  assert.equal(recovery.s.launchChain, 2);
  assert.equal(selectDrivingFeedback(recovery.s, 0, []).title, 'RECOVERY SLINGSHOT');

  const interrupted = play(42, true);
  assert.equal(interrupted.s.lastTurn.slingshot, true);
  assert.equal(interrupted.s.lastTurn.recoverySlingshot, undefined);
  assert.equal(interrupted.burst.recovered, undefined);
  assert.equal(interrupted.s.lastTurn.points, turn.points);
  assert.equal(interrupted.s.heading, recovery.s.heading);
  assert.ok(Math.abs(recovery.s.burstRemaining - interrupted.s.burstRemaining - C.RECOVERY_BURST_EXTRA_SECONDS) < 1e-9);

  for (const attempt of [play(0), play(42, false, false)]) {
    assert.equal(attempt.s.lastTurn.slingshot, false);
    assert.equal(attempt.s.lastTurn.recoverySlingshot, undefined);
    assert.equal(attempt.s.burstRemaining, 0);
    assert.equal(attempt.s.launchChain, 0);
  }
  const linked = play(1);
  assert.equal(linked.s.lastTurn.recoveryCatch, true);
  assert.equal(linked.s.lastTurn.linkedLaunch, true);
  assert.equal(linked.s.lastTurn.recoverySlingshot, undefined);
  assert.equal(linked.burst.recovered, undefined);
});

test('steep departures and reference-distance regrips can earn a recovery launch', () => {
  function play(seed, bend, progress, coastTicks, interrupted = false) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let releaseFrame, releaseDistance, catchDistance, aim;
    for (let frame = 0; frame < 18000 && s.phase === 'playing' && s.turnsCompleted < bend; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (releaseFrame === undefined && arc?.bendCount === bend && s.swing.engaged && s.swing.cornerProgress >= progress) {
        releaseFrame = frame;
        releaseDistance = s.distance;
        game.release();
        aim = s.swing.missedRelease;
        if (interrupted) game.release(false);
      } else if (releaseFrame !== undefined && frame - releaseFrame <= coastTicks) {
        if (frame - releaseFrame === coastTicks) {
          catchDistance = s.distance - releaseDistance;
          game.hold();
        }
      } else control(game);
      game.step();
    }
    assert.equal(s.turnsCompleted, bend);
    assert.equal(s.lastTurn.slingshot, true);
    return { s, aim, catchDistance };
  }

  const steep = play(7, 2, .12, 12);
  assert.equal(steep.aim, 'outside');
  assert.equal(steep.s.lastTurn.recoverySlingshot, true);
  assert.equal(play(42, 2, .7, 9).s.lastTurn.recoveryCatch, true, 'exactly nine ticks count as 150 ms');

  const fast = play(42, 80, .7, 7);
  const brief = play(42, 80, .7, 6);
  const interrupted = play(42, 80, .7, 7, true);
  assert.ok(fast.catchDistance >= C.RECOVERY_COAST_SECONDS * C.SLING_REFERENCE_SPEED);
  assert.ok(brief.catchDistance < C.RECOVERY_COAST_SECONDS * C.SLING_REFERENCE_SPEED);
  assert.equal(fast.s.lastTurn.recoverySlingshot, true);
  assert.equal(brief.s.lastTurn.recoverySlingshot, undefined);
  assert.equal(interrupted.s.lastTurn.recoverySlingshot, undefined);
  assert.equal(fast.s.score, interrupted.s.score);
  assert.equal(fast.s.heading, interrupted.s.heading);
  assert.ok(Math.abs(fast.s.burstRemaining - interrupted.s.burstRemaining - C.RECOVERY_BURST_EXTRA_SECONDS) < 1e-9);
});

test('a deliberate regrip can announce another launch window on the same bend', () => {
  for (const [ticks, canceled, expectRepeat] of [[9, false, true], [8, false, false], [9, true, false]]) {
    const game = new GameEngine(); game.start(3);
    const s = game.state;
    let firstLift = -1, regrip = -1, secondLift = false;
    for (let frame = 0; frame < 1000 && s.phase === 'playing' && s.turnsCompleted < 2; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.bendCount !== 2 || s.pathS < arc.startS) control(game);
      else if (firstLift < 0) {
        game.hold();
        if (s.swing.releaseReady) { game.release(!canceled); firstLift = frame; }
      } else if (regrip < 0 && frame - firstLift >= ticks) {
        game.hold(); regrip = frame;
      } else if (regrip >= 0 && s.swing.releaseReady && !secondLift) {
        game.release(); secondLift = true;
      }
      game.step();
    }
    assert.equal(s.turnsCompleted, 2);
    assert.equal(s.lastTurn.slingshot, true);
    assert.equal(s.slingshots, 2, 'only one launch can score on bend two');
    const cues = s.events.filter(e => e.type === 'releaseReady' && e.turnId === s.lastTurn.turnId);
    assert.deepEqual(cues.map(e => !!e.regrip), expectRepeat ? [false, true] : [false]);
  }
});

test('the early linked-release cue sets up a central second catch', () => {
  for (const [seed, target] of [[1, 2], [7, 5], [23, 2]]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    for (let frame = 0; frame < 1200 && s.phase === 'playing' && s.turnsCompleted < target; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.type !== 'arc' || s.pathS < arc.startS || arc.id <= s.lastScoredTurnId || s.swing.releaseCandidate ||
          (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS)) game.release();
      else game.hold();
      game.step();
    }
    assert.equal(s.phase, 'playing', `road ${seed}`);
    assert.equal(s.turnsCompleted, target);
    assert.equal(s.lastTurn.linkedLaunch, true);
    assert.equal(s.lastTurn.quality, 'perfect');
  }
});

test('short bend pairs carry speed into a buffered second catch and pay for two launches', () => {
  function play(seed, landFirstLaunch, lateRelease = false) {
    const game = new GameEngine();
    game.start(seed);
    const s = game.state;
    let gapStart = 0;
    let gapTime = 0;
    let sawBoostPastNormalCutoff = false;
    let bufferedInGap = false;
    let catchGain, tapered = false, approachSpeed = 0;
    for (let frame = 0; frame < 1800 && s.phase === 'playing' && s.turnsCompleted < 6; frame++) {
      const segment = s.segments[s.currentSegmentIndex];
      if (segment.type === 'straight' && segment.quickSwitch && s.turnsCompleted === 4) {
        if (!s.inputHeld) game.hold();
        assert.equal(s.swing.engaged, false, 'the next anchor waits for the entry');
        bufferedInGap = true;
      } else if (lateRelease && s.turnsCompleted === 3 && segment.type === 'arc' && segment.bendCount === 4) {
        game.hold();
      } else control(game, landFirstLaunch || s.turnsCompleted !== 3);
      game.step();

      const next = s.segments[s.currentSegmentIndex];
      if (next.type === 'straight' && next.quickSwitch) {
        if (!gapStart) gapStart = s.elapsed;
        if (s.pathS >= next.startS + next.length - C.ARC_CONTROL_LEAD && s.speed > s.paceSpeed)
          sawBoostPastNormalCutoff = true;
        approachSpeed = s.speed;
      }
      if (gapStart && !gapTime && next.type === 'arc' && next.bendCount === 5) gapTime = s.elapsed - gapStart;
      if (next.type === 'arc' && next.bendCount === 5 && s.swing.engaged) {
        if (catchGain === undefined) {
          catchGain = s.speed - s.paceSpeed;
          assert.ok(approachSpeed - s.speed < .6, 'the second catch tapers the speed over several steps');
        }
        if (s.pathS - next.startS > s.paceSpeed * C.LINK_CATCH_TAPER_SECONDS + 1) {
          assert.equal(s.burstRemaining, 0);
          assert.equal(s.speed, s.paceSpeed);
          tapered = true;
        }
      }
    }

    assert.equal(s.turnsCompleted, 6);
    assert.ok(gapTime >= .5 && gapTime <= .8, 'the switch leaves time to release and queue the next catch');
    assert.ok(bufferedInGap);
    assert.equal(sawBoostPastNormalCutoff, landFirstLaunch);
    assert.ok(tapered);
    if (landFirstLaunch) assert.ok(catchGain > 2);
    else assert.equal(catchGain, 0);
    const linked = s.events.find(e => e.type === 'turn' && e.result.linkedLaunch);
    assert.equal(s.linkedLaunches, landFirstLaunch ? 1 : 0);
    if (landFirstLaunch) {
      assert.equal(linked.result.turnId, 9);
      assert.equal(linked.result.points, (C.SCORE_PERFECT + C.BURST_SCORE + C.LINKED_LAUNCH_SCORE) * 6);
    } else assert.equal(linked, undefined);
  }

  play(7, true);
  play(42, true);
  play(42, false);
  play(42, true, true);
  play(13, true);
  play(55, false);
});

test('a same-side link needs two catches even though both bends turn the same way', () => {
  for (const { seed, bend } of [{ seed: 3, bend: 2 }, { seed: 13, bend: 4 }]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    const link = s.segments.find(segment => segment.type === 'straight' && segment.bendCount === bend);
    assert.ok(link.quickSwitch && link.sameDirection);
    while (s.phase === 'playing' && s.elapsed < 35) {
      if (s.turnsCompleted < bend - 1) control(game);
      else game.hold();
      game.step();
    }
    assert.equal(s.phase, 'crashing');
    assert.ok(s.turnsCompleted >= bend - 1 && s.turnsCompleted <= bend);
    assert.equal(s.linkedLaunches, 0);
  }
});

test('the farmstead varies the first link between four bends and pays for two releases', () => {
  let immediate = 0, secondReversals = 0, secondContinuations = 0, overdriveReversals = 0, late = 0;
  let firstPairTime = 0;
  for (let seed = 0; seed < 100; seed++) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    const links = s.segments.filter(segment => segment.type === 'straight' &&
      segment.quickSwitch && segment.bendCount < 6);
    assert.equal(links.length, 1);
    const link = links[0], bend = link.bendCount;
    assert.ok([1, 2, 3, 4].includes(bend));
    const first = s.segments.find(segment => segment.type === 'arc' && segment.bendCount === bend);
    const next = s.segments.find(segment => segment.type === 'arc' && segment.bendCount === bend + 1);
    assert.equal(first.direction === next.direction, !!link.sameDirection);
    if (bend === 1) {
      immediate++;
      assert.equal(link.sameDirection, undefined);
    } else if (bend === 4) late++;
    else if (bend === 3) {
      overdriveReversals++;
      assert.equal(first.profile, 'gentle');
      assert.equal(next.profile, 'sweeper');
      assert.equal(link.sameDirection, undefined);
    } else if (link.sameDirection) {
      secondContinuations++;
      assert.ok(first.radius >= 44 && next.radius < 44);
    } else secondReversals++;
    let firstExit = 0, gap = 0, paidAt = 0, firstOverdrive;
    while (s.phase === 'playing' && s.turnsCompleted < 5) {
      const before = s.turnsCompleted;
      control(game);
      game.step();
      if (before === bend - 1 && s.turnsCompleted === bend) firstExit = s.elapsed;
      if (!gap && firstExit && s.swing.engaged && s.swing.turnId === next.id) gap = s.elapsed - firstExit;
      if (s.turnsCompleted === before) continue;
      if (s.turnsCompleted === 3) firstOverdrive = s.lastTurn;
      if (s.lastTurn.linkedLaunch) {
        assert.equal(s.lastTurn.turnId, next.id);
        assert.equal(paidAt, 0);
        paidAt = s.elapsed;
        if (bend === 3) assert.equal(s.lastTurn.overdriveExtended, true);
      }
    }
    assert.equal(s.turnsCompleted, 5);
    assert.ok(gap >= .49 && gap < .9, `link gap on road ${seed}: ${gap}`);
    assert.ok(paidAt > 0);
    assert.equal(firstOverdrive.overdrive, true);
    assert.equal(firstOverdrive.linkedLaunch, bend === 2);
    if (bend === 1) firstPairTime += paidAt;
  }
  assert.ok(immediate >= 20 && secondReversals >= 15 && secondContinuations >= 15 && overdriveReversals >= 10 && late >= 8);
  assert.ok(firstPairTime / immediate < 6.2);
});

test('the fast reversal pays for an early link and offers a centred Overdrive extension', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  for (const [delay, extended] of [[0, false], [6, true], [13, false]]) {
    for (const seed of [2, 9, 18]) {
      const game = new GameEngine(); game.start(seed);
      const s = game.state;
      let cue, turnId = -1, released = false, linked, catchGain, fourth;
      for (let frame = 0; frame < 1800 && s.phase === 'playing' && s.turnsCompleted < 6; frame++) {
        const arc = s.segments[s.activeArcIndex];
        if (arc?.type === 'arc' && (arc.bendCount === 3 || arc.bendCount === 4) &&
            arc.bendCount === s.turnsCompleted + 1 && s.pathS >= arc.startS) {
          if (turnId !== arc.id) { turnId = arc.id; cue = undefined; released = false; }
          const holdTicks = arc.bendCount === 3 ? 6 : delay;
          if (s.swing.releaseReady) cue ??= frame;
          if (!released && cue !== undefined && frame >= cue + holdTicks) { game.release(); released = true; }
          else if (!released) game.hold();
          if (arc.bendCount === 4 && s.swing.engaged) catchGain ??= s.speed / s.paceSpeed;
        } else control(game);
        const turns = s.turnsCompleted;
        game.step();
        if (turns === 3 && s.turnsCompleted === 4) fourth = s.lastTurn;
        if (s.turnsCompleted === 4 && !linked) {
          const feedback = selectDrivingFeedback(s, 3, []);
          if (feedback.title) linked = feedback;
        }
      }
      assert.equal(s.turnsCompleted, 6);
      assert.ok(catchGain > 1.2);
      assert.equal(fourth.linkedLaunch, true);
      assert.equal(fourth.overdriveExtended, extended);
      assert.equal(fourth.overdrivePoints, undefined);
      assert.equal(linked.title, extended ? 'OVERDRIVE EXTENDED' : 'LINKED LAUNCH');
      if (extended) assert.equal(linked.recovery, 'LINKED LAUNCH');
    }
  }
});

test('three linked bends earn a longer rush and leave time to settle before the next catch', () => {
  function play(seed, canceledBend) {
    const game = new GameEngine();
    game.start(seed);
    const s = game.state;
    const turns = new Map();
    let rush = 0, settled = 0;
    for (let frame = 0; frame < 2800 && s.phase === 'playing' && s.turnsCompleted < 13; frame++) {
      const arc = s.segments[s.activeArcIndex];
      control(game, arc?.bendCount !== canceledBend);
      game.step();
      const segment = s.segments[s.currentSegmentIndex];
      if (segment.bendCount === 12 && segment.type === 'straight') {
        if (s.speed >= s.paceSpeed * 1.14) rush += C.FIXED_DT;
        if (!s.burstRemaining) settled += C.FIXED_DT;
      } else if (segment.bendCount === 13 && segment.type === 'arc' && s.swing.engaged && s.turnsCompleted === 12) {
        assert.equal(s.speed, s.paceSpeed, 'the next pull starts at ordinary pace');
      }
      if (!s.lastTurn || turns.has(s.turnsCompleted)) continue;
      turns.set(s.turnsCompleted, { ...s.lastTurn, burst: s.burstRemaining, multiplier: s.multiplier });
      if (s.turnsCompleted === 12) {
        const straight = s.segments[s.currentSegmentIndex];
        assert.equal(straight.type, 'straight');
        assert.ok(straight.length >= track.minimumApproachLength(straight.startS, 2));
        assert.equal(straight.goldLine, undefined);
        assert.equal(s.events.some(event => event.type === 'overdrive' && event.tripleLink && event.time === s.elapsed), s.lastTurn.tripleLink);
      }
    }
    assert.equal(s.turnsCompleted, 13);
    assert.equal(s.tripleLinks, canceledBend < 0 ? 1 : 0);
    game.start(seed);
    assert.equal(game.state.tripleLinks, 0, 'a retry starts with a fresh summary');
    return { turns, rush, settled };
  }

  for (const seed of [7, 42, 64]) {
    const { turns, rush, settled } = play(seed, -1);
    assert.equal(turns.get(10).linkedLaunch, false);
    assert.equal(turns.get(11).linkedLaunch, true);
    assert.equal(turns.get(11).tripleLink, false);
    const final = turns.get(12);
    assert.equal(final.tripleLink, true);
    assert.equal(final.overdrive, true);
    assert.equal(final.overdrivePoints, undefined);
    assert.ok(final.burst > C.OVERDRIVE_SECONDS && final.burst <= C.TRIPLE_LINK_MAX_BURST_SECONDS);
    assert.ok(rush >= 1.6, 'the earned speed carries down the straight');
    assert.ok(settled >= C.TRIPLE_LINK_APPROACH_RESERVE_SECONDS, 'the next bend retains a clear approach');
    assert.equal(final.points, (C.SCORE_PERFECT + C.BURST_SCORE + C.TRIPLE_LINK_SCORE) * final.multiplier);
    assert.equal(turns.get(13).tripleLink, false);
    assert.equal(turns.get(13).overdriveExtended, true);
    assert.equal(turns.get(13).multiplier, 8);
    for (const missed of [10, 11, 12]) {
      const finish = play(seed, missed).turns.get(12);
      assert.equal(finish.tripleLink, false);
      if (missed === 10) {
        assert.equal(finish.linkedRecoveryCarry, true);
        assert.ok(finish.burst <= C.LINKED_RECOVERY_BURST_SECONDS);
      } else {
        assert.equal(finish.linkedRecoveryCarry, undefined);
        assert.ok(finish.burst <= C.OVERDRIVE_SECONDS);
      }
    }
  }
});

test('a centred last pair holds its Linked Launch speed after an early miss', () => {
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  function drive(seed, firstCue, aimCentre) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state, first = track.firstTripleLinkStart(seed), finish = first + 2;
    let turnId, released = false, result, lastBoost, peak = 0;
    for (let tick = 0; tick < 2800 && s.phase === 'playing'; tick++) {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.type === 'arc' && arc.id > s.lastScoredTurnId && s.pathS >= arc.startS &&
          (arc.bendCount === first || arc.bendCount === first + 1 || arc.bendCount === finish && !aimCentre)) {
        if (arc.id !== turnId) { turnId = arc.id; released = false; }
        const ready = s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS;
        if (arc.bendCount === first && firstCue === undefined && ready) return tick;
        if (!released && (arc.bendCount === first ? tick >= firstCue - 1 : ready)) {
          game.release(); released = true;
        } else if (!released) game.hold();
      } else if (s.turnsCompleted === first && s.segments[s.currentSegmentIndex]?.type === 'straight') game.hold();
      else control(game);
      const before = s.turnsCompleted;
      game.step();
      if (before === first - 1 && s.turnsCompleted === first) assert.equal(s.lastTurn.slingshot, false);
      if (s.turnsCompleted === finish && !result) {
        result = { turn: s.lastTurn, boost: s.burstRemaining, feedback: selectDrivingFeedback(s, 0, []) };
        assert.equal(s.launchChain, 2);
      }
      if (s.segments[s.currentSegmentIndex]?.bendCount === finish && s.turnsCompleted === finish) {
        if (!result.feedback.title) result.feedback = selectDrivingFeedback(s, 0, []);
        peak = Math.max(peak, s.speed / s.paceSpeed - 1);
        if (s.burstRemaining > 0) lastBoost = s.elapsed;
      }
      if (s.swing.engaged && s.segments[s.swing.anchorIndex]?.bendCount === finish + 1) {
        assert.equal(s.speed, s.paceSpeed);
        assert.ok(s.elapsed - lastBoost >= C.TRIPLE_LINK_APPROACH_RESERVE_SECONDS);
        return { ...result, peak };
      }
    }
    assert.fail('the following cable should attach');
  }
  for (const seed of [2, 42]) {
    const firstCue = drive(seed);
    const wide = drive(seed, firstCue, false);
    const centred = drive(seed, firstCue, true);
    assert.ok(wide.turn.linkedLaunch && centred.turn.linkedLaunch);
    assert.equal(centred.turn.tripleLink, false);
    assert.equal(centred.turn.points, wide.turn.points);
    assert.equal(wide.turn.linkedRecoveryCarry, undefined);
    assert.equal(centred.turn.linkedRecoveryCarry, true);
    assert.equal(wide.boost, C.LINKED_BURST_SECONDS);
    assert.ok(centred.boost > wide.boost + .19 && centred.boost <= C.LINKED_RECOVERY_BURST_SECONDS);
    assert.equal(centred.peak, wide.peak);
    assert.equal(centred.feedback.title, 'LINKED LAUNCH');
    assert.match(centred.feedback.recovery, /^LONGER BOOST/);
  }
});

test('the Triple Link finish still rewards a short reaction to cyan', () => {
  for (const seed of [7, 42, 64]) {
    const game = new GameEngine();
    game.start(seed);
    const s = game.state;
    let firstCyan, releasedTurn = -1;
    for (let frame = 0; frame < 2800 && s.phase === 'playing' && s.turnsCompleted < 12; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (s.turnsCompleted < 11) control(game);
      else if (arc?.bendCount === 12 && releasedTurn !== arc.id) {
        if (s.swing.releaseReady) firstCyan ??= s.elapsed;
        if (firstCyan !== undefined && s.elapsed - firstCyan >= .12) {
          game.release();
          releasedTurn = arc.id;
        } else game.hold();
      }
      game.step();
    }
    assert.equal(s.turnsCompleted, 12);
    assert.equal(s.lastTurn.tripleLink, true);
  }
});

test('an early Triple Link leaves a separate Gold Line at the end of the same stretch', () => {
  const { goldReleaseReady } = load(root + 'track/exitLine.ts');
  for (const seed of [0, 2, 15]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let farmExit, tripleExit, goldReleased = false, settled = 0, caughtAgain = false;
    for (let frame = 0; frame < 2800 && s.phase === 'playing' && s.turnsCompleted < 13; frame++) {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.bendCount === 12 && s.turnsCompleted === 11 && s.pathS >= arc.startS) {
        const line = s.segments[s.activeArcIndex + 1].goldLine;
        assert.ok(line);
        if (!goldReleased && s.pathS >= arc.startS + line.catchDistance) {
          game.hold();
          if (goldReleaseReady(s)) { game.release(); goldReleased = true; }
        }
      } else control(game);
      const before = s.turnsCompleted;
      game.step();
      const road = s.segments[s.currentSegmentIndex];
      if (s.turnsCompleted === 6) farmExit ??= s.elapsed;
      if (s.turnsCompleted === 9 && before === 8) {
        assert.equal(s.lastTurn.tripleLink, true);
        assert.equal(road.goldLine, undefined);
        tripleExit = s.elapsed;
      }
      if (s.turnsCompleted === 9 && road.type === 'straight' && s.speed === s.paceSpeed) settled += C.FIXED_DT;
      if (road.bendCount === 10 && road.type === 'arc' && s.swing.engaged && !caughtAgain) {
        assert.equal(s.speed, s.paceSpeed);
        caughtAgain = true;
      }
    }
    assert.ok(tripleExit - farmExit < 12, `early payoff on road ${seed}`);
    assert.ok(settled >= C.TRIPLE_LINK_APPROACH_RESERVE_SECONDS);
    assert.equal(caughtAgain, true);
    assert.equal(s.turnsCompleted, 13);
    assert.equal(s.tripleLinks, 1);
    assert.equal(s.goldLines, 1);
  }
});

test('the third stretch offers an earlier sharp-to-sweeper link on some seeded roads', () => {
  let earlyRoads = 0, linksWithDelay = 0;
  for (let seed = 0; seed < 100; seed++) {
    const road = track.extendTrack(track.generateInitialTrack(seed), 25, 0, seed);
    const start = track.thirdStretchLinkStart(seed);
    const linkIndex = road.findIndex(part => part.type === 'straight' && part.bendCount === start);
    const [first, link, second] = road.slice(linkIndex - 1, linkIndex + 2);
    const linkedStraights = road.filter(part => part.type === 'straight' && part.bendCount >= 13 && part.bendCount <= 17 && part.quickSwitch);
    assert.deepEqual(linkedStraights, [link]);
    assert.equal(link.quickSwitch, 1);
    if (start === 16) {
      assert.equal(first.profile, 'sweeper');
      assert.equal(second.profile, 'sharp');
      assert.notEqual(first.direction, second.direction);
      continue;
    }
    earlyRoads++;
    assert.equal(start, 14);
    assert.equal(first.profile, 'sharp');
    assert.equal(second.profile, 'sweeper');
    assert.equal(first.direction, second.direction);
    assert.ok(math.segmentLength(second) > math.segmentLength(first));
    for (const delay of [0, 9]) {
      const game = new GameEngine(); game.start(seed);
      const s = game.state;
      let turn = -1, cue, released = false, from, to, paid = false;
      for (let frame = 0; frame < 4200 && s.phase === 'playing' && s.turnsCompleted < 18; frame++) {
        const arc = s.segments[s.activeArcIndex];
        if (arc?.type === 'arc' && (arc.bendCount === 14 || arc.bendCount === 15) &&
            s.pathS >= arc.startS && arc.id > s.lastScoredTurnId) {
          if (arc.id !== turn) { turn = arc.id; cue = undefined; released = false; }
          if (s.swing.releaseReady) cue ??= frame;
          if (!released && cue !== undefined && frame - cue >= (arc.bendCount === 14 ? Math.min(delay, 5) : delay)) {
            game.release(); released = true;
          } else if (!released) game.hold();
        } else control(game);
        const before = s.turnsCompleted;
        game.step();
        if (before === 11 && s.turnsCompleted === 12) from = s.elapsed;
        if (before === 14 && s.turnsCompleted === 15) { to = s.elapsed; paid = s.lastTurn.linkedLaunch; }
      }
      assert.equal(s.turnsCompleted, 18, `same-side pair on road ${seed}`);
      assert.ok(to - from < 10.6, `earlier link on road ${seed}`);
      if (delay === 0) assert.equal(paid, true, `first-cue link on road ${seed}`);
      else linksWithDelay += +paid;
    }
  }
  assert.ok(earlyRoads >= 30 && earlyRoads <= 50);
  assert.ok(linksWithDelay >= earlyRoads * .65 && linksWithDelay < earlyRoads);
});

test('the Mill Farm return varies the release rhythm and keeps the Gold Line after either link', () => {
  const { goldCatchDistance, goldReleaseReady } = load(root + 'track/exitLine.ts');
  let earlyRoads = 0, lateLinks = 0, lateSurvivals = 0, marginalLinks = 0;
  for (let seed = 0; seed < 100; seed++) {
    const road = track.extendTrack(track.generateInitialTrack(seed), 39, 0, seed);
    const start = track.returnFarmLinkStart(seed);
    const links = road.filter(part => part.type === 'straight' && part.bendCount >= 19 && part.bendCount <= 23 && part.quickSwitch);
    assert.deepEqual(links.map(part => part.bendCount), [start]);
    const recovery = road.find(part => part.type === 'straight' && part.bendCount === 24);
    assert.ok(recovery.goldLine && recovery.length >= track.minimumApproachLength(recovery.startS, 2));
    if (start === 22) continue;
    earlyRoads++;
    const i = road.indexOf(links[0]);
    const [first, , second] = road.slice(i - 1, i + 2);
    assert.equal(first.profile, 'sharp');
    assert.equal(second.profile, 'sweeper');
    assert.notEqual(first.direction, second.direction);
    assert.ok(math.segmentLength(second) > 1.35 * math.segmentLength(first));
    for (const delay of [0, 8, 9]) {
      const game = new GameEngine(); game.start(seed);
      const s = game.state;
      let turn = -1, cue = -1, released = false, goldReleased = false;
      let arrival = 0, payoff = 0, linked = false;
      for (let frame = 0; frame < 4800 && s.phase === 'playing' && s.turnsCompleted < 25; frame++) {
        const arc = s.segments[s.activeArcIndex];
        const active = arc?.type === 'arc' && s.pathS >= arc.startS && arc.id > s.lastScoredTurnId;
        if (active && arc.bendCount >= 20 && arc.bendCount <= 21) {
          if (turn !== arc.id) { turn = arc.id; cue = -1; released = false; }
          if (!released) {
            game.hold();
            if (cue < 0 && s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) cue = frame;
            if (cue >= 0 && frame - cue >= delay) { game.release(); released = true; }
          }
        } else if (active && arc.bendCount === 24 && delay === 0) {
          const exit = s.segments[s.activeArcIndex + 1];
          if (!goldReleased && (s.inputHeld || s.pathS >= arc.startS + (goldCatchDistance(s, arc, exit) ?? Infinity))) {
            game.hold();
            if (goldReleaseReady(s)) { game.release(); goldReleased = true; }
          }
        } else control(game);
        const before = s.turnsCompleted;
        game.step();
        if (before === 17 && s.turnsCompleted === 18) arrival = s.elapsed;
        if (before === 20 && s.turnsCompleted === 21) { payoff = s.elapsed; linked = s.lastTurn.linkedLaunch; }
      }
      if (delay === 0) {
        assert.ok(linked && payoff - arrival < 9.5, `early link on road ${seed}`);
        assert.equal(s.goldLines, 1, `Gold Line on road ${seed}`);
        assert.equal(s.turnsCompleted, 25);
      } else if (delay === 8) {
        lateLinks += +linked;
        lateSurvivals += +(s.turnsCompleted === 25);
      } else marginalLinks += +linked;
    }
  }
  assert.ok(earlyRoads >= 20 && earlyRoads <= 45);
  assert.ok(lateLinks >= earlyRoads * .7 && lateSurvivals >= earlyRoads * .9);
  assert.ok(marginalLinks > 0 && marginalLinks < lateLinks);
});

test('Triple Links vary the handoff and leave room for deliberate releases at rising pace', () => {
  let earlyRoutes = 0, lateSameSideFinishes = 0, longMiddlePulls = 0;
  for (const [defaultFinish, reaction] of [[12, 9], [30, 6], [48, 6], [66, 5]]) {
    let earnedAfterDelay = 0, survivedAfterDelay = 0;
    for (const delayFrames of [0, reaction]) for (let seed = 0; seed < 100; seed++) {
      const game = new GameEngine();
      game.start(seed);
      const s = game.state;
      const firstStart = track.firstTripleLinkStart(seed);
      const finish = defaultFinish === 12 ? firstStart + 2 : defaultFinish;
      if (defaultFinish === 30 && delayFrames === 0) {
        const road = track.extendTrack(s.segments, 135, 0, seed);
        for (const bend of [firstStart, 28, 46, 64]) {
          const first = road.findIndex(segment => segment.type === 'arc' && segment.bendCount === bend);
          const [a, firstLink, b, secondLink, c, recovery] = road.slice(first, first + 6);
          assert.equal(firstLink.quickSwitch, 1);
          assert.equal(secondLink.quickSwitch, 2);
          assert.equal(a.direction === b.direction, bend === 28);
          assert.equal(b.direction === c.direction, !!secondLink.sameDirection);
          if (bend === 7) earlyRoutes++;
          if (bend === 10) {
            lateSameSideFinishes += +!!secondLink.sameDirection;
            if (secondLink.sameDirection && track.bendProfileForTurn(seed, 10).name === 'sharp') {
              longMiddlePulls++;
              assert.equal(b.profile, 'sharp');
              assert.ok(b.radius >= 42 && b.sweepAngle > .78);
              assert.ok(Math.abs(c.sweepAngle - .72) < 1e-9);
              assert.ok(firstLink.length >= track.minimumSwitchLength(firstLink.startS) + 6);
            }
          }
          else assert.equal(!!secondLink.sameDirection, bend === 7 || bend >= 46);
          assert.ok(recovery.length >= track.minimumApproachLength(recovery.startS, bend === 7 ? 1.4 : 2));
        }
      }

      let watchedTurn = -1, cue = -1, released = false, earned = false;
      for (let frame = 0; frame < 60 * 195 && s.phase === 'playing' && s.turnsCompleted <= finish; frame++) {
        const arc = s.segments[s.activeArcIndex];
        if (arc?.type !== 'arc' || s.pathS < arc.startS || arc.id <= s.lastScoredTurnId) game.release();
        else if (arc.bendCount < finish - 2 || arc.bendCount > finish) control(game);
        else {
          if (arc.id !== watchedTurn) { watchedTurn = arc.id; cue = -1; released = false; }
          if (!released) {
            game.hold();
            if (cue < 0 && s.swing.releaseReady) cue = frame;
            if (cue >= 0 && frame - cue >= delayFrames) { game.release(); released = true; }
          }
        }
        game.step();
        if (s.turnsCompleted === finish) earned ||= !!s.lastTurn?.tripleLink;
      }
      if (delayFrames === 0) {
        assert.ok(earned, `triple payoff at bend ${finish} on road ${seed}`);
        assert.equal(s.turnsCompleted, finish + 1, `safe carry after bend ${finish} on road ${seed}`);
      } else {
        earnedAfterDelay += +earned;
        survivedAfterDelay += +(s.turnsCompleted === finish + 1);
      }
    }
    assert.ok(earnedAfterDelay >= 50 && earnedAfterDelay <= 90, `band of precise releases around bend ${defaultFinish}: ${earnedAfterDelay}`);
    assert.ok(survivedAfterDelay >= 95, `safe delayed releases around bend ${defaultFinish}: ${survivedAfterDelay}`);
  }
  assert.ok(earlyRoutes >= 20 && earlyRoutes <= 40);
  assert.ok(lateSameSideFinishes >= 15 && lateSameSideFinishes <= 45);
  assert.ok(longMiddlePulls > 0 && longMiddlePulls < lateSameSideFinishes);
});

test('fast solo bends leave room for a launch, a save, and an overhold', () => {
  for (const [seed, profile, delay, slingshot, carries] of [
    [42, 'sharp', 6, true, true],
    [42, 'sweeper', 7, true, true],
    [7, 'sweeper', 8, false, true],
    [42, 'sharp', 9, false, false],
  ]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let target, firstCyan = -1, released = false, launched = false;
    for (let frame = 0; frame < 60 * 145 && s.phase === 'playing'; frame++) {
      const arc = s.segments[s.activeArcIndex];
      const entry = s.segments[s.activeArcIndex - 1];
      const exit = s.segments[s.activeArcIndex + 1];
      if (!target && s.elapsed >= 100 && arc?.type === 'arc' && arc.profile === profile && s.pathS <= arc.startS &&
          entry?.type === 'straight' && !entry.quickSwitch && exit?.type === 'straight' && !exit.quickSwitch && !exit.goldLine) {
        target = arc;
      }
      if (target && arc === target && s.pathS >= arc.startS && s.lastScoredTurnId < target.id) {
        if (!released) {
          if (firstCyan < 0 && s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) firstCyan = frame;
          if (firstCyan >= 0 && frame - firstCyan >= delay) {
            game.release(); released = true;
          } else game.hold();
        }
      } else control(game);
      game.step();
      if (target && s.lastTurn?.turnId === target.id) launched ||= s.lastTurn.slingshot;
      if (target && s.turnsCompleted > target.bendCount) break;
    }
    const label = `road ${seed}, ${profile}, ${delay} ticks`;
    assert.ok(target && released, label);
    assert.equal(launched, slingshot, label);
    assert.equal(s.turnsCompleted > target.bendCount, carries, label);
  }
});

test('wide handoffs keep winches framed with a slower camera in portrait and landscape', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { ANCHOR_SOCKET } = load(root + 'track/anchorRig.ts');
  for (const [width, height] of [[320, 568], [360, 800], [390, 844], [430, 932], [844, 390], [1200, 800]]) {
    const portrait = height > width;
    for (const reducedMotion of [false, true]) for (const seed of [2, 7, 23, 42, 86, 99]) {
      const game = new GameEngine(); game.start(seed); game.setSettings({ reducedMotion });
      const s = game.state, rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, width / height, .1, 280);
      const previousAim = new THREE.Quaternion();
      const nose = new THREE.Vector3(), tail = new THREE.Vector3(), winch = new THREE.Vector3();
      let samples = 0, approachFrames = 0, hiddenFrames = 0;
      while (s.phase === 'playing' && s.turnsCompleted < 49 && s.elapsed < 155) {
        control(game); game.advance(1 / 60);
        const pose = game.renderPose();
        rig.update(camera, { width, height }, s, pose, 1 / 60);
        camera.updateMatrixWorld();
        const aimRate = camera.quaternion.angleTo(previousAim) * 60;
        previousAim.copy(camera.quaternion);
        if (s.turnsCompleted < 45) continue;
        assert.ok(aimRate < (portrait ? 1.31 : 1.21), 'no faster pan on a quick handoff');
        if (portrait) {
          const dirX = Math.cos(pose.heading) * 1.9, dirZ = Math.sin(pose.heading) * 1.9;
          nose.set(pose.x + dirX, .6, pose.z + dirZ).project(camera);
          tail.set(pose.x - dirX, .6, pose.z - dirZ).project(camera);
          assert.ok(Math.hypot((nose.x - tail.x) * width / 2, (nose.y - tail.y) * height / 2) >= 28);
        }
        const arc = math.currentAnchor(s);
        if (!arc || arc.bendCount < 46 || arc.bendCount > 48) continue;
        const station = stationPosition(arc);
        winch.set(station.x, ANCHOR_SOCKET[1], station.z).project(camera);
        const visible = Math.abs(winch.x) <= 1 && Math.abs(winch.y) <= .83 && Math.abs(winch.z) <= 1;
        const attached = s.swing.engaged && s.swing.turnId === arc.id;
        const remaining = arc.startS - s.pathS;
        if (arc.bendCount === 48 && remaining >= 0 && remaining <= s.speed * .1) {
          assert.ok(visible, `wide winch before the catch on road ${seed} at ${width}px`);
          approachFrames++;
        }
        if (!attached) { hiddenFrames = 0; continue; }
        const timing = s.swing.cornerProgress >= .14 && s.swing.cornerProgress <= .92;
        if (!portrait || timing || arc.bendCount === 48) {
          assert.ok(visible, `winch of bend ${arc.bendCount} at ${width}px on road ${seed}`);
          samples++;
        }
        hiddenFrames = visible ? 0 : hiddenFrames + 1;
        assert.ok(hiddenFrames <= 8, `winch of bend ${arc.bendCount} out of frame on road ${seed} at ${width}px`);
      }
      assert.equal(s.turnsCompleted, 49);
      assert.ok(samples > 150);
      assert.ok(approachFrames >= 5);
    }
  }
});

test('compact portrait fits the full inset winch and the car on broad catches and pulls', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const size = { width: 320, height: 568 };
  const point = new THREE.Vector3(), nose = new THREE.Vector3(), tail = new THREE.Vector3();
  for (const fps of [30, 60, 120]) for (const seed of [7, 17, 28, 42, 64, 65]) {
    const game = new GameEngine(); game.start(seed); game.setSettings({ reducedMotion: fps === 30 });
    const s = game.state, rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, size.width / size.height, .1, 280);
    let approachFrames = 0, swingFrames = 0;
    while (s.phase === 'playing' && s.turnsCompleted < 66) {
      control(game); game.advance(1 / fps);
      const pose = game.renderPose();
      rig.update(camera, size, s, pose, 1 / fps); camera.updateMatrixWorld();
      const arc = math.currentAnchor(s, true);
      if (!arc || arc.radius < 55) continue;
      const remaining = arc.startS - s.pathS;
      const approaching = remaining >= 0 && remaining <= s.speed * .2;
      const attached = s.swing.engaged && s.swing.turnId === arc.id;
      if (!approaching && !attached) continue;
      const label = `road ${seed}, bend ${arc.bendCount}, ${fps} FPS`;
      const station = stationPosition(arc);
      assert.ok(math.distanceToSegment(station, arc) < arc.radius && math.distanceToSegment(station, arc) > C.ROAD_HALF_WIDTH + 2, label);
      for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) for (const y of [0, 2]) {
        point.set(station.x + x, y, station.z + z).project(camera);
        assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1, label);
      }
      const dx = Math.cos(pose.heading) * 1.9, dz = Math.sin(pose.heading) * 1.9;
      nose.set(pose.x + dx, .6, pose.z + dz).project(camera);
      tail.set(pose.x - dx, .6, pose.z - dz).project(camera);
      assert.ok(Math.hypot((nose.x - tail.x) * size.width / 2, (nose.y - tail.y) * size.height / 2) >= 29, label);
      approachFrames += +approaching;
      swingFrames += +attached;
    }
    assert.equal(s.turnsCompleted, 66);
    assert.ok(approachFrames >= fps && swingFrames >= fps * 10);
  }
});

test('the next physical winch is visible for the final 300 ms before a reversal catch', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const point = new THREE.Vector3(), previousCar = new THREE.Vector3();
  const previousAim = new THREE.Quaternion();
  for (const [width, height] of [[320, 568], [320, 640], [390, 844], [568, 320]]) {
    const portrait = height > width;
    for (const fps of [30, 60, 120]) for (const seed of [0, 8, 25, 32, 48, 92]) {
      const game = new GameEngine(); game.start(seed); game.setSettings({ reducedMotion: fps === 30 });
      const s = game.state, rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, width / height, .1, 280);
      const checkedBends = new Set();
      let previousFrame = false;
      while (s.phase === 'playing' && s.turnsCompleted < 50 && s.elapsed < 165) {
        control(game); game.advance(1 / fps);
        const pose = game.renderPose();
        rig.update(camera, { width, height }, s, pose, 1 / fps); camera.updateMatrixWorld();
        point.set(pose.x, .55, pose.z).project(camera);
        if (previousFrame) {
          assert.ok(camera.quaternion.angleTo(previousAim) * fps < (portrait ? 1.31 : 1.21));
          assert.ok(Math.abs(point.x - previousCar.x) * fps < 2.71);
          assert.ok(Math.abs(point.y - previousCar.y) * fps < 1.76);
        }
        previousFrame = true;
        previousAim.copy(camera.quaternion);
        previousCar.copy(point);
        const incoming = s.segments[s.nextArcIndex], entry = s.segments[s.nextArcIndex - 1];
        if (incoming?.type !== 'arc' || entry?.type !== 'straight' || !entry.quickSwitch || entry.sameDirection) continue;
        assert.equal(incoming.reversalEntry, true);
        const remaining = incoming.startS - s.pathS;
        if (remaining < 0 || remaining > s.speed * .3) continue;
        checkedBends.add(incoming.id);
        const station = stationPosition(incoming);
        const label = `road ${seed}, bend ${incoming.bendCount}, ${width} × ${height}, ${fps} FPS`;
        assert.ok(math.distanceToSegment(station, incoming) > C.ROAD_HALF_WIDTH + 2, label);
        for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) for (const y of [0, 2]) {
          point.set(station.x + x, y, station.z + z).project(camera);
          assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1, label);
        }
      }
      assert.equal(s.turnsCompleted, 50);
      assert.ok(checkedBends.size > 4);
    }
  }
});

test('reversal zoom holds through the catch and eases in after a single handoff', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  for (const [width, height] of [[320, 568], [390, 844], [568, 320]]) {
    for (const fps of [30, 60, 120]) for (const [seed, bend, consecutive] of [[25, 23, false], [92, 11, true]]) {
      const game = new GameEngine(); game.start(seed); game.setSettings({ reducedMotion: fps === 30 });
      const size = { width, height }, rig = new CameraRig(), s = game.state;
      const camera = new THREE.PerspectiveCamera(64, width / height, .1, 280);
      let caughtAt, scaleAtCatch, scaleAfterHold, peakAfterHold = 0;
      let widest = Infinity, narrowest = 0, leadFrames = 0;
      while (s.phase === 'playing' && s.elapsed < 75) {
        control(game); game.advance(1 / fps);
        rig.update(camera, size, s, game.renderPose(), 1 / fps);
        const arc = s.segments.find(segment => segment.type === 'arc' && segment.bendCount === bend);
        if (!arc) continue;
        const scale = camera.projectionMatrix.elements[5];
        if (s.swing.engaged && s.swing.turnId === arc.id && caughtAt === undefined) {
          assert.equal(arc.reversalEntry, true);
          caughtAt = s.elapsed;
          scaleAtCatch = scale;
        }
        const remaining = arc.startS - s.pathS;
        if (remaining >= 0 && remaining <= s.speed * .3) {
          widest = Math.min(widest, scale);
          narrowest = Math.max(narrowest, scale);
          leadFrames++;
        }
        if (caughtAt === undefined) continue;
        const caughtFor = s.elapsed - caughtAt;
        if (caughtFor <= .105) {
          widest = Math.min(widest, scale);
          narrowest = Math.max(narrowest, scale);
        } else if (caughtFor <= .2) {
          scaleAfterHold ??= scale;
        }
        if (caughtFor > .3) peakAfterHold = Math.max(peakAfterHold, scale);
        if (caughtFor >= .64) break;
      }
      const label = `road ${seed} bend ${bend}, ${width} × ${height}, ${fps} FPS`;
      assert.ok(leadFrames >= Math.floor(fps * .25) && scaleAtCatch && scaleAfterHold, label);
      assert.ok(narrowest / widest < 1.06, `zoom pulse through the catch: ${label}`);
      assert.ok(scaleAfterHold / scaleAtCatch < 1.035, `zoom rush at the catch: ${label}`);
      if (consecutive) assert.ok(peakAfterHold / scaleAtCatch < 1.06, `zoom between linked reversals: ${label}`);
      else assert.ok(peakAfterHold / scaleAtCatch > 1.04, `lens does not return after the catch: ${label}`);

      game.start(7);
      rig.update(camera, size, game.state, game.renderPose(), 1 / fps);
      const fresh = new THREE.PerspectiveCamera(64, width / height, .1, 280);
      new CameraRig().update(fresh, size, game.state, game.renderPose(), 1 / fps);
      assert.deepEqual(camera.projectionMatrix.elements, fresh.projectionMatrix.elements, 'retry clears the held zoom');
    }
  }
});

test('landscape frames the physical winch before wide handoffs and through late release', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { ANCHOR_SOCKET } = load(root + 'track/anchorRig.ts');
  const point = new THREE.Vector3(), previousAim = new THREE.Quaternion();
  const fastReversalRoads = [17, 23, 28];
  for (const [width, height] of [[568, 320], [844, 390], [820, 800], [1024, 768], [1200, 800]]) {
    const seeds = [2, 4, 7, 10, 18, 35, 37, 42, 53];
    if (width === 568 || width === 820) seeds.push(...fastReversalRoads);
    for (const fps of [30, 60, 120]) for (const seed of seeds) {
      const game = new GameEngine(); game.start(seed); game.setSettings({ reducedMotion: fps === 30 });
      const s = game.state, rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, width / height, .1, 280);
      const lead = .2;
      let approachSamples = 0, swingSamples = 0;
      let previousFrame = false;
      while (s.phase === 'playing' && s.turnsCompleted < 66 && s.elapsed < 190) {
        control(game); game.advance(1 / fps);
        rig.update(camera, { width, height }, s, game.renderPose(), 1 / fps);
        camera.updateMatrixWorld();
        if (previousFrame) assert.ok(camera.quaternion.angleTo(previousAim) * fps < 1.21, 'landscape rotation cap');
        previousFrame = true;
        previousAim.copy(camera.quaternion);
        const arc = math.currentAnchor(s, true);
        if (!arc) continue;
        const remaining = arc.startS - s.pathS;
        const fastReversal = arc.bendCount === 65 && fastReversalRoads.includes(seed);
        const approaching = remaining >= 0 && remaining <= s.speed * (fastReversal ? .35 : lead);
        const attached = s.swing.engaged && s.swing.turnId === arc.id;
        const catchingSoon = remaining >= 0 && remaining <= s.speed * .25;
        if (!catchingSoon && !attached) continue;
        const label = `road ${seed}, bend ${arc.bendCount}, ${width} × ${height}, ${fps} FPS, ${attached ? 'attached' : 'approach'}`;
        const station = stationPosition(arc);
        point.set(station.x, ANCHOR_SOCKET[1], station.z).project(camera);
        assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1, label);
        if (!approaching && !attached) continue;
        assert.ok(Math.abs(point.x) <= .89 && point.y >= -.73 && point.y <= .77 && Math.abs(point.z) <= 1, label);
        // The station is wider than its projected socket. Include the footing.
        for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) for (const y of [0, 2]) {
          point.set(station.x + x, y, station.z + z).project(camera);
          assert.ok(Math.abs(point.x) <= .965 && Math.abs(point.y) <= .95 && Math.abs(point.z) <= 1, label);
        }
        approachSamples += +approaching;
        swingSamples += +attached;
      }
      assert.equal(s.turnsCompleted, 66);
      assert.ok(approachSamples >= 66 * Math.floor(fps * lead - 1) && swingSamples > 1000);
    }
  }
});

test('the opening Overdrive reversal fits the incoming winch while keeping a steady camera', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { ANCHOR_SOCKET } = load(root + 'track/anchorRig.ts');
  const point = new THREE.Vector3(), previous = new THREE.Quaternion();
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390]]) {
    for (const fps of [30, 60, 120]) for (const seed of [26, 47, 83]) {
      const game = new GameEngine(); game.start(seed); game.setSettings({ reducedMotion: fps === 60 });
      const s = game.state, rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, width / height, .1, 280);
      let approaching = 0, attached = 0;
      while (s.phase === 'playing' && s.turnsCompleted < 5 && s.elapsed < 20) {
        control(game); game.advance(1 / fps);
        rig.update(camera, { width, height }, s, game.renderPose(), 1 / fps);
        camera.updateMatrixWorld();
        if (s.elapsed > .1) assert.ok(camera.quaternion.angleTo(previous) * fps < (height > width ? 1.31 : 1.21));
        previous.copy(camera.quaternion);
        const arc = math.currentAnchor(s);
        if (arc?.bendCount !== 4) continue;
        const remaining = arc.startS - s.pathS;
        const onApproach = remaining >= 0 && remaining <= s.speed * .2;
        const onCable = s.swing.engaged && s.swing.turnId === arc.id;
        if (!onApproach && !onCable) continue;
        const context = `road ${seed}, ${width} × ${height}, ${fps} FPS`;
        const station = stationPosition(arc);
        point.set(station.x, ANCHOR_SOCKET[1], station.z).project(camera);
        assert.ok(Math.abs(point.x) < .9 && Math.abs(point.y) < .8 && Math.abs(point.z) < 1, context);
        for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) for (const y of [0, 2]) {
          point.set(station.x + x, y, station.z + z).project(camera);
          assert.ok(Math.abs(point.x) < .97 && Math.abs(point.y) < .95 && Math.abs(point.z) < 1, context);
        }
        approaching += +onApproach;
        attached += +onCable;
      }
      assert.equal(s.turnsCompleted, 5);
      assert.ok(approaching >= Math.floor(fps * .15) && attached >= fps);
    }
  }
});

test('turning a playing viewport to landscape keeps the pan bounded and fits the winch', () => {
  const THREE = require('three/webgpu');
  const { CameraRig } = load(root + 'camera/CameraRig.ts');
  const { ANCHOR_SOCKET } = load(root + 'track/anchorRig.ts');
  const game = nearExit({ progress: .4, radius: 56 });
  const rig = new CameraRig(), camera = new THREE.PerspectiveCamera(64, 390 / 844, .1, 280);
  const s = game.state, pose = game.renderPose(), arc = math.currentAnchor(s);
  for (let i = 0; i < 60; i++) rig.update(camera, { width: 390, height: 844 }, s, pose, 1 / 60);

  const size = { width: 568, height: 320 };
  const aim = camera.quaternion.clone();
  for (let i = 0; i < 30; i++) {
    rig.update(camera, size, s, pose, 1 / 60);
    assert.ok(camera.quaternion.angleTo(aim) * 60 < 1.21);
    aim.copy(camera.quaternion);
  }
  assert.equal(camera.aspect, size.width / size.height);
  camera.updateMatrixWorld();
  const station = stationPosition(arc);
  const winch = new THREE.Vector3(station.x, ANCHOR_SOCKET[1], station.z).project(camera);
  const car = new THREE.Vector3(pose.x, .55, pose.z).project(camera);
  assert.ok(Math.abs(winch.x) < .89 && Math.abs(winch.y) < .73 && Math.abs(winch.z) <= 1);
  assert.ok(Math.abs(car.x) <= C.CAMERA_CAR_SAFE_NDC_X_LANDSCAPE);
});

test('a centred farmstead Overdrive sustains speed and still settles before the next catch', () => {
  function play(seed, style, delay = 0) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let lifted = false, duration, result, releaseHeading, lastBoost, firstCyan;
    let peak = 0;
    for (let tick = 0; tick < 2_400 && s.phase === 'playing'; tick++) {
      const target = s.segments[s.activeArcIndex];
      if (target?.type === 'arc' && target.bendCount === 6 && s.pathS >= target.startS) {
        if (!lifted) {
          if (style === 'timed') {
            game.hold();
            if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) firstCyan ??= tick;
            if (firstCyan !== undefined && tick - firstCyan >= delay) game.release();
          } else control(game, style !== 'canceled');
          if (!s.inputHeld) { lifted = true; releaseHeading = s.heading; }
        }
      } else control(game);
      game.step();
      if (s.turnsCompleted === 6 && result === undefined) {
        result = s.lastTurn;
        duration = s.burstRemaining;
      }
      if (s.segments[s.currentSegmentIndex]?.id === 12) {
        if (releaseHeading !== undefined) assert.ok(Math.abs(s.heading - releaseHeading) < 1e-12, 'the released heading remains the player’s line');
        peak = Math.max(peak, s.speed / s.paceSpeed - 1);
        if (s.burstRemaining > 0) lastBoost = s.elapsed;
      }
      if (s.swing.engaged && s.swing.turnId === 13) {
        assert.equal(s.goldLines, 0);
        assert.equal(s.speed, s.paceSpeed);
        if (lastBoost !== undefined) assert.ok(s.elapsed - lastBoost >= C.GOLD_LINE_APPROACH_RESERVE_SECONDS);
        return { result, duration, peak };
      }
    }
    assert.fail('the next tether should attach');
  }
  for (const [seed, nearDelay] of [[7, 2], [42, 6]]) {
    const centred = play(seed, 'centred');
    const near = play(seed, 'timed', nearDelay);
    const wide = play(seed, 'timed');
    const canceled = play(seed, 'canceled');
    assert.equal(centred.result.quality, 'perfect');
    assert.equal(wide.result.quality, 'perfect');
    assert.ok(centred.result.overdrive && wide.result.overdrive);
    assert.equal(centred.result.points, wide.result.points);
    assert.ok(Math.abs(centred.peak - C.OVERDRIVE_SPEED_RATIO) < 1e-9);
    assert.ok(Math.abs(centred.peak - wide.peak) < 1e-9);
    assert.equal(wide.duration, C.OVERDRIVE_SECONDS);
    assert.equal(centred.duration, wide.duration + C.CENTERED_RECOVERY_EXTRA_SECONDS);
    assert.equal(near.result.points, centred.result.points);
    assert.ok(wide.duration < near.duration && near.duration < centred.duration);
    assert.equal(canceled.result.slingshot, false);
    assert.equal(canceled.duration, 0);
  }
});

test('Gold Line rewards an actual wide slingshot and extends the burst without steering the car', () => {
  const {goldReleaseReady} = load(root + 'track/exitLine.ts');
  function play(seed, takeGoldLine, allowReward, bend = 6) {
    const game = new GameEngine();
    game.start(seed);
    const s = game.state;
    let released = false;
    let aimed = false;
    let observedExtension = false;
    let lastBoost = -1;
    let reachedNextAtPace = false;
    for (let frame = 0; frame < 4000 && s.phase === 'playing' && s.turnsCompleted < bend + 2; frame++) {
      const anchor = s.segments[s.activeArcIndex];
      const exit = s.segments[s.activeArcIndex + 1];
      const gold = exit?.type === 'straight' ? exit.goldLine : undefined;
      if (takeGoldLine && gold && anchor?.type === 'arc' && anchor.bendCount === bend && s.lastScoredTurnId < anchor.id) {
        if (s.pathS >= anchor.startS + gold.catchDistance && !released) {
          if (goldReleaseReady(s)) {
            game.release(allowReward); released = true; aimed = true;
          } else game.hold();
        }
      } else control(game);
      const heading = s.heading, burst = s.burstRemaining, hits = s.goldLines, score = s.score;
      game.step();
      if (s.goldLines > hits) {
        const award = s.events.findLast(event => event.type === 'goldLine');
        assert.equal(award.segmentId, s.segments[s.currentSegmentIndex].id);
        assert.equal(award.turnId, s.lastTurn.turnId);
        assert.equal(award.overdrive, s.overdriveActive);
        assert.ok(s.burstRemaining > burst);
        assert.ok(s.burstRemaining <= C.GOLD_LINE_MAX_BURST_SECONDS);
        if (bend === 6) assert.ok(s.burstRemaining >= 1.35, 'the farmstead surge lasts beyond the kick');
        assert.ok(Math.abs(s.heading - heading) < 1e-12);
        assert.ok(Math.abs(s.score - score - s.speed * C.FIXED_DT - C.GOLD_LINE_SCORE * s.multiplier) < 1e-8);
        assert.equal(s.goldKickRemaining, C.GOLD_LINE_KICK_SECONDS);
        game.step();
        const ordinaryGain = s.overdriveActive ? C.OVERDRIVE_SPEED_RATIO
          : C.BURST_SPEED_RATIO + s.lastTurn.launchPrecision * C.CENTERED_BURST_EXTRA_SPEED;
        const withoutKick = s.paceSpeed * (1 + ordinaryGain * Math.min(1, s.burstRemaining / .25));
        assert.ok(Math.abs(s.speed - withoutKick - s.paceSpeed * C.GOLD_LINE_KICK_RATIO) < 1e-8);
        assert.ok(Math.abs(s.heading - heading) < 1e-12);
        observedExtension = true;
      }
      const road = s.segments[s.currentSegmentIndex];
      if (observedExtension && road.type === 'straight' && road.bendCount === bend && s.burstRemaining > 0) {
        lastBoost = s.elapsed;
      }
      if (observedExtension && road.type === 'arc' && road.bendCount === bend + 1 && !reachedNextAtPace) {
        assert.ok(lastBoost >= 0 && s.elapsed - lastBoost >= C.GOLD_LINE_APPROACH_RESERVE_SECONDS);
        assert.equal(s.speed, s.paceSpeed);
        reachedNextAtPace = true;
      }
    }
    assert.equal(s.turnsCompleted, bend + 2);
    assert.equal(s.goldKickRemaining, 0);
    assert.equal(reachedNextAtPace, observedExtension);
    return { hits:s.goldLines, aimed, observedExtension };
  }

  for (const seed of [7,42,64]) {
    assert.equal(play(seed,false,true).hits,0);
    assert.deepEqual(play(seed,true,true),{hits:1,aimed:true,observedExtension:true});
    assert.deepEqual(play(seed,true,false),{hits:0,aimed:true,observedExtension:false});
    assert.deepEqual(play(seed,true,true,18),{hits:1,aimed:true,observedExtension:true});
  }
});

test('Mill Farm offers a reachable Gold catch after both inside and outside approaches', () => {
  const { goldCatchDistance, goldCatchReady, goldReleaseReady } = load(root + 'track/exitLine.ts');
  const { selectDrivingFeedback } = load(root + 'ui/feedbackPolicy.ts');
  for (const [seed, useEarlyFifth, minCatch, maxCatch] of [
    [4, true, 0, 1],
    [7, true, 13, 16],
    [42, true, 12, 16],
    [42, false, 3.3, 3.9],
    [64, true, 13, 16],
  ]) {
    const game = new GameEngine(); game.start(seed);
    const s = game.state;
    let releasedFifth = false, releasedSixth = false, showedCatch = false, catchDistance;
    for (let frame = 0; frame < 1600 && s.phase === 'playing' && s.turnsCompleted < 7; frame++) {
      const arc = s.segments[s.activeArcIndex];
      const nextIndex = arc?.bendCount === 6 ? s.activeArcIndex : s.nextArcIndex;
      const next = s.segments[nextIndex], exit = s.segments[nextIndex + 1];
      if (useEarlyFifth && arc?.bendCount === 5 && s.turnsCompleted === 4 && s.pathS >= arc.startS) {
        if (!releasedFifth) {
          game.hold();
          if (s.swing.releaseReady) { game.release(); releasedFifth = true; }
        }
      } else if (s.turnsCompleted === 5 && next?.bendCount === 6 && s.pathS >= next.startS - 6) {
        assert.equal(next.type, 'arc');
        assert.equal(exit.type, 'straight');
        if (!releasedSixth && !s.inputHeld) {
          const mark = goldCatchDistance(s, next, exit);
          assert.notEqual(mark, undefined);
          catchDistance ??= mark;
          assert.ok(Math.abs(catchDistance - mark) < 1e-8, 'the mark stays fixed during the coast');
          if (goldCatchReady(s) && s.edgeWarning <= .45) {
            const notice = { type: 'objective', runId: s.runId, time: s.elapsed, text: 'Objective met' };
            const feedback = selectDrivingFeedback(s, 0, [notice]);
            assert.equal(feedback.text, 'GOLD LINE · HOLD');
            assert.equal(feedback.title, '');
            showedCatch = true;
          }
          if (s.pathS >= next.startS + mark) game.hold();
        }
        if (s.inputHeld) {
          assert.equal(goldCatchDistance(s, next, exit), undefined, 'the catch mark clears as the cable takes load');
          assert.equal(goldCatchReady(s), false);
          if (goldReleaseReady(s)) { game.release(); releasedSixth = true; }
        }
      } else control(game);
      game.step();
    }
    assert.ok(catchDistance >= minCatch && catchDistance <= maxCatch, `road ${seed}: ${catchDistance}`);
    assert.equal(showedCatch, true, `road ${seed} showed a Gold catch prompt`);
    assert.equal(releasedSixth, true, `road ${seed} never reached the Gold release`);
    assert.equal(s.turnsCompleted, 7);
    assert.equal(s.goldLines, 1);
  }
});

test('later Gold catches move with a wide arrival from the previous release', () => {
  const { goldCatchDistance, goldCatchReady, goldReleaseReady } = load(root + 'track/exitLine.ts');
  for (const [bend, minimumHits, releaseDelay, minimumCarry = 97] of [
    [18, 75, 0], [24, 95, 0], [42, 95, 0], [54, 95, 0],
    [18, 20, 6, 85], [24, 5, 6], [42, 70, 6], [54, 50, 6, 95],
  ]) {
    let hits = 0, carried = 0, moved = 0, prompted = 0;
    for (let seed = 0; seed < 100; seed++) {
      const game = new GameEngine(); game.start(seed);
      const s = game.state;
      let releasedApproach = false, releasedGold = false, mark, firstCue, sawPrompt = false, paid = false;
      for (let tick = 0; tick < 60 * 190 && s.phase === 'playing' && s.turnsCompleted <= bend; tick++) {
        const active = s.segments[s.activeArcIndex], next = s.segments[s.nextArcIndex];
        const target = active?.bendCount === bend ? active : next;
        const targetIndex = target === active ? s.activeArcIndex : s.nextArcIndex;
        if (active?.type === 'arc' && active.bendCount === bend - 1 && active.id > s.lastScoredTurnId && s.pathS >= active.startS) {
          if (!releasedApproach) {
            game.hold();
            if (s.swing.releaseReady && s.swing.chargedTime >= C.CHARGE_SECONDS) { game.release(); releasedApproach = true; }
          }
        } else if (s.turnsCompleted === bend - 1 && target?.type === 'arc' && target.bendCount === bend &&
            s.pathS >= target.startS - C.ARC_CONTROL_LEAD) {
          const exit = s.segments[targetIndex + 1];
          assert.ok(exit.goldLine);
          if (!releasedGold && !s.inputHeld) {
            const catchDistance = goldCatchDistance(s, target, exit);
            assert.notEqual(catchDistance, undefined);
            if (mark === undefined) {
              mark = catchDistance;
              moved += +(Math.abs(mark - exit.goldLine.catchDistance) > 1);
            }
            assert.ok(Math.abs(mark - catchDistance) < 1e-8);
            sawPrompt ||= goldCatchReady(s);
            if (s.pathS >= target.startS + mark) game.hold();
          }
          if (s.inputHeld && goldReleaseReady(s)) firstCue ??= tick;
          if (s.inputHeld && firstCue !== undefined && tick - firstCue >= releaseDelay) { game.release(); releasedGold = true; }
        } else control(game);
        const previousGold = s.goldLines;
        game.step();
        if (s.goldLines > previousGold && s.segments[s.currentSegmentIndex]?.bendCount === bend) {
          assert.equal(paid, false);
          paid = true;
        }
      }
      hits += +paid;
      carried += +(s.turnsCompleted === bend + 1);
      prompted += +sawPrompt;
    }
    assert.ok(moved >= 95 && prompted >= 95, `catch cue on bend ${bend}: ${moved} moved, ${prompted} prompted`);
    assert.ok(hits >= minimumHits && carried >= minimumCarry, `Gold recovery on bend ${bend}/${releaseDelay} ticks: ${hits} paid, ${carried} carried`);
  }
});

test('Gold paint anticipates an approaching aim before the release is valid', () => {
  const { aimsAtGoldLine, goldLineApproach } = load(root + 'track/exitLine.ts');
  const exit = track.createStraight({ x: 0, z: 0 }, 0, 60);
  exit.goldLine = { distance: 12, lateral: -1.25, halfWidth: .69, catchDistance: 5 };
  const { state } = nearExit({ progress: .85 });
  Object.assign(state, { carX: 0, carZ: -2.3, heading: 0, turnRate: .55 });
  assert.equal(aimsAtGoldLine(state, exit), false);
  const lead = goldLineApproach(state, exit);
  assert.ok(lead > .65 && lead < 1);
  state.turnRate = -.55;
  assert.equal(goldLineApproach(state, exit), 0);
  state.turnRate = .55;
  state.carZ = -1.7;
  assert.equal(aimsAtGoldLine(state, exit), true);
  assert.equal(goldLineApproach(state, exit), 1);
  state.swing.engaged = false;
  assert.equal(goldLineApproach(state, exit), 0);
});

test('Gold Line rewards precise releases and a near miss at Mill Farm can still launch', () => {
  const { goldReleaseReady } = load(root + 'track/exitLine.ts');
  for (const [bend, delayFrames, minimumHits, maximumHits, minimumShots] of [
    [6, 0, 100, 100, 100],
    [6, 7, 50, 82, 100],
    [6, 9, 0, 25, 0],
    [24, 0, 98, 100, 98],
    [24, 5, 45, 80, 96],
    [42, -1, 0, 3, 100],
    [42, 0, 98, 100, 98],
    [42, 5, 88, 100, 96],
    [54, -1, 0, 20, 100],
    [54, 0, 96, 100, 96],
  ]) {
    let hits = 0, carried = 0, shots = 0;
    for (let seed = 0; seed < 100; seed++) {
      const game = new GameEngine(); game.start(seed);
      const s = game.state;
      let firstCue = -1, released = false, paid = false, launched = false;
      for (let frame = 0; frame < 60 * 150 && s.phase === 'playing' && s.turnsCompleted <= bend; frame++) {
        const arc = s.segments[s.activeArcIndex], exit = s.segments[s.activeArcIndex + 1];
        if (arc?.type !== 'arc' || s.pathS < arc.startS || arc.id <= s.lastScoredTurnId) game.release();
        else if (arc.bendCount !== bend || delayFrames < 0) control(game);
        else if (!released && exit?.goldLine && s.pathS >= arc.startS + exit.goldLine.catchDistance) {
          game.hold();
          if (firstCue < 0 && goldReleaseReady(s)) firstCue = frame;
          if (firstCue >= 0 && frame - firstCue >= delayFrames) { game.release(); released = true; }
        }
        const previous = s.goldLines;
        game.step();
        if (s.turnsCompleted === bend && s.lastTurn?.slingshot) launched = true;
        if (s.goldLines > previous && s.segments[s.currentSegmentIndex]?.bendCount === bend) {
          assert.equal(s.goldKickRemaining, C.GOLD_LINE_KICK_SECONDS);
          assert.equal(paid, false);
          paid = true;
        }
      }
      hits += +paid;
      carried += +(s.turnsCompleted > bend);
      shots += +launched;
    }
    assert.ok(carried >= 97, `safe Gold Line runs at bend ${bend}/${delayFrames} ticks: ${carried}`);
    assert.ok(hits >= minimumHits && hits <= maximumHits, `paid Gold Lines at bend ${bend}/${delayFrames} ticks: ${hits}`);
    assert.ok(shots >= minimumShots, `slingshots at bend ${bend}/${delayFrames} ticks: ${shots}`);
  }
});

test('a marked Gold attempt records a near miss once at the actual crossing', () => {
  const { goldCatchDistance, goldReleaseReady } = load(root + 'track/exitLine.ts');
  const game = new GameEngine();
  for (const mode of ['ordinary', 'hit', 'near', 'canceled']) {
    game.start(42);
    const s = game.state, road = s.segments.find(segment => segment.type === 'straight' && segment.bendCount === 6);
    let cue, catchMark, released = false, event;
    for (let tick = 0; tick < 3700 && s.phase === 'playing' && s.turnsCompleted < 12; tick++) {
      const active = s.segments[s.activeArcIndex], target = active?.bendCount === 6 ? active : s.segments[s.nextArcIndex];
      if (mode !== 'ordinary' && target?.type === 'arc' && target.bendCount === 6 &&
          s.turnsCompleted === 5 && s.pathS >= target.startS - C.ARC_CONTROL_LEAD) {
        if (!released && !s.inputHeld) {
          catchMark ??= goldCatchDistance(s, target, road);
          if (s.pathS >= target.startS + catchMark) game.hold();
        }
        if (s.inputHeld && goldReleaseReady(s)) cue ??= tick;
        if (s.inputHeld && cue !== undefined && tick - cue >= (mode === 'hit' ? 0 : 8)) {
          game.release(mode !== 'canceled'); released = true;
        }
      } else control(game);
      const score = s.score, burst = s.burstRemaining;
      game.step();
      const latest = s.events.at(-1);
      if (latest?.type === 'goldNearMiss' && latest.time === s.elapsed) {
        assert.equal(event, undefined);
        assert.equal(latest.segmentId, road.id);
        assert.ok(Math.abs(Math.abs(latest.lateral - road.goldLine.lateral) - road.goldLine.halfWidth - s.closestGoldMiss) < 1e-10);
        assert.ok(Math.abs(s.score - score - s.speed * C.FIXED_DT) < 1e-9);
        assert.ok(s.burstRemaining < burst);
        assert.equal(s.goldKickRemaining, 0);
        assert.equal(s.lastTurn.slingshot, true);
        event = latest;
      }
    }
    assert.equal(s.turnsCompleted, 12);
    if (mode === 'near') {
      assert.ok(event && s.closestGoldMiss > .04 && s.closestGoldMiss < .09);
      assert.ok(!s.events.includes(event), 'the result keeps the closest approach after the event leaves the queue');
      assert.equal(s.goldLines, 0);
    } else {
      assert.equal(event, undefined);
      assert.equal(s.closestGoldMiss, null);
      assert.equal(s.goldLines, mode === 'hit' ? 1 : 0);
    }
  }
  game.start(42);
  assert.equal(game.state.closestGoldMiss, null);
});
