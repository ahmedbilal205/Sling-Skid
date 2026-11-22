/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { CHARGE_SECONDS, ROAD_Y } from '../store/constants';
import { useProfileStore } from '../profile/profileStore';
import { useGameEvents } from '../scene/useGameEvents';
import { ANCHOR_SOCKET, getStationSocket, stationVisuals } from '../track/anchorRig';
import { carTether } from './carRig';
import { createTowCable, updateTowCable } from './towCable';

export default function Tether() {
  const mesh = useRef<THREE.Mesh>(null), claspParent = useRef<THREE.Group>(null);
  const cable = useMemo(() => createTowCable(), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), []);
  const vectors = useMemo(() => ({ start: new THREE.Vector3(), end: new THREE.Vector3(), camera: new THREE.Vector3(), up: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, 1) }), []);
  const anim = useRef({ run: -1, extension: 0, releasing: false, time: 0, attachTime: -99, tension: 0 });
  useEffect(() => () => { cable.geometry.dispose(); material.dispose(); }, [cable, material]);
  useGameEvents(event => {
    const a = anim.current;
    if (event.type === 'start') { a.run = event.runId; a.extension = 0; a.releasing = false; a.time = 0; a.attachTime = -99; a.tension = 0; }
    if (event.type === 'attach') { a.extension = Math.max(a.extension, 0.04); a.releasing = false; a.attachTime = a.time; }
    if (event.type === 'release' || event.type === 'crash') a.releasing = true;
  });
  useFrame(({ camera, size }, delta) => {
    if (!mesh.current || !claspParent.current) return;
    const s = getGameRuntimeState(), p = getGameRenderPose(), a = anim.current;
    const clasp = stationVisuals.clasp;
    if (clasp && clasp.parent !== claspParent.current) claspParent.current.add(clasp);
    if (a.run !== s.runId) { a.run = s.runId; a.extension = 0; a.releasing = false; a.time = 0; a.attachTime = -99; a.tension = 0; }
    if (s.phase === 'paused') return;
    const dt = Math.min(delta, 0.05); a.time += dt;
    const arc = s.segments[s.swing.anchorIndex];
    if (s.swing.engaged && arc?.type === 'arc') {
      a.extension = Math.min(1, a.extension + dt * 12); a.releasing = false; a.tension = s.swing.tension;
      const socket = getStationSocket(arc.id);
      if (socket) socket.getWorldPosition(vectors.end);
      else {
        const dx = p.x - arc.center.x, dz = p.z - arc.center.z, distance = Math.hypot(dx, dz) || 1;
        vectors.end.set(arc.center.x + dx / distance * ANCHOR_SOCKET[2], ANCHOR_SOCKET[1], arc.center.z + dz / distance * ANCHOR_SOCKET[2]);
      }
    } else { a.extension = Math.max(0, a.extension - dt * 5); a.tension *= Math.exp(-dt * 12); }
    mesh.current.visible = a.extension > 0.02 && s.phase !== 'menu';
    if (clasp) clasp.visible = mesh.current.visible;
    if (!mesh.current.visible) return;
    vectors.start.set(p.x - Math.cos(p.heading) * 1.38, ROAD_Y + 0.976, p.z - Math.sin(p.heading) * 1.38);
    carTether.socket?.getWorldPosition(vectors.start);
    camera.getWorldPosition(vectors.camera); vectors.up.copy(camera.up).transformDirection(camera.matrixWorld);
    const fov = (camera as THREE.PerspectiveCamera).fov || 42;
    updateTowCable(cable, {
      start: vectors.start, end: vectors.end, camera: vectors.camera, cameraUp: vectors.up,
      viewScale: Math.tan(THREE.MathUtils.degToRad(fov / 2)) * 2.8 / Math.max(size.height, 1),
      extension: a.extension, tension: a.tension, time: a.time,
      release: a.releasing ? 1 - a.extension : 0, attachAge: a.time - a.attachTime, reducedMotion: s.settings.reducedMotion,
      style: useProfileStore.getState().profile.cableStyle,
      signal: s.swing.chargedTime >= CHARGE_SECONDS ? s.swing.releaseReady || s.burstRemaining > 0 ? 'ready' : 'charged' : 'neutral',
    });
    if (clasp) { clasp.position.copy(cable.tip); clasp.quaternion.setFromUnitVectors(vectors.forward, cable.tangent); }
  });
  return <group dispose={null}>
    <mesh ref={mesh} geometry={cable.geometry} material={material} frustumCulled={false} visible={false} />
    <group ref={claspParent} />
  </group>;
}
