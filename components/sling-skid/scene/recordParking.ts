import type { CarPose, GameRuntimeState, TrackSegment, Vec2 } from '../store/types';
import { BUILDING_VARIANTS, WINDMILL_VARIANT } from '../track/buildingPlacement';
import { district, isVillageArrival, places } from '../track/roadsidePlacement';
import { clamp, projectRoadDistance, segmentLength, segmentPose } from '../track/roadMath';
import { sceneryNeighborhood, visibleScenery, visibleTrackSegments } from '../track/visibleScenery';

export type ParkingLandmark = Vec2 & { id: string; height: number; priority: number };

export interface RecordParking {
  segmentIndex: number;
  pose: CarPose;
  pathS: number;
  place: typeof places[number];
  landmark: ParkingLandmark | null;
  dustSide: number;
}

const roadsideLandmarks = {
  clock: { priority: 3, height: 3.2 },
  board: { priority: 2, height: 2.5 },
  sheep: { priority: 3, height: 1.6 },
  gate: { priority: 2, height: 1.35 },
  bale: { priority: 1, height: 1.8 },
} as const;

/** The authored landmarks pass on these straights, once per six-bend region. */
export function isRecordLandmarkStraight(segment: TrackSegment, seed: number) {
  if (segment.type !== 'straight') return false;
  const bend = segment.bendCount ?? 0, area = district(bend, seed);
  return (area === 0 && bend > 0 && bend % 6 === 0) ||
    (area === 1 && bend % 6 === 1) || isVillageArrival(segment, seed);
}

export function selectRecordParking(run: Pick<GameRuntimeState,
  'segments' | 'currentSegmentIndex' | 'furthestPathS' | 'seed' | 'crashContact'>): RecordParking {
  const { segments, currentSegmentIndex, furthestPathS, seed } = run;
  const current = segments[currentSegmentIndex];
  let landmark: ParkingLandmark | null = null;
  let segmentIndex = currentSegmentIndex;
  let localDistance = clamp(furthestPathS - current.startS, 0, segmentLength(current));
  let bestPriority = 0;
  let bestPathS = -Infinity;

  // The engine already retains only a few segments behind the car. Use the
  // scenery window for the proposed parking position, just as the renderer will.
  for (let index = currentSegmentIndex; index >= 0; index--) {
    const segment = segments[index];
    const position = { segments, currentSegmentIndex: index };
    const { houses, kit } = visibleScenery(visibleTrackSegments(position), sceneryNeighborhood(position), seed);
    const candidates = houses.filter(b => b.id.startsWith(`${segment.id}:`) &&
      (b.variant === WINDMILL_VARIANT && b.id.includes(':yard:') || b.variant === 3 && b.id.includes(':market:')))
      .map(b => ({ id: b.id, x: b.x, z: b.z, priority: 4, height: BUILDING_VARIANTS[b.variant].height * b.scale }));
    for (const item of kit) {
      if (item.segment !== segment.id || (item.kind !== 'clock' && item.kind !== 'board' &&
        item.kind !== 'sheep' && item.kind !== 'gate' && item.kind !== 'bale')) continue;
      candidates.push({ id: item.id, x: item.x, z: item.z, ...roadsideLandmarks[item.kind] });
    }
    for (const candidate of candidates) {
      const distance = projectRoadDistance(candidate, segment);
      const pathS = segment.startS + distance;
      if (pathS > furthestPathS || candidate.priority < bestPriority ||
        (candidate.priority === bestPriority && pathS <= bestPathS)) continue;
      bestPriority = candidate.priority;
      bestPathS = pathS;
      landmark = candidate;
      segmentIndex = index;
      localDistance = distance;
    }
  }

  const segment = segments[segmentIndex], distance = Math.max(0, localDistance - 2.4);
  return { segmentIndex, pose: segmentPose(segment, distance), pathS: segment.startS + distance,
    place: places[district(segment.bendCount ?? 0, seed)], landmark, dustSide: run.crashContact?.side ?? 0 };
}
