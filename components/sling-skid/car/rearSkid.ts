import { WHEEL_HALF_TRACK } from '../store/constants';
import type { CarPose } from '../store/types';
import { clamp } from '../track/roadMath';
import { wheelPoint, WHEELS } from '../track/wheelContacts';

export const REAR_WHEELS = [WHEELS[2], WHEELS[3]] as const;

export interface RearSkid {
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
}

export function writeRearSkid(
  mark: RearSkid, from: CarPose, to: CarPose, wheel: typeof REAR_WHEELS[number], turnRate: number, speed: number,
) {
  const a = wheelPoint(from.x, from.z, Math.cos(from.heading), Math.sin(from.heading), wheel);
  const b = wheelPoint(to.x, to.z, Math.cos(to.heading), Math.sin(to.heading), wheel);
  const load = clamp(turnRate * speed / 32, -.8, .8);
  mark.x = (a.x + b.x) / 2;
  mark.z = (a.z + b.z) / 2;
  mark.angle = Math.atan2(b.z - a.z, b.x - a.x);
  mark.length = Math.hypot(b.x - a.x, b.z - a.z) + .045;
  mark.width = .16 - (wheel.side / WHEEL_HALF_TRACK) * load * .07;
}
