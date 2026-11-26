import type { BendRecord } from '../profile/ProgressService';
import { RELEASE_WINDOW_TAIL } from '../store/constants';
import type { GameRuntimeState } from '../store/types';
import { segmentLength } from './roadMath';

const AWARD_SECONDS = .85;

export function bendRecordLine(state: GameRuntimeState, previousBends: number, record: BendRecord | null) {
  if (state.phase !== 'playing' || state.mode !== 'endless' || previousBends < 1) return null;
  const earned = record?.runId === state.runId ? record : null;
  const age = earned ? state.elapsed - earned.time : 0;
  if (age >= AWARD_SECONDS || (!earned && state.turnsCompleted > previousBends)) return null;

  const bend = state.segments.find(part => part.type === 'arc' &&
    (earned ? part.id === earned.turnId : part.bendCount === previousBends + 1));
  if (!bend) return null;
  const distance = bend.startS + segmentLength(bend) - state.pathS;
  if (!earned && (distance > state.speed * 2.2 || distance < -state.speed * RELEASE_WINDOW_TAIL - 1)) return null;
  return { x: bend.end.x, z: bend.end.z, heading: bend.endHeading,
    earned: earned !== null, opacity: earned && !state.settings.reducedMotion ? 1 - age / AWARD_SECONDS * .65 : .9 };
}
