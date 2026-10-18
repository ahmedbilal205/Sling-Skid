import { INITIAL_SPEED, PACE_MILESTONES, PACE_TAIL_ACCELERATION, PACE_TAIL_DECAY_SECONDS } from './constants';

/** Active simulation time only; pauses, score and temporary bursts never change pace. */
export function paceAtTime(seconds: number): number {
  const time = Math.max(0, seconds);
  for (let i = 1; i < PACE_MILESTONES.length; i++) {
    const from = PACE_MILESTONES[i - 1], to = PACE_MILESTONES[i];
    if (time <= to.seconds) {
      return from.speed + (to.speed - from.speed) * (time - from.seconds) / (to.seconds - from.seconds);
    }
  }
  const last = PACE_MILESTONES[PACE_MILESTONES.length - 1];
  return last.speed + PACE_TAIL_ACCELERATION * PACE_TAIL_DECAY_SECONDS
    * Math.log1p((time - last.seconds) / PACE_TAIL_DECAY_SECONDS);
}

/** Integral of the pace curve, excluding bursts, for deterministic road planning. */
export function paceDistanceAtTime(seconds: number): number {
  const time = Math.max(0, seconds);
  let distance = 0;
  for (let i = 1; i < PACE_MILESTONES.length; i++) {
    const from = PACE_MILESTONES[i - 1], to = PACE_MILESTONES[i];
    const duration = Math.min(time, to.seconds) - from.seconds;
    const acceleration = (to.speed - from.speed) / (to.seconds - from.seconds);
    distance += from.speed * duration + acceleration * duration ** 2 / 2;
    if (time <= to.seconds) return distance;
  }
  const last = PACE_MILESTONES[PACE_MILESTONES.length - 1];
  const duration = time - last.seconds, decay = PACE_TAIL_DECAY_SECONDS;
  return distance + last.speed * duration + PACE_TAIL_ACCELERATION * decay
    * ((duration + decay) * Math.log1p(duration / decay) - duration);
}

/** Invert the same curve instead of assuming constant acceleration or a speed cap. */
export function paceAtDistance(distance: number): number {
  const target = Math.max(0, distance);
  let low = 0, high = target / INITIAL_SPEED;
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    if (paceDistanceAtTime(middle) < target) low = middle;
    else high = middle;
  }
  return paceAtTime((low + high) / 2);
}
