"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { pastureMaterial } from './surfaces';
import { roadLight } from '../scene/roadLight';
import { district, FLOCK_RADIUS } from './roadsidePlacement';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { segmentRandom } from '../store/random';
import { distanceToSegment, segmentLength, segmentPose } from './roadMath';
import { useLowQuality } from '../scene/quality';
import { useVisibleTrack } from './useVisibleTrack';
import Trees from './Trees';
import Buildings from './Buildings';
import Roadside from './Roadside';
import { sceneryNeighborhood, visibleScenery } from './visibleScenery';
import { createTreePlacements } from './treePlacement';
import { distanceToSlingSweep } from './slingClearance';
import { stationPosition } from './stationPlacement';

type Prop = { x: number; z: number; scale: number; heading: number; kind: number };
type Shape = 'patch' | 'bush' | 'rock' | 'post' | 'sign' | 'chevron';
function Instances({ props, shape, color, low }: { props: Prop[]; shape: Shape; color: string; low: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    if (!ref.current) return;
    let count = 0;
    for (const prop of props) {
      // Keep Low's remaining props at exactly the same positions as High.
      if (low && ['patch', 'bush', 'rock'].includes(shape) &&
        ((Math.floor(prop.x * 3) ^ Math.floor(prop.z * 5)) & 1)) continue;
      dummy.rotation.set(0, -prop.heading, 0);
      let y = 0, sx = 1, sy = 1, sz = 1;
      if (shape === 'patch') { y = 0.017 / prop.scale; sx = 3.5; sy = 2.8; sz = 1; dummy.rotation.x = -Math.PI / 2; }
      if (shape === 'bush') { y = 0.55; sx = 1.3; sy = 0.9; sz = 1; }
      if (shape === 'rock') { y = 0.35; sx = 0.85; sy = 0.6; sz = 1.1; }
      if (shape === 'post') { y = 0.75; sx = 0.16; sy = 1.5; sz = 0.16; }
      if (shape === 'sign') { y = 1.65; sx = 1.25; sy = 0.72; sz = 0.11; }
      if (shape === 'chevron') { y = 1.65; sx = 0.16; sy = 0.44; sz = 0.15; dummy.rotation.z = prop.kind === 7 ? Math.PI / 4 : -Math.PI / 4; }
      dummy.position.set(prop.x, y * prop.scale, prop.z);
      dummy.scale.set(sx * prop.scale, sy * prop.scale, sz * prop.scale); dummy.updateMatrix();
      ref.current.setMatrixAt(count++, dummy.matrix);
    }
    ref.current.count = count; ref.current.instanceMatrix.needsUpdate = true; ref.current.computeBoundingSphere();
  }, [props, shape, dummy, low]);
  return <instancedMesh ref={ref} args={[undefined, undefined, 512]} receiveShadow>
    {shape === 'patch' ? <circleGeometry args={[1, 8]} /> : shape === 'bush' || shape === 'rock' ? <icosahedronGeometry args={[1, 0]} />
      : <boxGeometry args={[1, 1, 1]} />}
    <meshLambertMaterial color={color} />
  </instancedMesh>;
}
export default function Environment() {
  const ground = useRef<THREE.Mesh>(null);
  const grass = useMemo(() => pastureMaterial(), []);
  const field = useGameStore(state => roadLight(state).field);
  useLayoutEffect(() => grass.setPalette(field), [field, grass]);
  useEffect(() => () => grass.material.dispose(), [grass]);
  const visible = useVisibleTrack();
  const seed = useGameStore(s => s.seed);
  const low = useLowQuality();
  // Check adjacent hidden roads before their props enter the camera.
  const neighborhood = useGameStore(useShallow(sceneryNeighborhood));
  const { kit, flocks, houses } = useMemo(() => visibleScenery(visible, neighborhood, seed), [visible, neighborhood, seed]);
  const props = useMemo(() => {
    const result: Prop[] = [];
    for (const segment of visible) {
      const random = segmentRandom(seed ^ 0xabc123, segment.id);
      const length = segmentLength(segment);
      for (let distance = 4; distance < length; distance += 7) {
        const pose = segmentPose(segment, distance);
        for (const side of [-1, 1]) {
          const offset = side * (9 + random() * 22);
          const x = pose.x - Math.sin(pose.heading) * offset;
          const z = pose.z + Math.cos(pose.heading) * offset;
          if (visible.some(road => distanceToSegment({ x, z }, road) < 8)) continue;
          if (visible.some(road => {
            if (road.type !== 'arc') return false;
            const station = stationPosition(road);
            return Math.hypot(x - station.x, z - station.z) < 5;
          })) continue;
          const r = random();
          const kind = r < 0.44 ? 0 : r < 0.72 ? 1 : r < 0.94 ? 2 : 3;
          if (kind === 3 && Math.abs(offset) < 23) continue;
          result.push({ x, z, scale: 0.7 + random() * 0.65, heading: pose.heading, kind });
        }
      }
      if (segment.type === 'straight' && district(segment.bendCount ?? 0,seed) === 1) {
        const offset = segment.id % 4 === 0 ? 18 : -18;
        for (let d = 4; d < length-4; d+=2.35) {
          const p = segmentPose(segment,d), x=p.x-Math.sin(p.heading)*offset, z=p.z+Math.cos(p.heading)*offset;
          if (!visible.some(r => distanceToSegment({x,z},r)<10)) result.push({x,z,scale:.9,heading:p.heading,kind:1});
        }
      }
      if (segment.type === 'arc') {
        for (const progress of [0.12, 0.4, 0.68]) {
          const p = segmentPose(segment, length * progress);
          const offset = -segment.direction * 6.5;
          result.push({ x: p.x - Math.sin(p.heading) * offset, z: p.z + Math.cos(p.heading) * offset,
            heading: p.heading + (segment.direction > 0 ? Math.PI : 0), scale: 0.85, kind: 5 });
        }
      }
    }
    return result;
  }, [visible, seed]);
  const openProps = useMemo(() => props.filter(p =>
    (p.kind !== 1 && p.kind !== 2 || (
      houses.every(house => Math.hypot(p.x - house.x, p.z - house.z) > house.radius + p.scale * 1.5) &&
      flocks.every(flock => Math.hypot(p.x - flock.x, p.z - flock.z) > FLOCK_RADIUS + p.scale)
    )) && visible.every(road => road.type !== 'arc' || distanceToSlingSweep(p, road) > p.scale * 1.5)), [props, houses, visible, flocks]);
  const bushes = useMemo(() => openProps.filter(p => p.kind === 1), [openProps]);
  const rocks = useMemo(() => openProps.filter(p => p.kind === 2), [openProps]);
  const trees = useMemo(() => createTreePlacements(visible, seed, [...houses, ...kit.map(p => ({
    x: p.x, z: p.z, radius: p.kind === 'sheep' ? FLOCK_RADIUS : 1.85,
  }))]), [visible, seed, houses, kit]);
  const signs = useMemo(() => openProps.filter(p => p.kind === 5), [openProps]);
  // A two-stroke chevron on each sign, offset toward the road-facing surface.
  const arrows = useMemo(() => signs.flatMap(p => [7, 8].map(kind => ({ ...p, kind,
    x: p.x + Math.sin(p.heading) * 0.08 + Math.cos(p.heading) * (kind === 7 ? -0.13 : 0.13),
    z: p.z + Math.cos(p.heading) * 0.08 - Math.sin(p.heading) * (kind === 7 ? -0.13 : 0.13),
  }))), [signs]);
  useFrame(() => {
    const s = getGameRuntimeState();
    ground.current?.position.set(s.carX, 0.01, s.carZ);
  });
  return <group>
    <mesh ref={ground} rotation-x={-Math.PI / 2} receiveShadow material={grass.material}><planeGeometry args={[900, 900]} /></mesh>
    <Instances props={bushes} shape="patch" color="#819451" low={low} />
    <Trees trees={trees} low={low} />
    <Instances props={bushes} shape="bush" color="#90a65e" low={low} />
    <Instances props={rocks} shape="rock" color="#a7ae92" low={low} />
    <Buildings buildings={houses} low={low} />
    <Roadside segments={visible} items={kit} />
    <Instances props={signs} shape="post" color="#8c8f72" low={low} />
    <Instances props={signs} shape="sign" color="#f2d180" low={low} />
    <Instances props={arrows} shape="chevron" color="#355047" low={low} />
  </group>;
}
