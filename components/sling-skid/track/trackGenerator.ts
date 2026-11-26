import type { ArcSegment, StraightSegment, TrackSegment, Vec2 } from '../store/types';
import { ARC_CONTROL_LEAD, GOLD_LINE_CATCH_DISTANCE, GOLD_LINE_HALF_WIDTH, GOLD_LINE_LATERAL, OVERDRIVE_SPEED_RATIO, MIN_APPROACH_SECONDS,
  ROAD_WIDTH, SEGMENT_BUFFER_AHEAD, SLING_REFERENCE_SPEED } from '../store/constants';
import { paceAtDistance } from '../store/speedProgression';
import { segmentRandom } from '../store/random';
import { clamp, distanceToSegment, sampleRoad, segmentLength } from './roadMath';
export { isOnRoad } from './roadMath';

export const ROAD_CLEARANCE = ROAD_WIDTH + 2.8 + 0.5;
export const MAX_TRACK_HEADING = 1.1;
const MAX_ATTEMPTS = 8;
const SWITCH_RETURN_SWEEP = .78;
const SAME_SIDE_SECOND_SWEEP = .72;
const VILLAGE_LONG_MIN_SWEEP = 1.18;
const SAME_SIDE_SETUP_HEADING = .58;
const FAST_LINK_MAX_RADIUS_SCALE = 1.8;
const LATE_LINK_MAX_RADIUS_SCALE = 1.93;
const TRIPLE_EXIT_MAX_RADIUS_SCALE = 1.39;
const TRIPLE_EXIT_RADIUS_LIMIT = 103;
const SAME_SIDE_FINISH_RADIUS_SCALE = 1.41;
const SAME_SIDE_FINISH_RADIUS_LIMIT = 111;
const FAST_GOLD_MAX_RADIUS = 104;
const LATE_GOLD_MAX_RADIUS = 94;
const LATE_GOLD_START_BEND = 49;
const VILLAGE_EXIT_TURN_RATE = .35;
const LATE_GOLD_EXTRA_WIDTH = .5;
const FAST_GOLD_PULL_SECONDS = 2.1;
const OPENING_SHARP_MIN_RADIUS = 21.7;
const MEADOW_TRIPLE_SWEEP_SHIFT = .06;
const MEADOW_MIDDLE_APPROACH_EXTRA = 6;
const OPENING_REVERSAL_EXTRA = 5.5;
const FARM_RETURN_REVERSAL_EXTRA = 3.2;
const VILLAGE_RETURN_REVERSAL_EXTRA = 2.4;
const FAST_SOLO_RADIUS_RAMP = { startSpeed: 29, startMean: 23, maxMean: 50, metresPerSpeed: 3.65 };
const FAST_VILLAGE_LINK_PACE = 31;
const FIRST_GOLD = { bend: 6, radius: 50, pullSeconds: [1.61, 1.84, 2.10], catchDistance: 3.6, distance: 9, lateral: 1.575, halfWidth: 1.075 };

export function firstTripleLinkStart(seed: number) {
  return segmentRandom(seed ^ 0xcf433, 0)() < .35 ? 7 : 10;
}

export function thirdStretchLinkStart(seed: number) {
  return segmentRandom(seed ^ 0xe17a, 0)() < .35 ? 14 : 16;
}

export function returnFarmLinkStart(seed: number) {
  return segmentRandom(seed ^ 0xf71d93, 0)() < .37 ? 20 : 22;
}

