import type { CarPose, TrackSegment, Vec2 } from '../store/types';
import { ROAD_HALF_WIDTH, WHEEL_HALF_BASE, WHEEL_HALF_TRACK } from '../store/constants';
import { distanceToSegment, roadClearance } from './roadMath';

export const WHEELS = [
  { name: 'front left', fore: WHEEL_HALF_BASE, side: -WHEEL_HALF_TRACK },
  { name: 'front right', fore: WHEEL_HALF_BASE, side: WHEEL_HALF_TRACK },
  { name: 'rear left', fore: -WHEEL_HALF_BASE, side: -WHEEL_HALF_TRACK },
  { name: 'rear right', fore: -WHEEL_HALF_BASE, side: WHEEL_HALF_TRACK },
] as const;
export function wheelPoint(x: number, z: number, cos: number, sin: number, wheel: typeof WHEELS[number]) {
  return { x:x + cos*wheel.fore - sin*wheel.side, z:z + sin*wheel.fore + cos*wheel.side };
}
export function wheelClearances(x: number,z: number,heading: number,road: TrackSegment[],index: number, out: number[]) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  let nearest = Infinity;
  for (let i = 0; i < WHEELS.length; i++) {
    out[i] = roadClearance(wheelPoint(x,z,cos,sin,WHEELS[i]),road,index,ROAD_HALF_WIDTH);
    nearest = Math.min(nearest,out[i]);
  }
  return nearest;
}

/** The part of the collision union that owns the wheel's crossing point. */
export function roadAtWheelContact(point: Vec2, road: TrackSegment[], index: number) {
  let closest = road[index], distance = distanceToSegment(point, closest);
  for (let i = Math.max(0, index - 1); i <= Math.min(road.length - 1, index + 1); i++) {
    if (i === index) continue;
    const candidate = distanceToSegment(point, road[i]);
    if (candidate < distance) { closest = road[i]; distance = candidate; }
  }
  return closest;
}

export function crossingWheel(before: CarPose, after: CarPose, road: TrackSegment[], index: number, clearance: number[]) {
  let first = Infinity, selected = WHEELS[0] as typeof WHEELS[number];
  for (let i = 0; i < WHEELS.length; i++) {
    if (clearance[i] >= -1e-6) continue;
    const point = wheelPoint(before.x,before.z,Math.cos(before.heading),Math.sin(before.heading),WHEELS[i]);
    const previous = Math.max(0, roadClearance(point,road,index,ROAD_HALF_WIDTH));
    const fraction = previous / (previous-clearance[i]);
    if (fraction < first) { first = fraction; selected = WHEELS[i]; }
  }
  const a = wheelPoint(before.x,before.z,Math.cos(before.heading),Math.sin(before.heading),selected);
  const b = wheelPoint(after.x,after.z,Math.cos(after.heading),Math.sin(after.heading),selected);
  return { wheel:selected, point:{x:a.x+(b.x-a.x)*first,z:a.z+(b.z-a.z)*first} };
}
