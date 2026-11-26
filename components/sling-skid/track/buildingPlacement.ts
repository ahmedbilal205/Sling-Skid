import type { TrackSegment } from '../store/types';
import { segmentRandom } from '../store/random';
import { district, isVillageArrival } from './roadsidePlacement';
import { ROAD_HALF_WIDTH } from '../store/constants';
import { distanceToSegment, segmentLength, segmentPose } from './roadMath';
import { distanceToSlingSweep } from './slingClearance';
import { stationPosition } from './stationPlacement';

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
function canPlace(building: BuildingPlacement, segments: TrackSegment[]) {
  const roadClearance = buildingRoadClearance(building);
  return !segments.some(road => {
    if (distanceToSegment(building, road) < roadClearance) return true;
    if (road.type !== 'arc') return false;
    const station = stationPosition(road);
    return Math.hypot(building.x - station.x, building.z - station.z) < building.radius + 6 ||
      distanceToSlingSweep(building, road) < building.radius + 1;
  });
}

/** Pure decoration; independent from trees and course generation. Stable IDs and
 * all random draws precede clearance rejection, including regional preferences. */
export function createBuildingPlacements(segments: TrackSegment[], seed: number) {
  const candidates: (BuildingPlacement & { priority: number })[] = [];
  for (const segment of segments) {
    const random = segmentRandom(seed ^ 0x4b71d19, segment.id);
    const region = segmentRandom(seed ^ 0x710ace3, Math.floor(segment.id / 6));
    const bend = segment.bendCount ?? Math.floor((segment.id + 1) / 2);
    const area = district(bend, seed);
    const village = area === 2;
    // A farmyard is a single plot. Its mill and barn/silo share the same field
    // beyond the sixth exit, including at Low detail.
    if (area === 0 && bend > 0 && bend % 6 === 0 && segment.type === 'straight') {
      const lane = segmentPose(segment,Math.min(44,segment.length*.80));
      const ux = Math.cos(lane.heading), uz = Math.sin(lane.heading);
      const exitBend = segments.find(s => s.id === segment.id - 1);
      // On the opening sweep, start with the outside field so the mill stays in view after release.
      const firstSide = bend === 6 && exitBend?.type === 'arc' ? -exitBend.direction : -1;
      let placed = false;
      for (const offset of [15.6,22,31]) {
        for (const side of [firstSide,-firstSide]) {
          const buildings = [WINDMILL_VARIANT,2].map((variant,i) => ({
            id:[segment.id,'yard',offset*side,i].join(':'), variant, x:lane.x + ux*i*13 - uz*side*offset,
            z:lane.z + uz*i*13 + ux*side*offset, rotation:-lane.heading + (side > 0 ? Math.PI : 0) + side*.65,
            scale:1, radius:BUILDING_VARIANTS[variant].radius, tint:1, phase:segmentRandom(seed,segment.id+i)()*Math.PI*2, low:true, priority:-3,
          }));
          if (!buildings.every(b => canPlace(b, segments))) continue;
          candidates.push(...buildings); placed = true; break;
        }
        if (placed) break;
      }
    }
    if (segment.type === 'straight' && isVillageArrival(segment, seed)) {
      const lane = segmentPose(segment, segment.length);
      const ux = Math.cos(lane.heading), uz = Math.sin(lane.heading);
      const prior = segments.find(s => s.id === segment.id - 1);
      const outer = prior?.type === 'arc' ? -prior.direction : -1;
      let placed = false;
      for (const [offset, lead] of [[14.8, 8], [19, 8], [23, 5], [29, 0]]) {
        for (const side of [-outer, outer]) {
          const market = [3, 4].map((variant, i) => ({
            id: `${segment.id}:market:${offset * side}:${i}`, variant,
            x: lane.x + ux * (lead + i * 12.2) - uz * side * (offset + i * 1.5),
            z: lane.z + uz * (lead + i * 12.2) + ux * side * (offset + i * 1.5),
            rotation: -lane.heading + (side > 0 ? Math.PI : 0) + side * i * .13,
            scale: 1, radius: BUILDING_VARIANTS[variant].radius, tint: 1, phase: 0, low: true, priority: -2,
          }));
          if (!market.every(b => canPlace(b, segments))) continue;
          candidates.push(...market); placed = true; break;
        }
        if (placed) break;
      }
    }
    // Windmills are occasional landmarks, never the dominant village building.
    const preferred = village ? [0, 1, 3][Math.floor(region() * 3)] : [0, 1, 2, 4][Math.floor(region() * 4)];
    for (let distance = 12; distance < segmentLength(segment) - 3; distance += 25) {
      const pose = segmentPose(segment, distance);
      for (const side of [-1, 1]) {
        const openingCottage = segment.id === 0 && side === 1;
        const spawn = random(), offset = side * (14 + random() * (openingCottage ? 2 : 11));
        const variantRoll = random(), alternate = random();
        const landmark = side === -1 && distance === 12 && segment.type === 'straight' && (bend % 6 === 0 || bend % 6 === 5) && !(area === 0 && bend > 0 && bend % 6 === 0);
        const variant = landmark ? (area === 0 ? bend % 6 === 0 ? 5 : 2 : village ? 3 : 1) : openingCottage ? 0 : variantRoll < 0.42 ? preferred : alternate > 0.93 ? WINDMILL_VARIANT : Math.floor(alternate / 0.93 * 5);
        const scale = 0.87 + random() * 0.19;
        const building = {
          id: `${segment.id}:${distance}:${side}`, variant,
          x: pose.x - Math.sin(pose.heading) * offset, z: pose.z + Math.cos(pose.heading) * offset,
          // Asset front is +Z. Face the road on either side, with slight variation.
          rotation: -pose.heading + (side > 0 ? Math.PI : 0) + (random() - 0.5) * 0.12,
          scale, radius: BUILDING_VARIANTS[variant].radius * scale,
          tint: 0.94 + random() * 0.12, phase: random() * Math.PI * 2,
          low: random() < 0.68 || landmark, priority: landmark ? -1 : random(),
        };
        if (!landmark && !openingCottage && spawn > (village ? 0.46 : 0.32)) continue;
        if (!canPlace(building, segments)) continue;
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