function sameSideTripleLink(seed: number, bend: number) {
  // Vary the first visit's finish. The second visit shares a side on entry.
  // At higher pace, the two final winches share a side to limit camera travel.
  return bend === 28 || (bend === 8 && firstTripleLinkStart(seed) === 7)
    || (bend === 11 && firstTripleLinkStart(seed) === 10 && segmentRandom(seed ^ 0x42bfad, bend)() < .4)
    || (bend >= 47 && bend % 18 === 11);
}
function hasLongMiddleTriple(seed: number) {
  return sameSideTripleLink(seed, 11) && bendProfileForTurn(seed, 10).name === 'sharp';
}
function villageSharpFirst(seed: number, turn: number): boolean {
  const circuit = Math.floor(turn / 18);
  return circuit > 0 && segmentRandom(seed ^ 0xb10e8f, circuit)() < .5;
}
function hasEarlyVillageLink(seed: number, bend: number) {
  const circuit = Math.floor(bend / 18);
  return circuit > 0 && bend % 18 >= 13 && segmentRandom(seed ^ 0x343741, circuit)() < .38;
}
function switchStageAfter(seed: number, bend: number): 1 | 2 | undefined {
  if (bend >= 1 && bend <= 4) {
    // Some roads link the first two pulls without changing the opening bend.
    if (segmentRandom(seed ^ 0x168bb, 0)() < .30) return bend === 1 ? 1 : undefined;
    // Put the first switch sooner when the third bend asks for a stronger pull.
    const early = bendProfileForTurn(seed, 2).name !== 'gentle';
    // Some light thirds throw the launch into an immediate reversal.
    const firstLink = early ? 2 : segmentRandom(seed ^ 0xd9f217, 0)() < .45 ? 3 : 4;
    return bend === firstLink ? 1 : undefined;
  }
  if (bend >= 7 && bend <= 11) {
    const start = firstTripleLinkStart(seed);
    return bend === start ? 1 : bend === start + 1 ? 2 : undefined;
  }
  if (bend >= 13 && bend <= 17) return bend === thirdStretchLinkStart(seed) ? 1 : undefined;
  if (bend >= 19 && bend <= 23) return bend === returnFarmLinkStart(seed) ? 1 : undefined;
  if (hasEarlyVillageLink(seed, bend)) return bend % 18 === 14 ? 1 : undefined;
  if (bend % 6 === 4) return 1;
  if (bend % 18 === 11) return 2;
}
function hasSameDirectionLink(seed: number, bend: number): boolean {
  // At higher pace share a side so the second winch is already in view.
  if (bend >= 50 && bend % 18 === 14 && hasEarlyVillageLink(seed, bend)) return true;
  if (bend === 14 && thirdStretchLinkStart(seed) === 14) return true;
  if (sameSideTripleLink(seed, bend)) return true;
  // A light second bend can set up a longer pull in the same direction.
  // Keep the firm switches for openings whose second bend already needs a long hold.
  if (bend === 2) return bendProfileForTurn(seed, 1).name === 'gentle';
  return bend % 18 === 4 && segmentRandom(seed ^ 0x86a71e, Math.floor(bend / 18))() < .4;
}
export const BEND_PROFILES = [
  { name: 'gentle', radius: [44, 56], sweep: [0.4, 0.62] },
  { name: 'sweeper', radius: [32, 40], sweep: [0.75, 1.1] },
  { name: 'sharp', radius: [20, 26], sweep: [1.05, 1.65] },
] as const;
const EARLY_LINK_PROFILES = [BEND_PROFILES[0], BEND_PROFILES[2], BEND_PROFILES[1]] as const;
/** Shuffled three-turn bags keep every part of a run varied, including its opening. */
export function bendProfileForTurn(seed: number, turn: number) {
  if (turn >= 12 && turn <= 14 && thirdStretchLinkStart(seed) === 14) return EARLY_LINK_PROFILES[turn - 12];
  if (turn >= 18 && turn <= 20 && returnFarmLinkStart(seed) === 20) return EARLY_LINK_PROFILES[turn - 18];
  if (turn % 18 >= 12 && turn % 18 <= 14 && hasEarlyVillageLink(seed, turn + 1)) return EARLY_LINK_PROFILES[turn % 3];
  const random = segmentRandom(seed ^ 0x51a6be, Math.floor(turn / BEND_PROFILES.length));
  const bag = [0, 1, 2];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  const stretch = Math.floor(turn / 6) % 3;
  const finalGroup = turn % 6 >= 3;
  // End the farmstead with a light setup, sweeper and launch into open country.
  if (stretch === 0 && finalGroup) return BEND_PROFILES[turn % 3];
  if (stretch === 1 && (finalGroup || (turn < 9 && firstTripleLinkStart(seed) === 7))) {
    // Keep all three bend profiles and use the broadest one for the final release.
    const light = bag.indexOf(0);
    [bag[light], bag[2]] = [bag[2], bag[light]];
  }
  // The third stretch pairs a sweeper with a short sharp bend.
  if (stretch === 2 && finalGroup) {
    const position = turn % 3;
    const profile = villageSharpFirst(seed, turn) ? 2 - position : (position + 1) % 3;
    return BEND_PROFILES[profile];
  }
  return BEND_PROFILES[bag[turn % bag.length]];
}
export function describeBend(segment: ArcSegment) {
  const profile = segment.profile ?? (segment.radius < 28 ? 'sharp' : segment.radius >= 44 ? 'gentle' : 'sweeper');
  return `${profile === 'sharp' ? 'SHARP' : profile === 'gentle' ? 'LIGHT' : 'SWEEPING'} ${segment.direction > 0 ? 'RIGHT' : 'LEFT'}`;
}
const samples = new WeakMap<TrackSegment, Vec2[]>();
function cachedSamples(segment: TrackSegment) {
  let points = samples.get(segment);
  if (!points) { points = sampleRoad(segment, 1); samples.set(segment, points); }
  return points;
}
export function expectedPaceAtS(distance: number) {
  return paceAtDistance(distance);
}
export function minimumApproachLength(distance: number, seconds = MIN_APPROACH_SECONDS) {
  return ARC_CONTROL_LEAD + expectedPaceAtS(distance + 100) * (1 + OVERDRIVE_SPEED_RATIO) * seconds;
}
export function minimumSwitchLength(distance: number) {
  // Keep even the short connectors clear of the adjacent offset road bands.
  return Math.max(ROAD_CLEARANCE + 1.2, expectedPaceAtS(distance + 100) * (1 + OVERDRIVE_SPEED_RATIO) * .49);
}

