"use no memo"; // Three's mutable frame objects retain their manually managed lifetimes.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState, getParkedDust } from '../store/gameStore';
import { CAR_Y, WHEEL_HALF_BASE } from '../store/constants';
import { clamp } from '../track/roadMath';
import { useGameEvents } from '../scene/useGameEvents';

import { bindCarRig, carTether, disposeCarAsset, type CarRig } from './carRig';
import { loadCarAsset } from './loadCarAsset';
import { usePresentationStore } from '../scene/presentationStore';
import { useProfileStore } from '../profile/profileStore';
import { getWreck } from '../crash/wreckScene';
import { applyCarAccent } from './carCosmetics';
import { BodyRoll } from './bodyRoll';

/** Local +Z is the front. Only the outer group follows physics; all squash/drift is visual. */
export default function Car() {
  const root = useRef<THREE.Group>(null);
  const [rig, setRig] = useState<CarRig | null>(null);
  const centerOffset = useMemo(() => new THREE.Vector3(),[]);
  const wheelAngle = useRef(0);
  const dust = useRef<THREE.Group>(null);
  const impulse = useRef(0);
  const [bodyRoll] = useState(() => new BodyRoll());
  const visualYaw = useRef(0);
  const run = useRef(-1);
  const time = useRef(0);
  const accent = useProfileStore(s => s.profile.vehicleAccent);
  useEffect(() => { if (rig) applyCarAccent(rig.scene, accent); }, [rig, accent]);
  useEffect(() => {
    let cancelled = false;
    let owned: THREE.Group | null = null;
    usePresentationStore.getState().setCarStatus('loading');
    loadCarAsset().then(scene => {
      if (cancelled) { disposeCarAsset(scene); return; }
      owned = scene;
      const loaded = bindCarRig(scene);
      setRig(loaded);
      carTether.socket = loaded.socket;
    }).catch(error => {
      if (owned) { disposeCarAsset(owned); owned = null; }
      if (!cancelled) {
        console.error('[Sling Skid] Car asset failed', error);
        usePresentationStore.getState().setCarStatus('error');
      }
    });
    return () => {
      cancelled = true;
      if (owned) {
        if (carTether.socket === owned.getObjectByName('TetherSocket')) carTether.socket = null;
        disposeCarAsset(owned);
      }
      usePresentationStore.getState().setCarStatus('loading');
    };
  }, []);
  useGameEvents(event => {
    if (event.type === 'attach') {
      impulse.current = event.recovery ? .105 : .06;
      const s = getGameRuntimeState();
      const arc = s.segments[s.swing.anchorIndex];
      if (event.carryLoad && s.swing.engaged && s.phase === 'playing' && !s.settings.reducedMotion &&
          s.elapsed - event.time <= .16 && arc?.type === 'arc' && arc.id === event.turnId) {
        impulse.current += .085 * event.carryLoad;
        bodyRoll.takeLoad(arc.direction, event.carryLoad);
      }
    }
    if (event.type === 'release' && !event.canceled) impulse.current = event.kick ? -.115 : event.aligned ? -.095 : -.035;
    if (event.type === 'closeCall') {
      const s = getGameRuntimeState();
      if (s.phase === 'playing' && !s.settings.reducedMotion && s.elapsed - event.time <= .16) bodyRoll.recover(event.side);
    }
    if (event.type === 'carry' && event.recovered && Math.abs(impulse.current) < .05) impulse.current = .038;
    if (event.type === 'overdrive') impulse.current = -.19;
    if (event.type === 'goldLine') impulse.current = -.105;
    if (event.type === 'burst') impulse.current = event.linked || event.recovered || event.comeback ? -.16 : -.13 - .025 * (event.precision ?? 0);
    if (event.type === 'start') impulse.current = -.09;
  });
  useFrame((_, delta) => {
    const s = getGameRuntimeState();
    const pose = getGameRenderPose();
    const dt = Math.min(delta, 0.05);
    if (run.current !== s.runId) {
      run.current = s.runId; visualYaw.current = 0; impulse.current = -0.06; wheelAngle.current = 0;
      bodyRoll.reset();
      rig?.wheels.forEach(wheel => { wheel.steer.rotation.y = 0; wheel.spin.rotation.x = 0; });
    }
    if (s.phase !== 'paused') time.current += dt;
    if (!root.current || !rig) return;
    if (usePresentationStore.getState().carStatus !== 'ready') usePresentationStore.getState().setCarStatus('ready');
    if (dust.current) {
      const side = getParkedDust();
      dust.current.visible = s.phase === 'menu' && side !== 0;
      dust.current.position.x = -side*.86;
    }
    const wreck = getWreck(s.runId);
    root.current.position.set(wreck?.x ?? pose.x, CAR_Y + (wreck ? wreck.y - .56 : 0), wreck?.z ?? pose.z);
    root.current.rotation.set(wreck?.pitch ?? 0, Math.PI / 2 - (wreck?.heading ?? pose.heading), wreck?.roll ?? 0, 'YXZ');
    if (wreck) {
      centerOffset.set(0,.56,0).applyQuaternion(root.current.quaternion);
      root.current.position.set(wreck.x,CAR_Y+wreck.y,wreck.z).sub(centerOffset);
    }
    if (s.phase !== 'paused') {
      const targetYaw = wreck || s.settings.reducedMotion ? 0 : clamp(s.turnRate * 0.13 - s.lateralVelocity * 0.025, -0.2, 0.2);
      visualYaw.current += (targetYaw - visualYaw.current) * (1 - Math.exp(-9 * dt));
      impulse.current *= Math.exp(-9 * dt);
      if (wreck || s.settings.reducedMotion || s.phase !== 'playing') bodyRoll.reset();
      else bodyRoll.update(s.swing.engaged ? s.turnRate : 0, s.speed, dt);
      const idle = s.phase === 'menu' ? Math.sin(time.current * 15) * 0.006 : Math.sin(s.distance * 3.5) * 0.009;
      const showSuspension = !wreck && !s.settings.reducedMotion;
      const lean = Math.min(.15, Math.abs(bodyRoll.angle));
      // Leave room under the outer bumper while roll and launch pitch overlap.
      const pitch = (impulse.current - s.burstRemaining * .055) * (.46 - lean * 1.2);
      rig.body.position.y = rig.bodyRestY + (showSuspension ? idle - impulse.current * .15 + lean * .10 : 0);
      rig.body.rotation.set(showSuspension ? pitch : 0, visualYaw.current, bodyRoll.angle);
    }
    if (s.phase !== 'paused') {
      if (s.phase === 'playing') wheelAngle.current = (wheelAngle.current + s.speed * dt / rig.wheelRadius) % (Math.PI * 2);
      const steering = clamp(-Math.atan(2 * WHEEL_HALF_BASE * s.turnRate / Math.max(1, s.speed)), -0.42, 0.42);
      for (const wheel of rig.wheels) {
        wheel.spin.rotation.x = wheelAngle.current + (wreck?.travel ?? 0) / rig.wheelRadius;
        if (wheel.front) wheel.steer.rotation.y += (steering - wheel.steer.rotation.y) * (1 - Math.exp(-12 * dt));
      }
    }
    for (const [index, material] of rig.beacons.entries()) {
      const pulse = s.settings.reducedMotion ? 0.45 : 0.35 + 0.65 * Math.max(0, Math.sin(time.current * 5 + index * Math.PI));
      const flourishTime = time.current % 47;
      const flourish = s.phase === 'menu' && !s.settings.reducedMotion && flourishTime > 43 && flourishTime < 45
        ? Math.sin((flourishTime - 43) * Math.PI / 2) * .35 : 0;
      material.emissiveIntensity = (pulse + flourish) * 1.5;
    }
  });
  return <group ref={root}>
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.016, 0]} scale={[0.97, 1.8, 1]}>
      <circleGeometry args={[1, 20]} /><meshBasicMaterial color="#233c31" transparent opacity={0.2} depthWrite={false} />
    </mesh>
    <group ref={dust} visible={false}>{[-1,-.55,.45,1].map((z,i) => <mesh key={z} position={[0,.44+i%2*.06,z]} scale={[.045,.11,.25]}>
      <icosahedronGeometry args={[1,0]} /><meshLambertMaterial color="#ab9068" /></mesh>)}</group>
    {rig && <primitive object={rig.scene} dispose={null} />}
  </group>;
}
