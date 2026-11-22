import type { LessonId, TrackSegment } from '../store/types';
import { createArc, createStraight } from './trackGenerator';
import { segmentLength } from './roadMath';

export const LESSONS = [
  { title: 'Hold to turn', instruction: 'Hold around each bend. Release when aimed down the straight.', goal: 'Hold and release through both bends.' },
  { title: 'Aim your exit', instruction: 'Keep a central line. Aim down the straight before releasing.', goal: 'Earn Good or Perfect on both bends.' },
  { title: 'Charge and launch', instruction: 'Build amber charge. Release on cyan, then exit safely.', goal: 'Finish both bends and earn a slingshot.' },
] as const;

export function createPracticeRoad(lesson: LessonId): TrackSegment[] {
  const road: TrackSegment[] = [createStraight({ x: 0, z: 0 }, 0, 28)];
  for (const direction of [1, -1] as const) {
    const previous = road[road.length - 1];
    const arc = createArc(previous.end, previous.endHeading, lesson === 0 ? 44 : 36, lesson === 0 ? .8 : 1,
      direction, road.length, previous.startS + segmentLength(previous));
    road.push(arc, createStraight(arc.end, arc.endHeading, direction === 1 ? 40 : 120, road.length + 1, arc.startS + segmentLength(arc)));
  }
  return road;
}
