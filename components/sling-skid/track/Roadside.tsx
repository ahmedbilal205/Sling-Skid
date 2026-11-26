"use no memo";
/* eslint-disable react/no-unknown-property, react-hooks/immutability -- Instance buffers belong to Three. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRuntimeState, getReplayMarker } from '../store/gameStore';
import type { TrackSegment } from '../store/types';
import { usePresentationStore } from '../scene/presentationStore';
import { updateWreck, getWreck } from '../crash/wreckScene';
import { endsFenceRun, FENCE_POST_OFFSET, KIT, type RoadsideItem, type KitPart } from './roadsidePlacement';
import { birdPose, roadsideWake, sheepHeadPitch, type BirdPose } from './roadsideMotion';
import { segmentLength, segmentPose } from './roadMath';
import { loadRoadsideAsset } from './loadBuildingAsset';

function createKit(scene: THREE.Group) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pools = new Map<KitPart, THREE.InstancedMesh>();
  const sources = new Set<THREE.Material>();
  for (const name of KIT) {
    const source = scene.getObjectByName(name) as THREE.Mesh;
    if (!source?.isMesh) throw new Error('Missing roadside mesh ' + name);
    for (const m of Array.isArray(source.material) ? source.material : [source.material]) sources.add(m);
    const capacity = name === 'Rail' ? 768 : name === 'Post' || name === 'Wall' || name === 'Pier' ? 384 : 48;
    const mesh = new THREE.InstancedMesh(source.geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.frustumCulled = false; pools.set(name, mesh);
  }
  sources.forEach(m => m.dispose());
  return { pools, dispose() { for (const m of pools.values()) { m.dispose(); m.geometry.dispose(); } material.dispose(); } };
}
const BIRD_WINGS = ['BirdWingLeft', 'BirdWingRight'] as const;
const FLOCK = [
  { along: -1.95, across: .18, angle: -1.1, scale: 1 },
  { along: .18, across: .65, angle: 2.65, scale: .82 },
  { along: 1.84, across: -.12, angle: -.28, scale: .94 },
];
const MOVING = new Set<KitPart>(['Bird', ...BIRD_WINGS, 'Sheep', 'SheepHead', 'Shopsign', 'Tag', 'Splinter', 'Bale', 'Pennant']);
export default function Roadside({segments, items}: {segments: TrackSegment[]; items: RoadsideItem[]}) {
  const ids = useMemo(() => new Set(items.map(i => i.id)),[items]);
  const [kit, setKit] = useState<ReturnType<typeof createKit> | null>(null);
  const state = useRef({ run: -1, time: 0, wake: new Map<string, { time: number; power: number; comeback?: true }>(),
    lastItems: null as typeof items | null, lastDamage: -1 });
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const partMatrix = useMemo(() => new THREE.Matrix4(), []);
  const hinge = useMemo(() => new THREE.Matrix4(), []);
  const bird = useRef<BirdPose>({ forward: 0, outward: 0, height: 0, yaw: 0, pitch: 0, flap: 0 });
  useEffect(() => {
    let live = true, owned: ReturnType<typeof createKit> | undefined;
    loadRoadsideAsset().then(scene => {
      const result = createKit(scene);
      if (!live) { result.dispose(); return; }
      owned = result; setKit(result); usePresentationStore.setState({ roadsideStatus: 'ready' });
    }).catch(error => {
      if (live) { console.error('[Sling Skid] Roadside asset failed', error); usePresentationStore.setState({roadsideStatus:'error'}); }
    });
    return () => { live = false; owned?.dispose(); usePresentationStore.setState({roadsideStatus:'loading'}); };
  }, []);
  useFrame((_, delta) => {
    const s = getGameRuntimeState(), frame = state.current;
    updateWreck(s, items, delta);
    if (!kit) return;
    if (frame.run !== s.runId) { frame.run = s.runId; frame.time = 0; frame.wake.clear(); frame.lastItems = null; }
    if (s.phase === 'paused') return;
    frame.time += Math.min(.05, delta);
    const wreck = getWreck(s.runId);
    const changes = wreck ? wreck.damage.size + wreck.fencePostsHit.size : 0;
    const redraw = frame.lastItems !== items || frame.lastDamage !== changes;
    if (frame.lastItems !== items) {
      for (const id of frame.wake.keys()) if (!ids.has(id)) frame.wake.delete(id);
    }
    frame.lastItems = items; frame.lastDamage = changes;
    for (const [name, pool] of kit.pools) if (redraw || MOVING.has(name)) pool.count = 0;
    function write(name: KitPart, matrix: THREE.Matrix4) {
      const pool = kit!.pools.get(name)!;
      if (pool.count >= pool.instanceMatrix.count) return;
      pool.setMatrixAt(pool.count++, matrix);
    }
    function put(name: KitPart, x: number, y: number, z: number, angle: number, lean = 0, roll = 0, scale = 1) {
      dummy.position.set(x,y,z); dummy.rotation.set(roll,-angle,lean,'YXZ'); dummy.scale.setScalar(scale); dummy.updateMatrix();
      write(name, dummy.matrix);
    }
    for (const p of items) {
      if (!redraw && (p.kind === 'fence' || p.kind === 'wall' || p.kind === 'board' || p.kind === 'clock')) continue;
      const {x,z,angle} = p, dx = Math.cos(angle), dz = Math.sin(angle);
      const hit = wreck?.damage.get(p.id);
      if (redraw && p.kind === 'fence') {
        const adjacent = wreck?.damage.get(p.segment + '/fence/' + (p.ordinal - 1));
        const lean = wreck?.fencePostsHit.get(p.id);
        put('Post',x - dx*FENCE_POST_OFFSET,0,z - dz*FENCE_POST_OFFSET,angle,lean?.along,lean?.across);
        if (!hit?.hard) put('Rail',x,adjacent?.hard ? .28 : .48,z,angle,adjacent?.hard ? .12 : 0);
        if (!hit) put('Rail',x,1.02,z,angle);
        else if (!hit.hard) put('Rail',x,.73,z,angle,-.14);
      }
      if (redraw && p.kind === 'wall') { put('Wall',x,0,z,angle); if (p.ordinal === 0) put('Pier',x-dx*1.8,0,z-dz*1.8,angle); }
      if (redraw && p.kind === 'board') put('Nameboard',x,0,z,angle + Math.PI * .42);
      if (redraw && p.kind === 'clock') put('VillageClock',x,0,z,angle + Math.PI * .5);
      if (redraw && p.kind === 'sign') put('Signpost',x,0,z,angle);
      if (redraw && p.kind === 'gate') {
        put('Post',x-dx*FENCE_POST_OFFSET,0,z-dz*FENCE_POST_OFFSET,angle);
        put('Gate',x-dx*1.55,0,z-dz*1.55,angle + (hit?.direction ?? 0)*.45);
      }
      if (redraw && (p.kind === 'fence' || p.kind === 'gate') && endsFenceRun(p, ids)) {
        const lean = wreck?.fencePostsHit.get(p.id + '/end');
        put('Post',x+dx*FENCE_POST_OFFSET,0,z+dz*FENCE_POST_OFFSET,angle,lean?.along,lean?.across);
      }
      if (p.kind === 'bale' && !hit) put('Bale',x,0,z,angle);
      if (p.kind !== 'gate' && p.kind !== 'sign' && p.kind !== 'bird' && p.kind !== 'sheep') continue;
      let wake = frame.wake.get(p.id);
      if (!wake) {
        const power = roadsideWake(p, s);
        if (power > 0) {
          const comeback = p.kind === 'bird' && p.perch?.trigger === 'goldLine' && s.goldKickRemaining <= 0;
          wake = { time: frame.time, power, ...(comeback ? { comeback: true } : {}) };
          frame.wake.set(p.id, wake);
        }
      }
      const age = !wake || s.settings.reducedMotion ? -1 : frame.time - wake.time;
      const swing = age < 0 ? 0 : Math.sin(age*11)*Math.exp(-age*3)*.48*(wake?.power ?? 0);
      if (p.kind === 'gate') {
        const gateAngle=angle+(hit?.direction ?? 0)*.45;
        put('Tag',x-dx*1.55+Math.cos(gateAngle)*2.55,1.12,z-dz*1.55+Math.sin(gateAngle)*2.55,gateAngle,swing);
      }
      if (p.kind === 'sign') put('Shopsign',x+dx*.57,2.15,z+dz*.57,angle,0,swing);
      if (p.kind === 'bird') {
        const side = p.side ?? 1, pose = bird.current;
        const scale = p.perch?.trigger === 'goldLine' || p.perch?.trigger === 'comeback' ? 1.28
          : p.perch?.trigger === 'tripleLink' ? 1.22 : 1;
        for (let i = 0; i < 3; i++) {
          if (!birdPose(age, wake?.power ?? 0, i, pose, p.perch, wake?.comeback)) continue;
          put('Bird', x+dx*pose.forward-dz*side*pose.outward, pose.height,
            z+dz*pose.forward+dx*side*pose.outward, angle+side*pose.yaw, pose.pitch, 0, scale);
          if (age < i * .09) continue;
          BIRD_WINGS.forEach((wing, index) => {
            const sign = index === 0 ? -1 : 1;
            hinge.makeRotationX(sign * pose.flap).setPosition(.035, .018, sign*.073);
            write(wing, partMatrix.multiplyMatrices(dummy.matrix, hinge));
          });
        }
      }
      if (p.kind === 'sheep') {
        const side = p.side ?? 1;
        FLOCK.forEach((animal, index) => {
          put('Sheep', x + dx * animal.along - dz * side * animal.across, 0,
            z + dz * animal.along + dx * side * animal.across, angle + side * animal.angle, 0, 0, animal.scale);
          hinge.makeRotationZ(sheepHeadPitch(age, wake?.power ?? 0, index)).setPosition(.42, .82, 0);
          write('SheepHead', partMatrix.multiplyMatrices(dummy.matrix, hinge));
        });
      }
    }
    if (wreck) for (const part of wreck.loose) {
      if (part.kind === 'Bale') {
        const shift=.86*Math.sin(part.roll);
        put('Bale',part.x+shift*Math.cos(part.angle),part.y+.86*(1-Math.cos(part.roll)),part.z+shift*Math.sin(part.angle),part.angle,part.roll);
      } else put('Splinter',part.x,part.y,part.z,part.angle,part.roll);
    }
    const mark = getReplayMarker();
    if (mark !== null && s.mode === 'endless') {
      const seg = segments.find(a => mark >= a.startS && mark < a.startS + segmentLength(a));
      if (seg) {
        const p = segmentPose(seg,mark-seg.startS), tip = s.pathS >= mark ? (s.settings.reducedMotion ? .42 : Math.min(.65,(s.pathS-mark)*.12)) : 0;
        const offset = seg.type === 'arc' ? -seg.direction*5.4 : 5.4;
        put('Pennant',p.x-Math.sin(p.heading)*offset,0,p.z+Math.cos(p.heading)*offset,p.heading,-tip);
      }
    }
    for (const [name,pool] of kit.pools) if (redraw || MOVING.has(name)) pool.instanceMatrix.needsUpdate = true;
  }, -50);
  return <group>{kit && [...kit.pools.values()].map(pool => <primitive key={pool.uuid} object={pool} dispose={null} />)}</group>;
}
