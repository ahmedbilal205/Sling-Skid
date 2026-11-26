import type { TrackSegment, Vec2 } from '../store/types';
import { distanceToSegment, segmentLength, segmentPose } from './roadMath';
import { distanceToSlingSweep } from './slingClearance';
import { firstTripleLinkStart } from './trackGenerator';

export const KIT = ['Post','Rail','Splinter','Gate','Tag','Bale','Wall','Pier','Signpost','Shopsign','Nameboard','VillageClock','Pennant','Bird','BirdWingLeft','BirdWingRight','Sheep','SheepHead'] as const;
export type KitPart = typeof KIT[number];
export type Feature = 'fence' | 'gate' | 'bale' | 'wall' | 'sign' | 'board' | 'bird' | 'clock' | 'sheep';
export type RoadsideItem = Vec2 & { id: string; kind: Feature; angle: number; segment: number; ordinal: number;
  side?: number; perch?: { height: number; trigger: 'fastPass' | 'tripleLink' | 'goldLine' | 'comeback' } };
export const places = ['Mill Farm', 'Long Meadow', 'Elm Vale'] as const;
export const FLOCK_RADIUS = 3.45;
export const FENCE_POST_OFFSET = 1.77;
const FENCE_PANEL_SPACING = 3.6;
export function endsFenceRun({ segment, ordinal }: RoadsideItem, ids: ReadonlySet<string>) {
  return !ids.has(segment + '/fence/' + (ordinal + 1)) && !ids.has(segment + '/gate/' + (ordinal + 1));
}
export function district(bends: number, seed: number) {
  const block = Math.floor(Math.max(0, bends - 1) / 6);
  return (block % 3 === 0 ? 0 : (seed & 1) ? 3 - block % 3 : block % 3);
}
export function isVillageArrival(segment: TrackSegment, seed: number) {
  const bend = segment.bendCount ?? Math.floor((segment.id + 1) / 2);
  return segment.type === 'straight' && bend % 6 === 1 && district(bend, seed) === 2;
}

export function roadsideItems(segments: TrackSegment[], seed: number): RoadsideItem[] {
  const items: RoadsideItem[] = [];
  for (const seg of segments) {
    const bend = seg.bendCount ?? Math.floor((seg.id + 1) / 2);
    const place = district(bend, seed);
    const previous = segments.find(s => s.id === seg.id - 1);
    const entry = seg.type === 'straight' && previous?.type === 'arc' ? segments.find(s => s.id === previous.id - 1) : undefined;
    const tripleExit = entry?.type === 'straight' && entry.quickSwitch === 2;
    const comebackExit = seg.type === 'straight' && bend >= 7 && bend % 6 === 1 && !seg.quickSwitch && !seg.goldLine;
    const side = seg.type === 'arc' ? -seg.direction : previous?.type === 'arc' ? -previous.direction : -1;
    const length = segmentLength(seg);
    const clear = (point: Vec2, radius: number) => !segments.some(s => distanceToSegment(point, s) < 4.2 + radius ||
      (s.type === 'arc' && distanceToSlingSweep(point, s) < radius + .3));
    const placeItem = (kind: Feature, x: number, z: number, angle: number, ordinal: number, radius: number): RoadsideItem | undefined => {
      const item = { kind, x, z, angle, segment: seg.id, ordinal, id: `${seg.id}/${kind}/${ordinal}` };
      if (!clear(item, radius)) return;
      items.push(item);
      return item;
    };
    const add = (kind: Feature, at: number, offset: number, radius: number, ordinal: number, verge = side) => {
      const p = segmentPose(seg, at);
      const x = p.x - Math.sin(p.heading) * verge * offset, z = p.z + Math.cos(p.heading) * verge * offset;
      return placeItem(kind, x, z, p.heading, ordinal, radius);
    };
    if (bend === 6 && seg.type === 'arc') {
      // Three straight bays mark the outer field at Mill Farm. Both ends of
      // each rail stay clear of the asphalt and the cable's swing.
      const edge = segmentPose(seg, length - 5);
      const angle = edge.heading + seg.direction * .25;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const endX = edge.x - Math.sin(edge.heading) * side * 6.7;
      const endZ = edge.z + Math.cos(edge.heading) * side * 6.7;
      for (let i = 0; i < 3; i++) {
        const distance = (2.5 - i) * FENCE_PANEL_SPACING;
        const x = endX - dx * distance, z = endZ - dz * distance;
        if (clear({ x: x - dx * FENCE_POST_OFFSET, z: z - dz * FENCE_POST_OFFSET }, 1.9) &&
            clear({ x: x + dx * FENCE_POST_OFFSET, z: z + dz * FENCE_POST_OFFSET }, 1.9))
          placeItem('fence', x, z, angle, i, 2);
      }
      continue;
    }
    // Fences on the outside of bends can be struck after a missed exit.
    const fenceOffset = place === 2 ? 7.6 : 7.25;
    const panelStep = seg.type === 'arc' ? FENCE_PANEL_SPACING * seg.radius/(seg.radius+fenceOffset) : FENCE_PANEL_SPACING;
    // On a comeback exit the first part of the fence sits beside the launch.
    const lastPerchPanel = tripleExit ? 10 : comebackExit ? 4 : 6;
    let perch: RoadsideItem | undefined;
    for (let i = 0, at = seg.type === 'arc' ? length * .56 : 2; at < length - 1.8; i++, at += panelStep) {
      let panel: RoadsideItem | undefined;
      if (place === 2) {
        const wall = add('wall', at, 7.6, 1.82, i);
        if (tripleExit || comebackExit) panel = wall;
      }
      else if (i === 2 && seg.type === 'straight' && bend % 3 === 0) add('gate', at, 7.25, 1.9, i);
      else panel = add('fence', at, 7.25, 1.85, i);
      if (panel && i >= 3 && i <= lastPerchPanel) perch = panel;
    }
    if (seg.type !== 'straight') continue;
    if (perch && (tripleExit || comebackExit || bend === 3 || (bend > 0 && bend % 6 === 0))) {
      const height = perch.kind === 'wall' ? 1.1 : tripleExit ? 1.25 : 1.18;
      const trigger = tripleExit ? 'tripleLink' : comebackExit ? 'comeback' : bend === 6 && seg.goldLine ? 'goldLine' : 'fastPass';
      items.push({ ...perch, kind: 'bird', id: seg.id+'/bird/0', ordinal: 0, side,
        perch: { height, trigger } });
    }
    if (isVillageArrival(seg, seed)) {
      add('board', length * .29, 9, 1.45, 0);
      for (const [verge, offset] of [[-side, 7.6], [-side, 9.6], [side, 9.6], [side, 11.7]]) {
        if (add('clock', length * .97, offset, 1.1, 0, verge)) break;
      }
    } else if (place === 2) add(bend % 3 === 1 ? 'board' : 'sign', length * .55, 9, 1.45, 0);
    else {
      add('bale', length * .45, 11, 1.3, 0);
      if (bend % 2 === 0) add('bale', length * .45 + 2.6, 12.2, 1.3, 1);
      // On the early route, keep the sheep beyond the busy handoffs.
      if (place === 1 && (bend <= 12 && firstTripleLinkStart(seed) === 7 ? bend === 10 : bend % 6 === 1)) {
        for (const [verge, offset] of [[-side, 9.8], [side, 9.8], [-side, 11.7], [side, 11.7]]) {
          const flock = add('sheep', length * .55, offset, FLOCK_RADIUS, 0, verge);
          if (flock) { flock.side = verge; break; }
        }
      }
    }
  }
  return items;
}
