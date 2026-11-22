"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRuntimeState } from '../store/gameStore';
import { seededRandom } from '../store/random';
import { PALETTE, ROAD_Y } from '../store/constants';
import { useGameEvents } from '../scene/useGameEvents';
import { useLowQuality } from '../scene/quality';
import { ANCHOR_SOCKET, getStationSocket } from '../track/anchorRig';
import { carTether } from './carRig';

const COUNT = 160;
export default function SlingParticles() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const low = useLowQuality();
  const pool = useMemo(() => Array.from({ length: COUNT }, () => ({ x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.1, gravity: 8, color: new THREE.Color() })), []);
  const cursor = useRef(0);
  const run = useRef(-1);
  const distance = useRef(0);
  const random = useRef(seededRandom(817));
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const socketPosition = useMemo(() => new THREE.Vector3(), []);
  useLayoutEffect(() => {
    if (mesh.current) { mesh.current.setColorAt(0, pool[0].color); mesh.current.count = 0; }
  }, [pool]);
  function reset() {
    const s = getGameRuntimeState();
    if (run.current === s.runId) return;
    run.current = s.runId; distance.current = 0; cursor.current = 0;
    random.current = seededRandom(s.seed ^ 0xabc827);
    for (const p of pool) p.life = 0;
  }
  function emit(x: number, z: number, count: number, color: string, smoke = false, y = ROAD_Y + 0.22) {
    const s = getGameRuntimeState();
    for (let i = 0; i < count; i++) {
      const p = pool[cursor.current++ % (low ? COUNT / 2 : COUNT)];
      const r = random.current;
      p.x = x + (r() - 0.5) * 0.5; p.y = y; p.z = z + (r() - 0.5) * 0.5;
      p.vx = (r() - 0.5) * (smoke ? 1.4 : 6) - Math.cos(s.heading) * (smoke ? 0.6 : 1.2);
      p.vz = (r() - 0.5) * (smoke ? 1.4 : 6) - Math.sin(s.heading) * (smoke ? 0.6 : 1.2);
      p.vy = smoke ? 0.4 + r() : 1.5 + r() * 3;
      p.maxLife = smoke ? 0.6 + r() * 0.45 : 0.4 + r() * 0.35;
      p.life = p.maxLife; p.size = smoke ? 0.15 + r() * 0.14 : 0.045 + r() * 0.08;
      p.gravity = smoke ? -0.15 : 8;
      p.color.set(color);
    }
  }
  useGameEvents(event => {
    reset();
    const s = getGameRuntimeState();
    if (s.phase === 'paused') return;
    const n = low || s.settings.reducedMotion ? 0.5 : 1;
    if (event.type === 'attach' || event.type === 'release') {
      socketPosition.set(event.x, ROAD_Y + 0.976, event.z);
      carTether.socket?.getWorldPosition(socketPosition);
      emit(socketPosition.x, socketPosition.z, Math.ceil((event.type === 'attach' ? 8 : 4) * n),
        event.type === 'attach' ? PALETTE.orange : PALETTE.cream, false, socketPosition.y);
    }
    if (event.type === 'attach') {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.type === 'arc') {
        socketPosition.set(arc.center.x, ANCHOR_SOCKET[1], arc.center.z);
        getStationSocket(arc.id)?.getWorldPosition(socketPosition);
        emit(socketPosition.x, socketPosition.z, Math.ceil(5 * n), PALETTE.cream, false, socketPosition.y);
      }
    }
    if (event.type === 'burst') emit(event.x, event.z, Math.ceil(16 * n), PALETTE.cyan);
    if (event.type === 'closeCall') emit(event.x, event.z, Math.ceil(5 * n), PALETTE.cream);
    if (event.type === 'start') emit(event.x - 1, event.z, Math.ceil(8 * n), '#cfc59a', true);
    if (event.type === 'crash') {
      emit(event.x, event.z, Math.ceil(24 * n), '#cfc59a', true);
      emit(event.x, event.z, Math.ceil(12 * n), '#50615a');
    }
  });
  useFrame((_, delta) => {
    reset();
    if (!mesh.current) return;
    const s = getGameRuntimeState();
    if (s.phase === 'paused') return;
    const dt = Math.min(delta, 0.05);
    if (s.phase === 'playing' && (s.swing.slip > 0.3 || s.edgeWarning > 0.1)) {
      if (s.distance - distance.current > (low ? 1.2 : 0.55)) {
        for (const side of [-0.7, 0.7]) emit(s.carX - Math.cos(s.heading) - Math.sin(s.heading) * side,
          s.carZ - Math.sin(s.heading) + Math.cos(s.heading) * side, 1, s.edgeWarning > 0.1 ? '#c8b789' : '#bcc1ab', true);
        distance.current = s.distance;
      }
    } else distance.current = s.distance;
    let count = 0;
    for (const p of pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt; p.x += p.vx * dt; p.y = Math.max(ROAD_Y + 0.03, p.y + p.vy * dt); p.z += p.vz * dt;
      const age = 1 - p.life / p.maxLife;
      const size = p.size * (p.gravity < 0 ? (1 + age * 2.2) * (1 - age) : 1 - age);
      dummy.position.set(p.x, p.y, p.z); dummy.scale.setScalar(size); dummy.rotation.set(age * 2, age * 3, 0); dummy.updateMatrix();
      mesh.current.setMatrixAt(count, dummy.matrix); mesh.current.setColorAt(count, p.color); count++;
    }
    mesh.current.count = count; mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false}>
    <icosahedronGeometry args={[1, 0]} /><meshBasicMaterial color="white" transparent opacity={0.68} depthWrite={false} />
  </instancedMesh>;
}
