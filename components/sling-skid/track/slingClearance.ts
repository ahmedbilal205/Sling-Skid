import type { ArcSegment, Vec2 } from '../store/types';
import { clamp, normalizeAngle } from './roadMath';

/** Distance to the conservative cable fan from the arc centre.
 * This contains the inset winch and covers the attach/regrab zones for scenery clearance. */
export function distanceToSlingSweep(point: Vec2, arc: ArcSegment) {
  const dx = point.x - arc.center.x, dz = point.z - arc.center.z;
  const radius = Math.hypot(dx, dz);
  const start = Math.atan2(arc.start.z - arc.center.z, arc.start.x - arc.center.x);
  const approach = 6 / arc.radius, exit = 10 / arc.radius;
  const progress = normalizeAngle(Math.atan2(dz, dx) - start) * arc.direction;
  if (progress >= -approach && progress <= arc.sweepAngle + exit) return Math.max(0, radius - arc.radius);
  let distance = radius;
  for (const boundary of [-approach, arc.sweepAngle + exit]) {
    const angle = start + boundary * arc.direction, x = Math.cos(angle), z = Math.sin(angle);
    const along = clamp(dx * x + dz * z, 0, arc.radius);
    distance = Math.min(distance, Math.hypot(dx - x * along, dz - z * along));
  }
  return distance;
}
