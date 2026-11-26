/* eslint-disable react/no-unknown-property */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { CHARGE_SECONDS, PALETTE, RELEASE_WINDOW_START, ROAD_HALF_WIDTH, ROAD_Y } from '../store/constants';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import type { CarPose, TrackSegment } from '../store/types';
import { sampleRoad, segmentLength, segmentPose } from './roadMath';
import { useVisibleTrack } from './useVisibleTrack';
import { createRoadBand, updateRoadBand } from './roadGeometry';

import AnchorBearing from './AnchorBearing';
import BendRecordLine from './BendRecordLine';
import DrivingMarks from './DrivingMarks';
import { roadGrain } from './surfaces';

function Band({ points, width, offset = 0, y, color, textured = false }: {
  points: CarPose[]; width: number; offset?: number; y: number; color: string; textured?: boolean;
}) {
  const geometry = useMemo(() => createRoadBand(), []);
  const map = useMemo(() => textured ? roadGrain(color === PALETTE.shoulder) : null,[textured,color]);
  useEffect(() => () => map?.dispose(), [map]);
  useLayoutEffect(() => updateRoadBand(geometry, points, offset, width, y, textured), [geometry, points, offset, width, y, textured]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow><meshLambertMaterial color={color} map={map} vertexColors /></mesh>;
}
function Dashes({ segments }: { segments: TrackSegment[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    if (!ref.current) return;
    let count = 0;
    for (const segment of segments) {
      const length = segmentLength(segment);
      for (let s = Math.ceil(segment.startS / 7) * 7; s < segment.startS + length && count < 256; s += 7) {
        const local = s - segment.startS;
        const size = Math.min(2.6, length - local);
        const p = segmentPose(segment, local + size / 2);
        dummy.position.set(p.x, ROAD_Y + 0.012, p.z);
        dummy.rotation.set(0, -p.heading, 0); dummy.scale.set(size, 1, 1); dummy.updateMatrix();
        ref.current.setMatrixAt(count++, dummy.matrix);
      }
    }
    ref.current.count = count; ref.current.instanceMatrix.needsUpdate = true; ref.current.computeBoundingSphere();
  }, [segments, dummy]);
  return <instancedMesh ref={ref} args={[undefined, undefined, 256]}>
    <boxGeometry args={[1, 0.009, 0.1]} /><meshBasicMaterial color="#e5cc86" />
  </instancedMesh>;
}
function ExitCue() {
  const segment = useGameStore(s => s.segments[s.activeArcIndex >= 0 ? s.activeArcIndex : s.nextArcIndex]);
  const ref = useRef<THREE.Mesh>(null);
  const alignment = useRef<THREE.Group>(null);
  const geometry = useMemo(() => createRoadBand(12), []);
  useLayoutEffect(() => {
    if (segment?.type !== 'arc') { updateRoadBand(geometry, [], 0, 0, 0); return; }
    const length = segmentLength(segment);
    const points = Array.from({ length: 12 }, (_, i) => segmentPose(segment,
      length * (RELEASE_WINDOW_START + (1 - RELEASE_WINDOW_START) * i / 11)));
    updateRoadBand(geometry, points, -segment.direction * (ROAD_HALF_WIDTH - 0.38), 0.32, ROAD_Y + 0.016);
  }, [geometry, segment]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (!ref.current) return;
    const s = getGameRuntimeState();
    if (alignment.current) {
      const arc = s.segments[s.swing.anchorIndex];
      alignment.current.visible = s.swing.releaseReady && arc?.type === 'arc' && s.phase === 'playing';
      if (alignment.current.visible && arc.type === 'arc') {
        const exit = segmentPose(arc,segmentLength(arc));
        alignment.current.position.set(exit.x, ROAD_Y+.04, exit.z); alignment.current.rotation.y=-exit.heading;
      }
    }
    const mat = ref.current.material as THREE.MeshBasicMaterial;
    const charged = s.swing.chargedTime >= CHARGE_SECONDS;
    mat.color.set(s.swing.releaseReady ? PALETTE.cyan : charged ? '#eab451' : '#d0cfad');
    mat.opacity = s.swing.releaseReady && charged ? 0.95 : 0.42;
  });
  return <><mesh ref={ref} geometry={geometry} visible={segment?.type === 'arc'}><meshBasicMaterial color={PALETTE.cyan} transparent opacity={0.45} depthWrite={false} /></mesh>
    <group ref={alignment} visible={false}>{[-1,1].map(side => <mesh key={side} position={[-.34,0,side*.28]} rotation-y={side*.65}>
      <boxGeometry args={[.92,.018,.17]} /><meshBasicMaterial color={PALETTE.cyan} /></mesh>)}</group></>;
}
export default function TrackMesh() {
  const visible = useVisibleTrack();
  const points = useMemo(() => {
    const road = visible.flatMap((segment, i) => sampleRoad(segment, 1.6).slice(i === 0 ? 0 : 1));
    if (visible[0]?.id === 0) {
      const p = road[0];
      road.unshift(...[-24, -16, -8].map(distance => ({ x: p.x + Math.cos(p.heading) * distance,
        z: p.z + Math.sin(p.heading) * distance, heading: p.heading })));
    }
    return road;
  }, [visible]);
  return <group>
    <Band points={points} width={ROAD_HALF_WIDTH * 2 + 2.8} y={ROAD_Y - 0.026} color={PALETTE.shoulder} textured />
    <Band points={points} width={ROAD_HALF_WIDTH * 2} y={ROAD_Y} color={PALETTE.asphalt} textured />
    <Band points={points} width={0.13} offset={ROAD_HALF_WIDTH - 0.07} y={ROAD_Y + 0.009} color={PALETTE.cream} />
    <Band points={points} width={0.13} offset={-ROAD_HALF_WIDTH + 0.07} y={ROAD_Y + 0.009} color={PALETTE.cream} />
    <Dashes segments={visible} />
    <DrivingMarks /><BendRecordLine /><ExitCue /><AnchorBearing />
  </group>;
}
