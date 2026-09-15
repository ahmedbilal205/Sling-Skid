"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { ROAD_Y, WHEEL_HALF_BASE, WHEEL_HALF_TRACK } from '../store/constants';
import { useLowQuality } from '../scene/quality';

const CAPACITY = 360;
export default function TireMarks() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const low = useLowQuality();
  const state = useRef({ run: -1, index: 0, count: 0, time: 0, x: 0, z: 0, valid: false });
  const marks = useMemo(() => Array.from({ length: CAPACITY }, () => ({ x: 0, z: 0, angle: 0, length: 0, birth: -100 })), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    // Allocate instance colors before WebGPU compiles the material, even with an empty pool.
    if (mesh.current) { mesh.current.setColorAt(0, color); mesh.current.count = 0; }
  }, [color]);
  useFrame((_, delta) => {
    if (!mesh.current) return;
    const s = getGameRuntimeState(), p = getGameRenderPose(), last = state.current;
    if (last.run !== s.runId) { last.run = s.runId; last.count = 0; last.index = 0; last.valid = false; last.time = 0; mesh.current.count = 0; }
    if (s.phase === 'paused') return;
    last.time += Math.min(delta, 0.05);
    const x = p.x - Math.cos(p.heading) * WHEEL_HALF_BASE;
    const z = p.z - Math.sin(p.heading) * WHEEL_HALF_BASE;
    if (s.phase === 'playing' && s.activeArcIndex >= 0 && s.swing.slip > 0.16) {
      const length = Math.hypot(x - last.x, z - last.z);
      if (!last.valid || length > 3) { last.x = x; last.z = z; last.valid = true; }
      else if (length >= (low ? 0.35 : 0.16)) {
        const angle = Math.atan2(z - last.z, x - last.x);
        for (const side of [-1, 1]) {
          const mark = marks[last.index % (low ? CAPACITY / 2 : CAPACITY)];
          mark.x = (x + last.x) / 2 - Math.sin(p.heading) * WHEEL_HALF_TRACK * side;
          mark.z = (z + last.z) / 2 + Math.cos(p.heading) * WHEEL_HALF_TRACK * side;
          mark.angle = angle; mark.length = length + 0.045; mark.birth = last.time;
          last.index++; last.count = Math.min(last.count + 1, low ? CAPACITY / 2 : CAPACITY);
        }
        last.x = x; last.z = z;
      }
    } else last.valid = false;
    for (let i = 0; i < last.count; i++) {
      const m = marks[i], fade = Math.max(0, 1 - (last.time - m.birth) / 7);
      dummy.position.set(m.x, ROAD_Y + 0.025, m.z);
      dummy.rotation.set(-Math.PI / 2, 0, -m.angle);
      dummy.scale.set(m.length, 0.17 * Math.min(1, fade * 4), 1); dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
      color.setRGB(0.006 + (1 - fade) * 0.015, 0.009 + (1 - fade) * 0.018, 0.008 + (1 - fade) * 0.016);
      mesh.current.setColorAt(i, color);
    }
    mesh.current.count = last.count;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, CAPACITY]} frustumCulled={false}>
    <planeGeometry args={[1, 1]} /><meshBasicMaterial color="white" transparent opacity={0.48} depthWrite={false} />
  </instancedMesh>;
}
