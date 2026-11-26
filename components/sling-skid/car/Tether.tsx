/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { CHARGE_SECONDS, ROAD_Y } from '../store/constants';
import { useProfileStore } from '../profile/profileStore';
import { usePresentationStore } from '../scene/presentationStore';
import { useGameEvents } from '../scene/useGameEvents';
import { ANCHOR_SOCKET, getStationSocket, stationVisuals } from '../track/anchorRig';
import { queuedAnchor } from '../track/roadMath';
import { stationPosition } from '../track/stationPlacement';
import { playMechanicalCue } from '../audio/gameAudio';
import { carTether } from './carRig';
import { createTowCable, updateTowCable, type CablePose } from './towCable';

type Retraction = {
  turnId: number; age: number; startLength: number; duration: number;
  energy: number; clack: number; aligned?: true; payoff?: CablePose['payoff'];
};

function initialAnimation(run: number) {
  return { run, extension: 0, retract: null as Retraction | null, time: 0, attachTime: -99, tension: 0 };
}

export default function Tether() {
  const mesh = useRef<THREE.Mesh>(null), claspParent = useRef<THREE.Group>(null);
  const cable = useMemo(() => createTowCable(), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), []);
  const vectors = useMemo(() => ({ start: new THREE.Vector3(), end: new THREE.Vector3(), aim: new THREE.Vector3(),
    camera: new THREE.Vector3(), up: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, 1) }), []);
  const anim = useRef(initialAnimation(-1));
  useEffect(() => () => { cable.geometry.dispose(); material.dispose(); }, [cable, material]);
  useGameEvents(event => {
    if (event.runId !== anim.current.run) anim.current = initialAnimation(event.runId);
    const a = anim.current;
    if (event.type === 'attach') {
      // On a recovery the same line catches again and instantly takes load.
      a.extension = event.recovery ? 1 : Math.max(a.extension, .04);
      a.retract = null;
      a.attachTime = a.time;
    }
    if (event.type === 'release' || event.type === 'crash') {
      const deliberate = event.type === 'release' && !event.canceled;
      const snap = deliberate && event.charged;
      a.retract = { turnId: snap ? event.turnId : -1, age: 0, startLength: a.extension,
        duration: snap ? .29 : deliberate ? .17 : .12, energy: snap ? 1 : deliberate ? event.tension * .35 : 0,
        clack: snap ? .8 : 0, aligned: deliberate ? event.aligned : undefined };
    }
    if (event.type === 'turn' && event.result.slingshot && a.retract?.turnId === event.result.turnId) {
      a.retract.payoff = event.result.overdrive ? 'overdrive' : 'launch';
      if (event.result.overdriveExtended) a.retract.clack = .95;
      else if (event.result.linkedLaunch) a.retract.clack = .85;
    }
  });
  useFrame(({ camera, size }, delta) => {
    if (!mesh.current || !claspParent.current) return;
    const s = getGameRuntimeState(), p = getGameRenderPose();
    if (anim.current.run !== s.runId) anim.current = initialAnimation(s.runId);
    const a = anim.current;
    const clasp = stationVisuals.clasp;
    if (clasp && clasp.parent !== claspParent.current) claspParent.current.add(clasp);
    if (s.phase === 'paused') {
      if (clasp && !mesh.current.visible) clasp.visible = false;
      return;
    }
    const dt = Math.min(delta, 0.05); a.time += dt;
    const arc = s.segments[s.swing.anchorIndex];
    const preview = s.phase === 'menu' && usePresentationStore.getState().garageOpen;
    let release = 0;
    if (preview) {
      a.extension = 1; a.tension = .14; a.retract = null;
      vectors.end.set(p.x-Math.cos(p.heading)*3.7-Math.sin(p.heading)*1.6, ROAD_Y+.12,
        p.z-Math.sin(p.heading)*3.7+Math.cos(p.heading)*1.6);
    } else if (s.swing.engaged && arc?.type === 'arc') {
      a.extension = Math.min(1, a.extension + dt * 12); a.retract = null; a.tension = s.swing.tension;
      const socket = getStationSocket(arc.id);
      if (socket) socket.getWorldPosition(vectors.end);
      else {
        const position = stationPosition(arc);
        const dx = p.x - position.x, dz = p.z - position.z, distance = Math.hypot(dx, dz) || 1;
        vectors.end.set(position.x + dx / distance * ANCHOR_SOCKET[2], ANCHOR_SOCKET[1], position.z + dz / distance * ANCHOR_SOCKET[2]);
      }
    } else if (a.retract) {
      const retract = a.retract;
      retract.age += dt;
      release = Math.min(1, retract.age / retract.duration);
      a.extension = retract.startLength * (1 - release * (.38 + .62 * release));
      a.tension *= Math.exp(-dt * 12);
      if (release >= 1) {
        if (retract.clack && s.phase === 'playing') playMechanicalCue('clasp', retract.clack);
        a.retract = null;
      }
    } else {
      a.extension = 0;
    }
    mesh.current.visible = a.extension > 0.02 && (s.phase !== 'menu' || preview);
    const staged = clasp && !mesh.current.visible && !a.retract ? queuedAnchor(s) : undefined;
    if (clasp) clasp.visible = mesh.current.visible || staged !== undefined;
    if (!mesh.current.visible && !staged) return;
    vectors.start.set(p.x - Math.cos(p.heading) * 1.38, ROAD_Y + 0.976, p.z - Math.sin(p.heading) * 1.38);
    carTether.socket?.getWorldPosition(vectors.start);
    if (staged && clasp) {
      // The clasp lines up at the roof socket while the cable is still stowed.
      const position = stationPosition(staged);
      const dx = position.x - vectors.start.x, dz = position.z - vectors.start.z;
      vectors.aim.set(dx, Math.hypot(dx, dz) * .28, dz).normalize();
      clasp.position.copy(vectors.start).addScaledVector(vectors.aim, .24);
      clasp.position.y += .10;
      clasp.quaternion.setFromUnitVectors(vectors.forward, vectors.aim);
      return;
    }
    camera.getWorldPosition(vectors.camera); vectors.up.copy(camera.up).transformDirection(camera.matrixWorld);
    const fov = (camera as THREE.PerspectiveCamera).fov || 42;
    updateTowCable(cable, {
      start: vectors.start, end: vectors.end, camera: vectors.camera, cameraUp: vectors.up,
      viewScale: Math.tan(THREE.MathUtils.degToRad(fov / 2)) * 2.8 / Math.max(size.height, 1),
      extension: a.extension, tension: a.tension, time: a.time,
      release, releaseEnergy: a.retract?.energy, payoff: a.retract?.payoff,
      attachAge: a.time - a.attachTime, reducedMotion: s.settings.reducedMotion,
      style: useProfileStore.getState().profile.cableStyle,
      signal: a.retract ? a.retract.aligned ? 'ready' : a.retract.energy === 1 ? 'charged' : 'neutral'
        : s.swing.releaseReady ? 'ready' : s.swing.chargedTime >= CHARGE_SECONDS ? 'charged' : 'neutral',
    });
    if (clasp) { clasp.position.copy(cable.tip); clasp.quaternion.setFromUnitVectors(vectors.forward, cable.tangent); }
  });
  return <group dispose={null}>
    <mesh ref={mesh} name="Tow cable" geometry={cable.geometry} material={material} frustumCulled={false} visible={false} />
    <group ref={claspParent} />
  </group>;
}
