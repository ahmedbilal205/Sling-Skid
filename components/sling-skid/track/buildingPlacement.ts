import type { TrackSegment } from '../store/types';
import { segmentRandom } from '../store/random';
import { ROAD_HALF_WIDTH } from '../store/constants';
import { distanceToSegment, segmentLength, segmentPose } from './roadMath';
import { distanceToSlingSweep } from './slingClearance';

// Include roof overhangs, porches, crates, the silo and the full turning sail envelope.
export const BUILDING_VARIANTS = [
  { name: 'Building_Cottage', radius: 3.5, height: 4.5 },
  { name: 'Building_Farmhouse', radius: 4.9, height: 5.0 },
  { name: 'Building_Barn', radius: 5.0, height: 5.6 },
  { name: 'Building_Shop', radius: 4.1, height: 6.2 },
  { name: 'Building_Workshop', radius: 4.6, height: 4.4 },
  { name: 'Building_Windmill', radius: 3.9, height: 8.5 },
] as const;
export const BUILDING_POOL_CAPACITY = 24;
export const WINDMILL_VARIANT = 5;
export const WINDMILL_HUB = [0, 5.25, 1.97] as const;
export const WINDMILL_SPEED = 0.28;
export type BuildingPlacement = {
  id: string; variant: number; x: number; z: number; rotation: number;
  scale: number; radius: number; tint: number; phase: number; low: boolean;
};

export function buildingRoadClearance(building: BuildingPlacement) {
  return ROAD_HALF_WIDTH + 2 + building.radius + BUILDING_VARIANTS[building.variant].height * building.scale * 0.55;
}

/** Pure decoration; independent from trees and course generation. Stable IDs and
 * all random draws precede clearance rejection, including regional preferences. */
export function createBuildingPlacements(segments: TrackSegment[], seed: number) {
  const candidates: (BuildingPlacement & { priority: number })[] = [];
  for (const segment of segments) {
    const random = segmentRandom(seed ^ 0x4b71d19, segment.id);
    const region = segmentRandom(seed ^ 0x710ace3, Math.floor(segment.id / 6));
    const village = region() > 0.55;
    // Windmills are occasional landmarks, never the dominant village building.
    const preferred = village ? [0, 1, 3][Math.floor(region() * 3)] : [0, 1, 2, 4][Math.floor(region() * 4)];
    for (let distance = 12; distance < segmentLength(segment) - 3; distance += 25) {
      const pose = segmentPose(segment, distance);
      for (const side of [-1, 1]) {
        const openingCottage = segment.id === 0 && side === 1;
        const spawn = random(), offset = side * (14 + random() * (openingCottage ? 2 : 11));
        const variantRoll = random(), alternate = random();
        const variant = openingCottage ? 0 : variantRoll < 0.42 ? preferred : alternate > 0.93 ? WINDMILL_VARIANT : Math.floor(alternate / 0.93 * 5);
        const scale = 0.87 + random() * 0.19;
        const building = {
          id: `${segment.id}:${distance}:${side}`, variant,
          x: pose.x - Math.sin(pose.heading) * offset, z: pose.z + Math.cos(pose.heading) * offset,
          // Asset front is +Z. Face the road on either side, with slight variation.
          rotation: -pose.heading + (side > 0 ? Math.PI : 0) + (random() - 0.5) * 0.12,
          scale, radius: BUILDING_VARIANTS[variant].radius * scale,
          tint: 0.94 + random() * 0.12, phase: random() * Math.PI * 2,
          low: random() < 0.7, priority: random(),
        };
        if (!openingCottage && spawn > (village ? 0.46 : 0.32)) continue;
        const clearance = buildingRoadClearance(building);
        if (segments.some(road => distanceToSegment(building, road) < clearance)) continue;
        if (segments.some(road => road.type === 'arc' && Math.hypot(building.x - road.center.x, building.z - road.center.z) < building.radius + 6)) continue;
        if (segments.some(road => road.type === 'arc' && distanceToSlingSweep(building, road) < building.radius + 1)) continue;
        candidates.push(building);
      }
    }
  }
  // Resolve close neighbors by their seeded priority, independent of iteration
  // order, avoiding a chain of replacement choices when a hidden plot is culled.
  return candidates.filter(building => !candidates.some(other => other !== building &&
    (other.priority < building.priority || (other.priority === building.priority && other.id < building.id)) &&
    Math.hypot(building.x - other.x, building.z - other.z) < building.radius + other.radius + 3));
}
