import type { GameRuntimeState, TrackSegment } from '../store/types';
import { createBuildingPlacements } from './buildingPlacement';
import { FLOCK_RADIUS, roadsideItems } from './roadsidePlacement';

type TrackPosition = Pick<GameRuntimeState, 'segments' | 'currentSegmentIndex'>;

export function visibleTrackSegments({ segments, currentSegmentIndex }: TrackPosition) {
  return segments.slice(Math.max(0, currentSegmentIndex - 2), currentSegmentIndex + 10);
}

export function sceneryNeighborhood({ segments, currentSegmentIndex }: TrackPosition) {
  return segments.slice(Math.max(0, currentSegmentIndex - 3), currentSegmentIndex + 12);
}

/** Use the same checked placements for the live scenery and the parked record scene. */
export function visibleScenery(visible: TrackSegment[], neighborhood: TrackSegment[], seed: number) {
  const min = visible[0].id, max = visible[visible.length - 1].id;
  const kit = roadsideItems(neighborhood, seed).filter(item => item.segment >= min && item.segment <= max);
  const flocks = kit.filter(item => item.kind === 'sheep');
  const houses = createBuildingPlacements(neighborhood, seed).filter(building => {
    const id = Number(building.id.split(':')[0]);
    return id >= min && id <= max && flocks.every(flock =>
      Math.hypot(building.x - flock.x, building.z - flock.z) >= building.radius + FLOCK_RADIUS);
  });
  return { kit, flocks, houses };
}
