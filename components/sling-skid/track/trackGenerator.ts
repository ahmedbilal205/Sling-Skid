import type { ArcSegment, StraightSegment, TrackSegment, Vec2 } from '../store/types';
import { ARC_CONTROL_LEAD, BURST_SPEED_RATIO, MIN_APPROACH_SECONDS,
  ROAD_WIDTH, SEGMENT_BUFFER_AHEAD } from '../store/constants';
import { paceAtDistance } from '../store/speedProgression';
import { segmentRandom } from '../store/random';
import { distanceToSegment, sampleRoad, segmentLength } from './roadMath';
export { isOnRoad } from './roadMath';

export const ROAD_CLEARANCE = ROAD_WIDTH + 2.8 + 0.5;
export const MAX_TRACK_HEADING = 1.1;
const MAX_ATTEMPTS = 8;
export const BEND_PROFILES = [
  { name: 'gentle', radius: [44, 56], sweep: [0.4, 0.62] },
  { name: 'sweeper', radius: [32, 40], sweep: [0.75, 1.1] },
  { name: 'sharp', radius: [20, 26], sweep: [1.05, 1.65] },
] as const;
/** Shuffled three-turn bags keep every part of a run varied, including its opening. */
export function bendProfileForTurn(seed: number, turn: number) {
  const random = segmentRandom(seed ^ 0x51a6be, Math.floor(turn / BEND_PROFILES.length));
  const bag = [0, 1, 2];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return BEND_PROFILES[bag[turn % bag.length]];
}
export function describeBend(segment: ArcSegment) {
  return `${segment.radius < 28 ? 'SHARP' : segment.radius >= 44 ? 'LIGHT' : 'SWEEPING'} ${segment.direction > 0 ? 'RIGHT' : 'LEFT'}`;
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
  return ARC_CONTROL_LEAD + expectedPaceAtS(distance + 100) * (1 + BURST_SPEED_RATIO) * seconds;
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
    const recovery = previous.radius < 28 ? 4 + random() * 8 : random() < 0.25 ? 8 : 0;
    const length = minimumApproachLength(startS, bendCount % 6 === 0 ? 2 : MIN_APPROACH_SECONDS) + random() * 5 + recovery;
    return { ...createStraight(previous.end, previous.endHeading, length, id, startS), bendCount };
  }
  const profile = bendProfileForTurn(seed, bendCount);
  const desiredSweep = profile.sweep[0] + random() * (profile.sweep[1] - profile.sweep[0]);
  let direction: 1 | -1 = random() < 0.5 ? -1 : 1;
  if (Math.abs(previous.endHeading + desiredSweep * direction) > MAX_TRACK_HEADING) {
    direction = previous.endHeading >= 0 ? -1 : 1;
  }
  const sweep = Math.min(desiredSweep, MAX_TRACK_HEADING - previous.endHeading * direction);
  const radius = profile.radius[0] + random() * (profile.radius[1] - profile.radius[0]);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = createArc(previous.end, previous.endHeading, radius + attempt, sweep, direction, id, startS);
    if (!overlapsExistingRoad(candidate, existing)) return { ...candidate, bendCount: bendCount + 1 };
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
  return extendTrack([createStraight({ x: 0, z: 0 }, 0, 28)], SEGMENT_BUFFER_AHEAD - 1, 0, seed);
}
