"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState, useGameStore } from '../store/gameStore';
import { PALETTE, ROAD_HALF_WIDTH, ROAD_Y } from '../store/constants';
import { getWreck } from '../crash/wreckScene';
import { useLowQuality } from '../scene/quality';
import { useGameEvents } from '../scene/useGameEvents';
import { roadClearance } from '../track/roadMath';
import type { CarPose, GameEvent } from '../store/types';
import { REAR_WHEELS, writeRearSkid } from './rearSkid';

const CAPACITY = 360;
const GRIP_MARK_SECONDS = .42;
function CrossingPath() {
  const contact = useGameStore(s => s.crashContact);
  const points = useMemo(() => {
    if (!contact) return [];
    return contact.path.flatMap((p,i,path) => {
      if (!i || i%4 > 1) return [];
      const a = path[i-1];
      return [{ x:(p.x+a.x)/2, z:(p.z+a.z)/2, angle:Math.atan2(p.z-a.z,p.x-a.x), length:Math.hypot(p.x-a.x,p.z-a.z) }];
    });
  }, [contact]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const obj = new THREE.Object3D();
    points.forEach((p,i) => {
      obj.position.set(p.x,ROAD_Y+.04,p.z); obj.rotation.y=-p.angle; obj.scale.set(p.length,1,.11); obj.updateMatrix();
      mesh.current!.setMatrixAt(i,obj.matrix);
    });
    mesh.current.count=points.length; mesh.current.instanceMatrix.needsUpdate=true;
  }, [points]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,32]} frustumCulled={false}>
    <boxGeometry args={[1,.006,1]} /><meshBasicMaterial color="#ffbf71" /></instancedMesh>;
}
export default function TireMarks() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const contact = useRef<THREE.Mesh>(null);
  const grip = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null);
  const recovered = useRef<Extract<GameEvent, { type: 'closeCall' }> | null>(null);
  const low = useLowQuality();
  const state = useRef({ run: -1, index: 0, count: 0, time: 0, pose: null as CarPose | null, wreckCount: -1, low: false });
  const marks = useMemo(() => Array.from({ length: CAPACITY }, () => ({ x: 0, z: 0, angle: 0, length: 0, width: .17, birth: -100 })), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    // Allocate instance colors before WebGPU compiles the material, even with an empty pool.
    if (mesh.current) { mesh.current.setColorAt(0, color); mesh.current.count = 0; }
  }, [color]);
  useGameEvents(event => {
    // Even a release and regrip between rendered frames opens a new stroke.
    if (event.type === 'release' || event.type === 'attach') state.current.pose = null;
    if (event.type === 'closeCall' && grip.current) {
      recovered.current = event;
      const dx = event.point.x - event.from.x, dz = event.point.z - event.from.z;
      grip.current.position.set(event.from.x + dx / 2, ROAD_Y + .034, event.from.z + dz / 2);
      grip.current.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
      grip.current.scale.set(Math.hypot(dx, dz), .20, 1);
    }
  });
  useFrame((_, delta) => {
    if (!mesh.current) return;
    const s = getGameRuntimeState(), wreck = getWreck(s.runId), p = getGameRenderPose(), last = state.current;
    if (last.run !== s.runId) {
      last.run = s.runId; last.count = 0; last.index = 0; last.pose = null; last.time = 0; last.wreckCount = -1; mesh.current.count = 0;
    }
    if (s.phase === 'paused') return;
    if (contact.current) {
      contact.current.visible = !!s.crashContact;
      if (s.crashContact) contact.current.position.set(s.crashContact.point.x, ROAD_Y+.047, s.crashContact.point.z);
    }
    if (grip.current) {
      const mark = recovered.current;
      const age = mark ? s.elapsed - mark.time : Infinity;
      grip.current.visible = mark?.runId === s.runId && s.phase === 'playing' && age < GRIP_MARK_SECONDS;
      if (grip.current.visible) {
        grip.current.material.opacity = s.settings.reducedMotion ? .88 : .88 * Math.min(1, (GRIP_MARK_SECONDS - age) / .24);
      }
    }
    if (!s.crashContact) last.time += Math.min(delta, 0.05);
    if (s.phase === 'playing' && s.swing.engaged && s.swing.slip > .16) {
      const start = last.pose;
      const length = start ? Math.hypot(p.x - start.x, p.z - start.z) : 0;
      if (!start || length > 3) last.pose = p;
      else if (length >= (low ? 0.35 : 0.16)) {
        for (const wheel of REAR_WHEELS) {
          const mark = marks[last.index % CAPACITY];
          writeRearSkid(mark, start, p, wheel, s.turnRate, s.speed);
          mark.birth = last.time;
          last.index++; last.count = Math.min(last.count + 1, CAPACITY);
        }
        last.pose = p;
      }
    } else last.pose = null;
    const skids = s.settings.reducedMotion ? undefined : wreck?.skids;
    const wreckCount = skids?.length ?? 0;
    if (wreck && last.wreckCount === wreckCount && last.low === low) return;
    last.wreckCount = wreckCount; last.low = low;
    const drivingCount = Math.min(last.count, Math.max(0, (low ? CAPACITY / 2 : CAPACITY) - wreckCount));
    for (let i = 0; i < drivingCount; i++) {
      const m = marks[(last.index - drivingCount + i) % CAPACITY], fade = Math.max(0, 1 - (last.time - m.birth) / 7);
      dummy.position.set(m.x, ROAD_Y + 0.025, m.z);
      dummy.rotation.set(-Math.PI / 2, 0, -m.angle);
      dummy.scale.set(m.length, m.width * Math.min(1, fade * 4), 1); dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
      color.setRGB(0.006 + (1 - fade) * 0.015, 0.009 + (1 - fade) * 0.018, 0.008 + (1 - fade) * 0.016);
      mesh.current.setColorAt(i, color);
    }
    for (let i = 0; i < wreckCount; i++) {
      const m = skids![i];
      dummy.position.set(m.x, ROAD_Y + .027, m.z);
      dummy.rotation.set(-Math.PI / 2, 0, -m.angle);
      dummy.scale.set(m.length, m.width, 1); dummy.updateMatrix();
      mesh.current.setMatrixAt(drivingCount + i, dummy.matrix);
      const asphalt = roadClearance(m, s.segments, s.currentSegmentIndex, ROAD_HALF_WIDTH) >= 0;
      color.setRGB(asphalt ? .008 : .067, asphalt ? .012 : .042, asphalt ? .01 : .024);
      mesh.current.setColorAt(drivingCount + i, color);
    }
    mesh.current.count = drivingCount + wreckCount;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  });
  return <><CrossingPath /><mesh ref={contact} visible={false} rotation-x={-Math.PI/2}><ringGeometry args={[.33,.53,24]} /><meshBasicMaterial color="#ff832d" /></mesh>
    <mesh ref={grip} name="CloseCallTrack" visible={false}>
      <planeGeometry args={[1, 1]} /><meshBasicMaterial color={PALETTE.cyan} transparent depthWrite={false} />
    </mesh>
    <instancedMesh ref={mesh} args={[undefined, undefined, CAPACITY]} frustumCulled={false}>
    <planeGeometry args={[1, 1]} /><meshBasicMaterial color="white" transparent opacity={0.48} depthWrite={false} />
  </instancedMesh></>;
}
