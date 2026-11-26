import type { LessonId, TrackSegment } from '../store/types';
import { createArc, createStraight, minimumSwitchLength } from './trackGenerator';
import { segmentLength } from './roadMath';

export const LESSONS = [
  { title: 'Hold to turn', instruction: 'Hold around each bend. Release when aimed down the straight.', goal: 'Hold and release through both bends.' },
  { title: 'Aim your exit', instruction: 'Keep a central line. Aim down the straight before releasing.', goal: 'Earn Good or Perfect on both bends.' },
  { title: 'Charge and launch', instruction: 'Release on cyan, then hold again on the short straight.', goal: 'Earn one slingshot to finish. Link all three for Overdrive.' },
] as const;

export function createPracticeRoad(lesson: LessonId): TrackSegment[] {
  const road: TrackSegment[] = [createStraight({ x: 0, z: 0 }, 0, 28)];
  const directions = lesson === 2 ? [1, -1, 1] as const : [1, -1] as const;
  for (const [index, direction] of directions.entries()) {
    const previous = road[road.length - 1];
    const radius = lesson === 0 || index === 2 ? 44 : 36;
    const sweep = index === 2 ? .74 : lesson === 0 ? .8 : 1;
    const arc = createArc(previous.end, previous.endHeading, radius, sweep,
      direction, road.length, previous.startS + segmentLength(previous));
    if (previous.type === 'straight' && previous.quickSwitch) arc.reversalEntry = true;
    const exitStart = arc.startS + segmentLength(arc);
    const hasNext = index < directions.length - 1;
    const switchStage = lesson === 2 && hasNext ? index === 0 ? 1 : 2 : undefined;
    const exitLength = switchStage ? minimumSwitchLength(exitStart) : hasNext ? 40 : 120;
    const exit = createStraight(arc.end, arc.endHeading, exitLength, road.length + 1, exitStart);
    if (switchStage) exit.quickSwitch = switchStage;
    road.push(arc, exit);
  }
  return road;
}
