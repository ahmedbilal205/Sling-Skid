import type { CarPose, GameRuntimeState, TrackSegment, Vec2 } from '../store/types';
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const normalizeAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const segmentLength = (s: TrackSegment) => s.type === 'straight' ? s.length : s.radius * s.sweepAngle;

export function currentAnchor(state: GameRuntimeState, previewConnector = false) {
  const next = state.segments[state.nextArcIndex];
  const upcoming = next?.type === 'arc' && next.id > state.lastScoredTurnId ? next : undefined;
  const road = state.segments[state.currentSegmentIndex];
  // On a short connector a released turn can still be pending its score.
  // The next winch is already the one the player can catch.
  if (previewConnector && upcoming && !state.swing.engaged && road?.type === 'straight' && road.quickSwitch) return upcoming;
  const held = state.segments[state.swing.engaged ? state.swing.anchorIndex : state.activeArcIndex];
  if (held?.type === 'arc' && held.id > state.lastScoredTurnId) return held;
  return upcoming;
}

/** An accepted hold can wait for its first simulation step under load. */
export function queuedAnchor(state: GameRuntimeState) {
  if (state.phase !== 'playing' || !state.inputHeld || state.swing.engaged) return undefined;
  const next = state.segments[state.nextArcIndex];
  return next?.type === 'arc' && next.id > state.lastScoredTurnId ? next : undefined;
}

export function segmentPose(segment: TrackSegment, distance: number): CarPose {
  const s = clamp(distance, 0, segmentLength(segment));
  if (segment.type === 'straight') return {
    x: segment.start.x + Math.cos(segment.startHeading) * s,
    z: segment.start.z + Math.sin(segment.startHeading) * s,
    heading: segment.startHeading,
  };
  const heading = segment.startHeading + s / segment.radius * segment.direction;
  return {
    x: segment.center.x + Math.sin(heading) * segment.radius * segment.direction,
    z: segment.center.z - Math.cos(heading) * segment.radius * segment.direction,
    heading,
  };
}
export function sampleRoad(segment: TrackSegment, step = 2): CarPose[] {
  const length = segmentLength(segment);
  const count = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: count + 1 }, (_, i) => segmentPose(segment, length * i / count));
}
/** Observe road progress from world position; never use this to move the car. */
export function projectRoadDistance(point: Vec2, segment: TrackSegment): number {
  if (segment.type === 'straight') return clamp((point.x - segment.start.x) * Math.cos(segment.startHeading)
    + (point.z - segment.start.z) * Math.sin(segment.startHeading), 0, segment.length);
  const startAngle = Math.atan2(segment.start.z - segment.center.z, segment.start.x - segment.center.x);
  const angle = Math.atan2(point.z - segment.center.z, point.x - segment.center.x);
  return clamp(normalizeAngle(angle - startAngle) * segment.direction, 0, segment.sweepAngle) * segment.radius;
}
export function distanceToSegment(point: Vec2, segment: TrackSegment): number {
  if (segment.type === 'straight') {
    const dx = point.x - segment.start.x;
    const dz = point.z - segment.start.z;
    const along = clamp(dx * Math.cos(segment.startHeading) + dz * Math.sin(segment.startHeading), 0, segment.length);
    return Math.hypot(point.x - segment.start.x - Math.cos(segment.startHeading) * along,
      point.z - segment.start.z - Math.sin(segment.startHeading) * along);
  }
  const startAngle = Math.atan2(segment.start.z - segment.center.z, segment.start.x - segment.center.x);
  const angle = Math.atan2(point.z - segment.center.z, point.x - segment.center.x);
  const progress = normalizeAngle(angle - startAngle) * segment.direction;
  if (progress >= 0 && progress <= segment.sweepAngle) {
    return Math.abs(Math.hypot(point.x - segment.center.x, point.z - segment.center.z) - segment.radius);
  }
  return Math.min(Math.hypot(point.x - segment.start.x, point.z - segment.start.z),
    Math.hypot(point.x - segment.end.x, point.z - segment.end.z));
}
export function isOnRoad(point: Vec2, segments: TrackSegment[], index: number, halfWidth: number): boolean {
  return roadClearance(point, segments, index, halfWidth) >= -1e-6;
}
/** Clearance within the same union of neighboring road bands used for wheel collisions. */
export function roadClearance(point: Vec2, segments: TrackSegment[], index: number, halfWidth: number): number {
  let clearance = -Infinity;
  for (let i = Math.max(0, index - 1); i <= Math.min(segments.length - 1, index + 1); i++) {
    clearance = Math.max(clearance, halfWidth - distanceToSegment(point, segments[i]));
  }
  return clearance;
}