function endsVillage(bend: number) {
  return bend > 0 && bend % 18 === 0;
}

export function createStraight(start: Vec2, heading: number, length: number, id = 0, startS = 0): StraightSegment {
  return { id, startS, type: 'straight', start: { ...start }, startHeading: heading, length,
    end: { x: start.x + Math.cos(heading) * length, z: start.z + Math.sin(heading) * length }, endHeading: heading };
}
export function createArc(start: Vec2, heading: number, radius: number, sweepAngle: number,
  direction: 1 | -1, id = 1, startS = 32): ArcSegment {
  const center = { x: start.x - Math.sin(heading) * radius * direction,
    z: start.z + Math.cos(heading) * radius * direction };
  const endHeading = heading + sweepAngle * direction;
  return { id, startS, type: 'arc', start: { ...start }, startHeading: heading, center, radius, sweepAngle, direction,
    endHeading, end: { x: center.x + Math.sin(endHeading) * radius * direction,
      z: center.z - Math.cos(endHeading) * radius * direction } };
}
/** Conservative one-meter sample test; analytic distance avoids missing intersections between samples. */
export function overlapsExistingRoad(candidate: TrackSegment, existing: TrackSegment[]): boolean {
  const points = cachedSamples(candidate);
  const candidateMinX = Math.min(candidate.start.x, candidate.end.x) - ROAD_CLEARANCE - 1;
  return existing.slice(0, -1).some(segment => {
    // All generated headings point forward, so endpoint X bounds are exact.
    if (Math.max(segment.start.x, segment.end.x) < candidateMinX) return false;
    return points.some(point => distanceToSegment(point, segment) < ROAD_CLEARANCE + 0.5);
  });
}
export function generateNextSegment(existing: TrackSegment[], _distance = 0, seed = 1): TrackSegment {
  const previous = existing[existing.length - 1];
  if (!previous) throw new Error('Track requires an initial straight');
  const id = previous.id + 1;
  const startS = previous.startS + segmentLength(previous);
  const random = segmentRandom(seed, id);
  const bendCount = previous.bendCount ?? Math.floor((previous.id + 1) / 2);
  if (previous.type === 'arc') {
    const quickSwitch = switchStageAfter(seed, bendCount);
    if (quickSwitch) {
      const sameDirection = hasSameDirectionLink(seed, bendCount);
      // Leave room for the fast reversals into wide winches on a narrow screen.
      const reversalSpace = bendCount === 3 ? OPENING_REVERSAL_EXTRA : bendCount === 20 ? FARM_RETURN_REVERSAL_EXTRA
        : bendCount === 10 && hasLongMiddleTriple(seed) ? MEADOW_MIDDLE_APPROACH_EXTRA
        : bendCount === 32 ? VILLAGE_RETURN_REVERSAL_EXTRA : 0;
      // After a fast reversal, give the next station time to enter the frame
      // before the two same-side pulls that finish the sequence.
      const fastTripleReversal = quickSwitch === 1 && !sameDirection
        && switchStageAfter(seed, bendCount + 1) === 2 && hasSameDirectionLink(seed, bendCount + 1);
      const fastReversalSpace = fastTripleReversal ? clamp((expectedPaceAtS(startS) - 38) * 1.85, 0, 5.25) : 0;
      const length = minimumSwitchLength(startS) + random() + (sameDirection ? 1.65 : reversalSpace + fastReversalSpace);
      return { ...createStraight(previous.end, previous.endHeading, length, id, startS), bendCount, quickSwitch,
        ...(sameDirection ? { sameDirection: true } : {}) };
    }
    const recovery = bendCount % 6 === 0 ? 4 + random() * 5 : bendCount % 3 === 0 ? 3 + random() * 3 : 0;
    // The fourth catch is close enough that a missed launch has less time to drift across the road.
    const extra = bendCount === 3 ? random() * .75 : random() * 3 + recovery;
    const entry = existing[existing.length - 2];
    // A shorter coast after the tighter finale offsets the change in release
    // sensitivity. The required recovery time still fits before the next catch.
    const tripleExit = entry?.type === 'straight' && entry.quickSwitch === 2;
    const tightFinale = tripleExit && previous.radius >= TRIPLE_EXIT_RADIUS_LIMIT;
    const approachSeconds = bendCount % 6 === 0 ? 2 : tripleExit ? 1.4 : MIN_APPROACH_SECONDS;
    // Use the full approach allowance after a quick village swing. Skipping the
    // optional straight lets a slightly late release reach the next catch.
    const tightVillageExit = endsVillage(bendCount) && expectedPaceAtS(previous.startS) / previous.radius > VILLAGE_EXIT_TURN_RATE;
    const earlyVillageFinish = bendCount % 18 === 15 && hasEarlyVillageLink(seed, bendCount);
    const fastFinishAllowance = earlyVillageFinish ? clamp((expectedPaceAtS(startS) - 36) * 1.55, 0, 7) : 0;
    const extraApproach = tightVillageExit ? 0 : Math.max(0, extra - (tightFinale ? 8 : fastFinishAllowance));
    const length = minimumApproachLength(startS, approachSeconds) + extraApproach;
    const straight: StraightSegment = { ...createStraight(previous.end, previous.endHeading, length, id, startS), bendCount };
    if (bendCount % 6 === 0 && !(entry?.type === 'straight' && entry.quickSwitch === 2)) {
      const pace = bendCount > 18 ? expectedPaceAtS(previous.startS) : 0;
      const wideLine = clamp((pace - 26) / 7, 0, 1);
      const tighterTurn = bendCount >= LATE_GOLD_START_BEND;
      // The last village bend is broad at high pace. A slightly later catch
      // lines up the stripe earlier in the release window after a wide arrival.
      const goldCatchBase = endsVillage(bendCount) ? tighterTurn ? 5 : 4 : GOLD_LINE_CATCH_DISTANCE;
      // Separate the stripe from a centre release. On tighter late bends,
      // placing it farther along the coast gives the wider heading room to pay.
      straight.goldLine = bendCount === FIRST_GOLD.bend ? {
        distance: FIRST_GOLD.distance,
        lateral: -previous.direction * FIRST_GOLD.lateral,
        halfWidth: FIRST_GOLD.halfWidth,
        catchDistance: FIRST_GOLD.catchDistance,
      } : {
        distance: clamp(length * .2, 11, 15) + (tighterTurn ? 10 * wideLine : 0),
        lateral: -previous.direction * (GOLD_LINE_LATERAL + (tighterTurn ? .06 : .16) * wideLine + LATE_GOLD_EXTRA_WIDTH / 2),
        halfWidth: GOLD_LINE_HALF_WIDTH + LATE_GOLD_EXTRA_WIDTH / 2,
        catchDistance: goldCatchBase + 1.7 * clamp((pace - 25) / 9, 0, 1)
          + (tighterTurn ? 1.45 : 2.2) * wideLine,
      };
    }
    return straight;
  }
  const villagePosition = bendCount % 18;
  const earlyVillage = hasEarlyVillageLink(seed, bendCount);
  const sharpFirst = earlyVillage || villageSharpFirst(seed, bendCount);
  const longSweeper = villagePosition === (earlyVillage ? 14 : sharpFirst ? 16 : 15);
  const shortTurn = villagePosition === (earlyVillage ? 13 : sharpFirst ? 15 : 16);
  const earlyVillageTurn = earlyVillage && (shortTurn || longSweeper);
  const openingReversal = (bendCount === 3 || bendCount === 4) && switchStageAfter(seed, 3);
  const profile = openingReversal ? BEND_PROFILES[bendCount === 3 ? 1 : 0] : bendProfileForTurn(seed, bendCount);
  const shortFarmPull = bendCount === 19 && returnFarmLinkStart(seed) === 20;
  const longFarmPull = bendCount === 20 && previous.quickSwitch === 1;
  // On the early return to Mill Farm, follow a quick pull with a longer swing
  // in the opposite direction. The Gold Line still runs out of the final bend.
  const [minSweep, maxSweep] = shortFarmPull ? [.69, .81] : longFarmPull ? [1.13, 1.26]
    : longSweeper ? [VILLAGE_LONG_MIN_SWEEP, 1.38] : shortTurn ? [.83, 1.01] : profile.sweep;
  let desiredSweep = minSweep + random() * (maxSweep - minSweep);
  const earlyLink = bendCount >= 12 && bendCount <= 14 && thirdStretchLinkStart(seed) === 14;
  if (earlyLink && bendCount === 13) desiredSweep = clamp(desiredSweep, .68, .82);
  let direction: 1 | -1 = random() < 0.5 ? -1 : 1;
  const farmstead = Math.floor(bendCount / 6) % 3 === 0;
  const priorArc = existing[existing.length - 2];
  if (farmstead && (bendCount % 6 === 1 || bendCount % 6 === 3) && priorArc?.type === 'arc') direction = priorArc.direction;
  if (previous.quickSwitch && priorArc?.type === 'arc') direction = previous.sameDirection ? priorArc.direction : priorArc.direction === 1 ? -1 : 1;
  // On the early-link layout, keep the later counterturn even with a longer connector.
  if (bendCount === 16 && thirdStretchLinkStart(seed) === 14 && priorArc?.type === 'arc') direction = priorArc.direction === 1 ? -1 : 1;
  if (farmstead && bendCount % 6 === 5 && priorArc?.type === 'arc') direction = priorArc.direction === 1 ? -1 : 1;
  if (!previous.quickSwitch && (longSweeper || Math.abs(previous.endHeading + desiredSweep * direction) > MAX_TRACK_HEADING)) {
    direction = previous.endHeading >= 0 ? -1 : 1;
  }
  const setsUpEarlyLink = earlyLink && bendCount === 12;
  const villageSharedSide = bendCount >= 48 && villagePosition === 12 && hasSameDirectionLink(seed, bendCount + 2);
  const setupHeading = villageSharedSide ? .94 : SAME_SIDE_SETUP_HEADING;
  if ((setsUpEarlyLink || villageSharedSide || sameSideTripleLink(seed, bendCount + 2)) &&
      Math.abs(previous.endHeading + desiredSweep * direction) < setupHeading) {
    // The setup heads out from the course axis so both same-side pulls have room to charge.
    const heading = Math.abs(previous.endHeading);
    const outward = previous.endHeading >= 0 ? 1 : -1;
    // When the road already points outward, swing across the axis. Continuing
    // outward here could run out of sweep and leave two nonadjacent roads touching.
    if (MAX_TRACK_HEADING - heading < .6) {
      direction = outward === 1 ? -1 : 1;
      desiredSweep = Math.max(desiredSweep, setupHeading + heading);
    } else {
      direction = outward;
      desiredSweep = Math.max(desiredSweep, setupHeading - heading);
    }
  }
  const followingSwitch = switchStageAfter(seed, bendCount + 1);
  const followingSameSide = followingSwitch !== undefined && hasSameDirectionLink(seed, bendCount + 1);
  if (followingSameSide) {
    // Point in towards the course axis and reserve enough sweep for the second catch.
    direction = previous.endHeading >= 0 ? -1 : 1;
    const secondSweep = earlyVillageTurn ? .88 : followingSwitch === 2 ? SWITCH_RETURN_SWEEP : SAME_SIDE_SECOND_SWEEP;
    desiredSweep = Math.min(desiredSweep, MAX_TRACK_HEADING - previous.endHeading * direction - secondSweep);
  } else if (followingSwitch) {
    // Each link must leave room for a distinct turn in the opposite direction.
    const returnSweep = shortFarmPull ? 1.16 : shortTurn && sharpFirst ? VILLAGE_LONG_MIN_SWEEP : SWITCH_RETURN_SWEEP;
    desiredSweep = Math.max(desiredSweep, returnSweep - MAX_TRACK_HEADING - previous.endHeading * direction);
  }
  // The third catch follows two short reactions. Give the final release a wider timing window.
  const tripleFinish = previous.quickSwitch === 2;
  if (tripleFinish) desiredSweep = clamp(desiredSweep, SWITCH_RETURN_SWEEP, .9);
  const longMiddle = bendCount === 10 && hasLongMiddleTriple(seed);
  const shortFinish = bendCount === 11 && hasLongMiddleTriple(seed);
  // Move a little sweep into the longer middle pull and keep the pair's exit heading.
  const sweepShift = longMiddle ? MEADOW_TRIPLE_SWEEP_SHIFT : shortFinish ? -MEADOW_TRIPLE_SWEEP_SHIFT : 0;
  const sweep = Math.min(desiredSweep + sweepShift, MAX_TRACK_HEADING - previous.endHeading * direction);
  const [profileMinRadius, maxRadius] = shortFarmPull ? [28.5, 30.5] : shortTurn ? [25.7, 27.4] : profile.radius;
  // Give a slightly late release on the third bend room to reach the next pull.
  const minRadius = bendCount === 2 && profile.name === 'sharp' ? OPENING_SHARP_MIN_RADIUS : profileMinRadius;
  const finishRadius = shortFinish ? 71 : bendCount === 8 ? 69 : 75;
  const radiusRoll = random();
  const baseRadius = tripleFinish ? finishRadius + radiusRoll * 6
    : longMiddle ? 42 + radiusRoll * 4 : minRadius + radiusRoll * (maxRadius - minRadius);
  // At high pace, a few ticks under a tight cable change the arrival line by
  // metres. Give the three-catch sequence room using the same pace forecast as
  // approach spacing. The final sweep already has a wide radius.
  const tripleLead = followingSwitch === 2 || (followingSwitch === 1 && switchStageAfter(seed, bendCount + 2) === 2);
  const paceRatio = tripleLead || tripleFinish ? expectedPaceAtS(startS) / SLING_REFERENCE_SPEED : 1;
  const sameSideFinish = tripleFinish && previous.sameDirection;
  const finishScale = sameSideFinish ? SAME_SIDE_FINISH_RADIUS_SCALE : TRIPLE_EXIT_MAX_RADIUS_SCALE;
  const finishLimit = sameSideFinish ? SAME_SIDE_FINISH_RADIUS_LIMIT : TRIPLE_EXIT_RADIUS_LIMIT;
  const linkScale = tripleLead && paceRatio >= 1.14 ? LATE_LINK_MAX_RADIUS_SCALE : FAST_LINK_MAX_RADIUS_SCALE;
  const pacedRadius = baseRadius * (tripleFinish ? clamp(paceRatio ** 3, 1, finishScale) : clamp(paceRatio ** 4, 1, linkScale));
  // The pull before a reversal needs room to set up the opposite winch.
  // A faster village pair still has a quick first swing and a longer second
  // one. Open the arcs so each extra tick changes the release angle less.
  const villageScale = earlyVillageTurn ? clamp(1 + (expectedPaceAtS(startS) - FAST_VILLAGE_LINK_PACE) *
    (shortTurn ? .115 : .085), 1, shortTurn ? 1.67 : 1.70) : 1;
  const villageMinimum = earlyVillageTurn && shortTurn && followingSameSide ? 42 : 0;
  const radius = earlyVillageTurn ? Math.max(villageMinimum, pacedRadius * villageScale) : tripleFinish ? Math.min(finishLimit, pacedRadius)
    : followingSwitch === 2 && previous.sameDirection ? Math.max(22, pacedRadius) : pacedRadius;

  // At high pace, widen solo bends to slow the change of exit angle per tick.
  // Use less sweep to keep the pull brief and limit changes to the downstream pace forecast.
  const ordinary = !previous.quickSwitch && !followingSwitch && (bendCount + 1) % 6 !== 0;
  const ramp = FAST_SOLO_RADIUS_RAMP;
  const targetMean = ordinary ? Math.min(ramp.maxMean,
    ramp.startMean + (expectedPaceAtS(startS) - ramp.startSpeed) * ramp.metresPerSpeed) : 0;
  const ordinaryRadius = Math.max(radius, radius + targetMean - (minRadius + maxRadius) / 2);
  const ordinarySweep = ordinaryRadius > radius
    ? Math.min(sweep, Math.max(profile.name === 'sharp' ? .57 : 0, radius * sweep * 1.12 / ordinaryRadius)) : sweep;

  const fastGold = bendCount >= 23 && (bendCount + 1) % 6 === 0 && !tripleFinish;
  const goldPace = fastGold ? expectedPaceAtS(startS) : 0;
  // A broader last village bend gives the Gold cue more time at high pace.
  const goldLimit = bendCount + 1 >= LATE_GOLD_START_BEND && !endsVillage(bendCount + 1)
    ? LATE_GOLD_MAX_RADIUS : FAST_GOLD_MAX_RADIUS;
  const goldRadius = goldPace > 23.5 ? Math.min(goldLimit, 24 + (goldPace - 23.5) ** 2 * 1.5) : 0;
  const firstGold = bendCount + 1 === FIRST_GOLD.bend;
  // A broader pull gives the wide Gold Line time to line up. Cap its planned
  // length so the change doesn't stretch a quick release into a long hold.
  const plannedRadius = Math.max(ordinaryRadius, firstGold ? FIRST_GOLD.radius : goldRadius);
  // Let the same landmark end with a short, medium or long pull on fresh roads.
  // The physical sweep sets the timing and the existing Gold crossing still verifies it.
  const pullSeconds = firstGold
    ? FIRST_GOLD.pullSeconds[Math.floor(segmentRandom(seed ^ 0xc52e32, FIRST_GOLD.bend)() * FIRST_GOLD.pullSeconds.length)]
    : FAST_GOLD_PULL_SECONDS;
  const maxArcLength = (firstGold ? expectedPaceAtS(startS) : goldPace) * pullSeconds;
  const villageSweep = villageScale > 1 ? Math.min(ordinarySweep,
    Math.max(shortTurn ? .67 : 1.02, ordinarySweep / villageScale)) : ordinarySweep;
  const plannedSweep = plannedRadius > ordinaryRadius ? Math.min(sweep, maxArcLength / plannedRadius) : villageSweep;
  const reversalEntry = previous.quickSwitch && !previous.sameDirection;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = createArc(previous.end, previous.endHeading, plannedRadius + attempt, plannedSweep, direction, id, startS);
    if (!overlapsExistingRoad(candidate, existing)) return { ...candidate, bendCount: bendCount + 1, profile: profile.name,
      ...(reversalEntry ? { reversalEntry: true } : {}) };
  }
  // Forward-only geometry and full approach lengths make this rare. Extend safely;
  // never replace visible segments, shorten approaches, or recurse without a bound.
  return { ...createStraight(previous.end, previous.endHeading, minimumApproachLength(startS) + 16, id, startS), bendCount };
}
export function extendTrack(existing: TrackSegment[], count: number, distance = 0, seed = 1): TrackSegment[] {
  const result = [...existing];
  for (let i = 0; i < count; i++) result.push(generateNextSegment(result, distance, seed));
  return result;
}
export function generateInitialTrack(seed = 1): TrackSegment[] {
  return extendTrack([createStraight({ x: 0, z: 0 }, 0, 22)], SEGMENT_BUFFER_AHEAD - 1, 0, seed);
}
