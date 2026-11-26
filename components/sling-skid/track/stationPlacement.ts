import type { ArcSegment, Vec2 } from '../store/types';

const positions = new WeakMap<ArcSegment, Readonly<Vec2>>();

/** Place the visible winch inside the bend, within sight from the preceding road. */
export function stationPosition(arc: ArcSegment): Readonly<Vec2> {
  const cached = positions.get(arc);
  if (cached) return cached;

  const wideInset = Math.max(0, (arc.radius - 21) * .98 + Math.max(0, arc.radius - 54) * .1);
  const reversalSetback = 9 + Math.max(0, arc.radius - 44) * .32;
  const inset = arc.reversalEntry ? Math.max(wideInset, arc.radius - reversalSetback) : wideInset;
  if (inset === 0) return arc.center;

  // Bring reversal winches toward the approach. Leave longer swings more room at the exit.
  const bendFraction = arc.reversalEntry
    ? Math.min(.88, .55 + Math.max(0, arc.sweepAngle - .72) * .62 + Math.max(0, arc.radius - 46) * .007)
    : .81 + Math.min(.1, Math.max(0, arc.radius - 44) * .004);
  const stationHeading = arc.startHeading + arc.direction * arc.sweepAngle * bendFraction;
  const position = {
    x: arc.center.x + Math.sin(stationHeading) * arc.direction * inset,
    z: arc.center.z - Math.cos(stationHeading) * arc.direction * inset,
  };
  positions.set(arc, position);
  return position;
}
