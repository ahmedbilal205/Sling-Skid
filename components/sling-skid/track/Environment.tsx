/* eslint-disable react/no-unknown-property */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { PALETTE } from '../store/constants';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { segmentRandom } from '../store/random';
import { distanceToSegment, segmentLength, segmentPose } from './roadMath';
import { useLowQuality } from '../scene/quality';
import { useVisibleTrack } from './useVisibleTrack';

type Prop = { x: number; z: number; scale: number; heading: number; kind: number };
type Shape = 'patch' | 'trunk' | 'crown' | 'bush' | 'rock' | 'post' | 'rail' | 'house' | 'roof' | 'sign' | 'chevron';
function Instances({ props, shape, color, low }: { props: Prop[]; shape: Shape; color: string; low: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    if (!ref.current) return;
    let count = 0;
    for (const prop of props) {
      dummy.rotation.set(0, -prop.heading, 0);
      let y = 0, sx = 1, sy = 1, sz = 1;
      if (shape === 'patch') { y = 0.017 / prop.scale; sx = 3.5; sy = 2.8; sz = 1; dummy.rotation.x = -Math.PI / 2; }
      if (shape === 'trunk') { y = 1.2; sx = 0.23; sy = 2.4; sz = 0.23; }
      if (shape === 'crown') { y = 3.2; sx = 1.9; sy = 2.4; sz = 1.8; }
      if (shape === 'bush') { y = 0.55; sx = 1.3; sy = 0.9; sz = 1; }
      if (shape === 'rock') { y = 0.35; sx = 0.85; sy = 0.6; sz = 1.1; }
      if (shape === 'post') { y = 0.75; sx = 0.16; sy = 1.5; sz = 0.16; }
      if (shape === 'rail') { y = 0.9; sx = 3.6; sy = 0.13; sz = 0.11; }
      if (shape === 'house') { y = 1.9; sx = 4.4; sy = 3.8; sz = 3.4; }
      if (shape === 'roof') { y = 4.65; sx = 3.9; sy = 1.7; sz = 3.9; dummy.rotation.y += Math.PI / 4; }
      if (shape === 'sign') { y = 1.65; sx = 1.25; sy = 0.72; sz = 0.11; }
      if (shape === 'chevron') { y = 1.65; sx = 0.16; sy = 0.44; sz = 0.15; dummy.rotation.z = prop.kind === 7 ? Math.PI / 4 : -Math.PI / 4; }
      dummy.position.set(prop.x, y * prop.scale, prop.z);
      dummy.scale.set(sx * prop.scale, sy * prop.scale, sz * prop.scale); dummy.updateMatrix();
      ref.current.setMatrixAt(count++, dummy.matrix);
    }
    ref.current.count = count; ref.current.instanceMatrix.needsUpdate = true; ref.current.computeBoundingSphere();
  }, [props, shape, dummy]);
  return <instancedMesh ref={ref} args={[undefined, undefined, 512]} castShadow={!low && ['crown', 'house'].includes(shape)} receiveShadow>
    {shape === 'patch' ? <circleGeometry args={[1, 8]} /> : shape === 'crown' || shape === 'bush' || shape === 'rock' ? <icosahedronGeometry args={[1, shape === 'crown' ? 1 : 0]} />
      : shape === 'roof' ? <coneGeometry args={[1, 1, 4]} /> : <boxGeometry args={[1, 1, 1]} />}
    <meshLambertMaterial color={color} />
  </instancedMesh>;
}
export default function Environment() {
  const ground = useRef<THREE.Mesh>(null);
  const visible = useVisibleTrack();
  const seed = useGameStore(s => s.seed);
  const low = useLowQuality();
  const props = useMemo(() => {
    const result: Prop[] = [];
    for (const segment of visible) {
      const random = segmentRandom(seed ^ 0xabc123, segment.id);
      const length = segmentLength(segment);
      for (let distance = 4; distance < length; distance += low ? 12 : 7) {
        const pose = segmentPose(segment, distance);
        for (const side of [-1, 1]) {
          const offset = side * (9 + random() * 22);
          const x = pose.x - Math.sin(pose.heading) * offset;
          const z = pose.z + Math.cos(pose.heading) * offset;
          if (visible.some(road => distanceToSegment({ x, z }, road) < 8)) continue;
          if (visible.some(road => road.type === 'arc' && Math.hypot(x - road.center.x, z - road.center.z) < 5)) continue;
          const r = random();
          const kind = r < 0.44 ? 0 : r < 0.72 ? 1 : r < 0.94 ? 2 : 3;
          if (kind === 3 && Math.abs(offset) < 23) continue;
          result.push({ x, z, scale: 0.7 + random() * 0.65, heading: pose.heading, kind });
        }
      }
      if (segment.type === 'straight' && segment.id % 4 === 0) {
        for (let distance = 3; distance < length - 3; distance += 3.5) {
          const p = segmentPose(segment, distance);
          result.push({ x: p.x - Math.sin(p.heading) * 7, z: p.z + Math.cos(p.heading) * 7, scale: 1, heading: p.heading, kind: 4 });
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
  }, [visible, seed, low]);
  const trees = useMemo(() => props.filter(p => p.kind === 0), [props]);
  const bushes = useMemo(() => props.filter(p => p.kind === 1), [props]);
  const rocks = useMemo(() => props.filter(p => p.kind === 2), [props]);
  const houses = useMemo(() => props.filter(p => p.kind === 3), [props]);
  const fences = useMemo(() => props.filter(p => p.kind === 4), [props]);
  const signs = useMemo(() => props.filter(p => p.kind === 5), [props]);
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
    <mesh ref={ground} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[900, 900]} /><meshLambertMaterial color={PALETTE.grass} /></mesh>
    <Instances props={bushes} shape="patch" color="#819451" low={low} />
    <Instances props={trees} shape="trunk" color="#80644a" low={low} />
    <Instances props={trees} shape="crown" color="#496f48" low={low} />
    <Instances props={bushes} shape="bush" color="#90a65e" low={low} />
    <Instances props={rocks} shape="rock" color="#a7ae92" low={low} />
    <Instances props={houses} shape="house" color="#e2d4a8" low={low} />
    <Instances props={houses} shape="roof" color="#a66e4f" low={low} />
    <Instances props={fences} shape="post" color="#e2d3a4" low={low} />
    <Instances props={fences} shape="rail" color="#d7c59a" low={low} />
    <Instances props={signs} shape="post" color="#8c8f72" low={low} />
    <Instances props={signs} shape="sign" color="#f2d180" low={low} />
    <Instances props={arrows} shape="chevron" color="#355047" low={low} />
  </group>;
}
