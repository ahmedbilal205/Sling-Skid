import type { GameRuntimeState } from '../store/types';
import { OVERDRIVE_SPEED_RATIO } from '../store/constants';
import type { RoadsideItem } from './roadsidePlacement';
import { aimsAtGoldLine } from './exitLine';
import { clamp } from './roadMath';

/** A presentation-only wake measured in the prop's road-aligned coordinates. */
export function roadsideWake(item: RoadsideItem, state: GameRuntimeState): number {
  if (state.phase !== 'playing' || state.settings.reducedMotion) return 0;
  const x = state.carX - item.x, z = state.carZ - item.z;
  const dx = Math.cos(item.angle), dz = Math.sin(item.angle);
  const along = x * dx + z * dz, across = Math.abs(z * dx - x * dz);
  if (item.kind === 'bird') {
    const road = state.segments[state.currentSegmentIndex];
    if (road?.id !== item.segment || along > 2 || across > 10.5) return 0;
    if (item.perch?.trigger === 'tripleLink') {
      if (along < -27 || !state.lastTurn?.tripleLink || !state.overdriveActive) return 0;
      return clamp((state.speed / state.paceSpeed - 1) / OVERDRIVE_SPEED_RATIO, 0, 1);
    }
    if (item.perch?.trigger === 'comeback') {
      const turn = state.lastTurn;
      if (!turn?.comebackOverdrive || turn.turnId + 1 !== road.id || !state.overdriveActive || along < -24) return 0;
      return clamp((state.speed / state.paceSpeed - 1) / OVERDRIVE_SPEED_RATIO, 0, 1);
    }
    if (item.perch?.trigger === 'goldLine') {
      if (state.lastGoldLineId === item.segment) return state.goldKickRemaining > 0 && along >= -27 ? 1 : 0;
      // Give the marked crossing its own takeoff. A comeback on the centre
      // line can start a separate climb as the car approaches the fence.
      const turn = state.lastTurn;
      if (!turn?.comebackOverdrive || turn.goldAttempt || !state.overdriveActive || along < -22 ||
          road.type !== 'straight' || !road.goldLine || aimsAtGoldLine(state, road)) return 0;
      return clamp((state.speed / state.paceSpeed - 1) / OVERDRIVE_SPEED_RATIO, 0, 1);
    }
    if (along < -24 || state.speed < 20.5) return 0;
    return clamp((state.speed - 18) / 9, .28, 1);
  }
  if (item.kind === 'sheep') {
    if (state.segments[state.currentSegmentIndex]?.id !== item.segment || along < -23 || along > 2 ||
        across > 16 || state.burstRemaining <= 0 || state.speed < state.paceSpeed * 1.12) return 0;
    return clamp((state.speed / state.paceSpeed - 1) / OVERDRIVE_SPEED_RATIO, .4, 1);
  }
  if (along < -.5 || along > 4 || across > 11) return 0;
  return clamp((state.speed - 12) / 15, 0, 1) * clamp((12 - across) / 7, 0, 1);
}

export type BirdPose = { forward: number; outward: number; height: number; yaw: number; pitch: number; flap: number };

/** Each bird pushes off at a different instant and stays on its side of the road. */
export function birdPose(age: number, power: number, index: number, pose: BirdPose, perch?: RoadsideItem['perch'], comeback = false): boolean {
  const t = age - index * .09;
  const lateComeback = perch?.trigger === 'comeback';
  const climbing = comeback || lateComeback;
  const gold = perch?.trigger === 'goldLine' && !climbing;
  if (t >= (gold ? 2.45 : climbing ? 2.1 : 1.65)) return false;
  const perchHeight = perch?.height ?? 1.18;
  pose.forward = (1 - index) * 1.12;
  pose.outward = 0;
  pose.height = perchHeight;
  pose.yaw = (index - 1) * .35;
  pose.pitch = 0;
  pose.flap = 0;
  if (t >= 0) {
    pose.forward += t * (8.5 + power * 4.5 + index * .22);
    pose.outward = t * (.6 + index * .25) + t * t * .5;
    pose.height += .74 * (1 - Math.exp(-9 * t)) + t * (1.15 + index * .29);
    pose.yaw = .20 + index * .065;
    if (perch?.trigger === 'tripleLink') {
      // Bank toward the verge as the car approaches, then peel back over the field.
      pose.outward = -2 * (1 - Math.exp(-3 * t)) * (1 - Math.max(0, t - .85));
      pose.yaw = -.27 * Math.exp(-t * 2) + .24 * Math.max(0, t - .75);
    }
    pose.pitch = .24 * Math.exp(-3.2 * t);
    if (gold) {
      // Follow the lane for half a second, then peel away over the field.
      const bank = Math.max(0, t - .54);
      pose.forward += t * (2.3 + index * .36);
      pose.outward = t * .50 + bank * bank * 5.6;
      pose.height = perchHeight + .53 * (1 - Math.exp(-11 * t)) + t * .68 + bank * bank * 1.8;
      pose.yaw = .075 + Math.min(.98, bank * 1.12);
      pose.pitch += Math.min(.26, bank * .38);
    }
    if (climbing) {
      // Follow the verge briefly on a later comeback before peeling away.
      const bank = Math.max(0, t - (lateComeback ? .60 : .23));
      pose.forward += t * ((lateComeback ? 7.3 : 3.8) + index * .25);
      pose.outward = (lateComeback ? -1.72 * (1 - Math.exp(-5 * t)) : t * (.9 + index * .16)) + bank * bank * 5;
      pose.height = perchHeight + .65 * (1 - Math.exp(-9 * t)) + t * (2.1 + index * .2);
      pose.yaw = lateComeback ? -.16 * Math.exp(-3 * t) + Math.min(.95, bank * 1.35)
        : .16 + Math.min(1.08, bank * 1.3);
      pose.pitch += .22 * (1 - Math.exp(-7 * t)) * Math.exp(-t * 1.4);
    }
    pose.flap = Math.cos(t * (38 + index * 2)) * (.79 - .18 * t);
  }
  return true;
}

/** Neck hinge rises, follows the pass briefly, then returns to grazing. */
export function sheepHeadPitch(age: number, power: number, index: number) {
  const t = Math.max(0, age - index * .14);
  const settle = clamp((t - .85) / .75, 0, 1);
  const raised = (1 - Math.exp(-10 * t)) * (1 - settle * settle * (3 - 2 * settle));
  return -1.12 + raised * (1.02 + .2 * power);
}
