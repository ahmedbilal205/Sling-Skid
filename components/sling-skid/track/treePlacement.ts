import type { TrackSegment } from '../store/types';
import { segmentRandom } from '../store/random';
import { ROAD_HALF_WIDTH } from '../store/constants';
import { distanceToSegment, segmentLength, segmentPose } from './roadMath';
import { distanceToSlingSweep } from './slingClearance';
import { stationPosition } from './stationPlacement';

// Conservative bounds include a little room for the animated canopy.
export const TREE_VARIANTS = [
  { name: 'Tree_Oak', radius: 2.85, height: 5.2 },
  { name: 'Tree_Birch', radius: 1.55, height: 6.0 },
  { name: 'Tree_Poplar', radius: 1.35, height: 6.5 },
  { name: 'Tree_Pine', radius: 2.05, height: 5.4 },
  { name: 'Tree_YoungOak', radius: 2.05, height: 4.0 },
  { name: 'Tree_Orchard', radius: 2.2, height: 4.2 },
] as const;
export const TREE_POOL_CAPACITY = 96;
export type TreePlacement = {
  id: string; variant: number; x: number; z: number; rotation: number;
  width: number; height: number; tint: number; phase: number; low: boolean;
};

/** Decoration has its own stream. Choose every random value before rejection so
 * adding a hidden road/house cannot reshuffle surviving trees in an existing segment. */
export function createTreePlacements(segments: TrackSegment[], seed: number, houses: { x: number; z: number; radius?: number }[] = []) {
  const trees: TreePlacement[] = [];
  for (const segment of segments) {
    const segmentTrees: TreePlacement[] = [];
    const random = segmentRandom(seed ^ 0x51de7ee, segment.id);
    const grove = segmentRandom(seed ^ 0x70ae521, Math.floor(segment.id / 5));
    const preferred = Math.floor(grove() * TREE_VARIANTS.length);
    const density = 0.56 + grove() * 0.23;
    for (let distance = 6; distance < segmentLength(segment); distance += 9) {
      const pose = segmentPose(segment, distance);
      for (const side of [-1, 1]) {
        const spawn = random();
        const offset = side * (10 + random() * 23);
        const variantRoll = random();
        const variant = variantRoll < 0.42 ? preferred : Math.floor(random() * TREE_VARIANTS.length);
        const tree: TreePlacement = {
          id: `${segment.id}:${distance}:${side}`, variant,
          x: pose.x - Math.sin(pose.heading) * offset,
          z: pose.z + Math.cos(pose.heading) * offset,
          rotation: random() * Math.PI * 2,
          width: 0.8 + random() * 0.32, height: 0.78 + random() * 0.34,
          tint: 0.92 + random() * 0.13, phase: random() * Math.PI * 2, low: random() < 0.54,
        };
        if (spawn > density) continue;
        const bounds = TREE_VARIANTS[variant];
        const radius = bounds.radius * tree.width;
        // Taller trees stand farther back to protect the road/camera sightline.
        const clearance = ROAD_HALF_WIDTH + 1.6 + radius + bounds.height * tree.height * 0.45;
        if (segments.some(road => distanceToSegment(tree, road) < clearance)) continue;
        if (segments.some(road => {
          if (road.type !== 'arc') return false;
          const station = stationPosition(road);
          return Math.hypot(tree.x - station.x, tree.z - station.z) < 5 + radius ||
            distanceToSlingSweep(tree, road) < radius + 1;
        })) continue;
        if (houses.some(house => Math.hypot(tree.x - house.x, tree.z - house.z) < (house.radius ?? 3) + 1 + radius)) continue;
        // Avoid intersecting crowns in a grove without introducing a new random draw.
        if (segmentTrees.some(other => Math.hypot(tree.x - other.x, tree.z - other.z) <
          (radius + TREE_VARIANTS[other.variant].radius * other.width) * 0.7)) continue;
        trees.push(tree); segmentTrees.push(tree);
      }
    }
  }
  return trees;
}
