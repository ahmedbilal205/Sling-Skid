/* eslint-disable react/no-unknown-property */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { PALETTE, ROAD_Y } from '../store/constants';
import { clamp } from '../track/roadMath';

import { wheelClearances } from '../track/wheelContacts';
/** A short, literal preview of released momentum. This never applies steering. */
export default function ExitGuide() {
  const clearances = useRef([0,0,0,0]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    if (!mesh.current) return;
    const s = getGameRuntimeState();
    if (s.phase === 'paused') return;
    mesh.current.visible = s.phase === 'playing' && s.activeArcIndex >= 0 && s.swing.cornerProgress >= 0.55;
    if (!mesh.current.visible) return;
    const p = getGameRenderPose();
    const length = clamp(s.speed * 0.75, 10, 20);
    for (let i = 0; i < 7; i++) {
      const distance = 2.2 + length * i / 7;
      const x = p.x + Math.cos(p.heading) * distance, z = p.z + Math.sin(p.heading) * distance;
      const safe = wheelClearances(x,z,p.heading,s.segments,s.currentSegmentIndex,clearances.current) >= 0;
      dummy.position.set(x, ROAD_Y + 0.038, z); dummy.rotation.set(0, -p.heading, 0);
      dummy.updateMatrix(); mesh.current.setMatrixAt(i, dummy.matrix);
      color.set(!safe ? PALETTE.orange : s.swing.releaseReady ? PALETTE.cyan : PALETTE.cream);
      mesh.current.setColorAt(i, color);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, 7]} frustumCulled={false} visible={false}>
    <boxGeometry args={[0.95, 0.012, 0.13]} /><meshBasicMaterial color="white" transparent opacity={0.72} depthWrite={false} />
  </instancedMesh>;
}
