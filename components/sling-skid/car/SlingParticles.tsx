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
import { stationPosition } from '../track/stationPlacement';
import { carTether } from './carRig';
import { REAR_WHEELS } from './rearSkid';
import { getWreck } from '../crash/wreckScene';
import { clamp } from '../track/roadMath';
import { WHEELS, wheelClearances, wheelPoint } from '../track/wheelContacts';

const COUNT = 160;
const GRIT_CLEARANCE = .45;
export default function SlingParticles() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const low = useLowQuality();
  const pool = useMemo(() => Array.from({ length: COUNT }, () => ({ x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.1, gravity: 8, color: new THREE.Color() })), []);
  const cursor = useRef(0);
  const run = useRef(-1);
  const distance = useRef(0);
  const skidCursor = useRef(0);
  const random = useRef(seededRandom(817));
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const socketPosition = useMemo(() => new THREE.Vector3(), []);
  const wheelRoom = useMemo(() => [0, 0, 0, 0], []);
  useLayoutEffect(() => {
    if (mesh.current) { mesh.current.setColorAt(0, pool[0].color); mesh.current.count = 0; }
  }, [pool]);
  function reset() {
    const s = getGameRuntimeState();
    if (run.current === s.runId) return;
    run.current = s.runId; distance.current = 0; cursor.current = 0; skidCursor.current = 0;
    random.current = seededRandom(s.seed ^ 0xabc827);
    for (const p of pool) p.life = 0;
  }
  function emit(x: number, z: number, count: number, color: string, smoke = false, y = ROAD_Y + 0.22, throwX = 0, throwZ = 0) {
    const s = getGameRuntimeState();
    for (let i = 0; i < count; i++) {
      const p = pool[cursor.current++ % (low ? COUNT / 2 : COUNT)];
      const r = random.current;
      p.x = x + (r() - 0.5) * 0.5; p.y = y; p.z = z + (r() - 0.5) * 0.5;
      p.vx = (r() - 0.5) * (smoke ? 1.4 : 6) - Math.cos(s.heading) * (smoke ? 0.6 : 1.2) + throwX;
      p.vz = (r() - 0.5) * (smoke ? 1.4 : 6) - Math.sin(s.heading) * (smoke ? 0.6 : 1.2) + throwZ;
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
      emit(socketPosition.x, socketPosition.z, Math.ceil((event.type === 'attach' ? event.recovery ? 12 : 8 : 4) * n),
        event.type === 'attach' ? PALETTE.orange : PALETTE.cream, false, socketPosition.y);
    }
    if (event.type === 'attach') {
      const arc = s.segments.find(segment => segment.id === event.turnId);
      if (arc?.type === 'arc') {
        const position = stationPosition(arc);
        socketPosition.set(position.x, ANCHOR_SOCKET[1], position.z);
        getStationSocket(arc.id)?.getWorldPosition(socketPosition);
        emit(socketPosition.x, socketPosition.z, Math.ceil(5 * n), PALETTE.cream, false, socketPosition.y);
      }
    }
    if (event.type === 'overdrive' && !s.settings.reducedMotion) {
      emit(event.x, event.z, Math.ceil(24 * n), '#ffca79');
      emit(event.x, event.z, Math.ceil(12 * n), PALETTE.cyan);
    }
    if (event.type === 'burst') emit(event.x, event.z, Math.ceil((event.linked ? 24 : 16 + 6 * (event.precision ?? 0)) * n),
      event.linked ? '#9effdc' : PALETTE.cyan);
    if (event.type === 'goldLine') emit(event.x, event.z, Math.ceil(14 * n), '#ffcf76');
    if (s.phase === 'playing' && !s.settings.reducedMotion && event.type === 'closeCall') {
      emit(event.point.x, event.point.z, Math.ceil(4 * n), PALETTE.cyan, false, ROAD_Y + .05);
    }
    if (s.phase === 'playing' && !s.settings.reducedMotion &&
        (event.type === 'carry' || event.type === 'burst') && event.recovered) {
      const cos = Math.cos(s.heading), sin = Math.sin(s.heading);
      for (const wheel of REAR_WHEELS) {
        const point = wheelPoint(event.x, event.z, cos, sin, wheel);
        emit(point.x, point.z, Math.ceil(2 * n), PALETTE.cyan, false, ROAD_Y + .05);
      }
    }
    if (event.type === 'start') emit(event.x - 1, event.z, Math.ceil(8 * n), '#cfc59a', true);
    if (event.type === 'crash' && !s.settings.reducedMotion) {
      const contact = s.crashContact, point = contact?.point ?? event;
      const load = clamp(Math.abs(contact?.lateralSpeed ?? 0) / 11, 0, 1);
      const push = (contact?.side ?? 0) * (1.4 + load * 2.4);
      const dx = (contact?.velocity.x ?? 0) * .13 - Math.sin(s.heading) * push;
      const dz = (contact?.velocity.z ?? 0) * .13 + Math.cos(s.heading) * push;
      emit(point.x, point.z, Math.ceil((8 + load * 12) * n), '#cfc59a', true, ROAD_Y + .04, dx * .55, dz * .55);
      emit(point.x, point.z, Math.ceil((3 + load * 8) * n), '#aa946b', false, ROAD_Y + .04, dx, dz);
    }
  });
  useFrame((_, delta) => {
    reset();
    if (!mesh.current) return;
    const s = getGameRuntimeState();
    if (s.phase === 'paused') return;
    const dt = Math.min(delta, 0.05);
    const nearVerge = s.edgeWarning > .6;
    if (s.phase === 'playing' && !s.settings.reducedMotion && (s.swing.slip > .3 || nearVerge)) {
      if (s.distance - distance.current > (low ? 1.2 : 0.55)) {
        const cos = Math.cos(s.heading), sin = Math.sin(s.heading);
        const skimming = nearVerge &&
          wheelClearances(s.carX, s.carZ, s.heading, s.segments, s.currentSegmentIndex, wheelRoom) < GRIT_CLEARANCE;
        if (skimming) {
          for (let i = 0; i < wheelRoom.length; i++) {
            if (wheelRoom[i] < 0 || wheelRoom[i] >= GRIT_CLEARANCE) continue;
            const point = wheelPoint(s.carX, s.carZ, cos, sin, WHEELS[i]);
            emit(point.x, point.z, 1, '#beb79c', true, ROAD_Y + .04);
          }
        } else if (s.swing.slip > .3) {
          for (const wheel of REAR_WHEELS) {
            const point = wheelPoint(s.carX, s.carZ, cos, sin, wheel);
            emit(point.x, point.z, 1, '#bcc1ab', true);
          }
        }
        distance.current = s.distance;
      }
    } else distance.current = s.distance;
    const skids = getWreck(s.runId)?.skids;
    if (skids && !s.settings.reducedMotion) {
      for (let i = skidCursor.current; i < skids.length; i++) {
        if (i % (low ? 9 : 5) !== 0) continue;
        const mark = skids[i];
        emit(mark.x, mark.z, 1, '#bda879', true, ROAD_Y + .035, Math.cos(mark.angle) * .7, Math.sin(mark.angle) * .7);
      }
      skidCursor.current = skids.length;
    }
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
