"use no memo"; // Three's mutable frame objects retain their manually managed lifetimes.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { CAR_Y, CRASH_SECONDS, PALETTE, WHEEL_HALF_BASE } from '../store/constants';
import { clamp } from '../track/roadMath';
import { useGameEvents } from '../scene/useGameEvents';

import { bindCarRig, carTether, disposeCarAsset, type CarRig } from './carRig';
import { loadCarAsset } from './loadCarAsset';
import { usePresentationStore } from '../scene/presentationStore';
import { useProfileStore } from '../profile/profileStore';
import { applyCarAccent } from './carCosmetics';

/** Local +Z is the front. Only the outer group follows physics; all squash/drift is visual. */
export default function Car() {
  const root = useRef<THREE.Group>(null);
  const [rig, setRig] = useState<CarRig | null>(null);
  const wheelAngle = useRef(0);
  const burstTrail = useRef<THREE.Mesh>(null);
  const impulse = useRef(0);
  const visualYaw = useRef(0);
  const run = useRef(-1);
  const time = useRef(0);
  const accent = useProfileStore(s => s.profile.vehicleAccent);
  useEffect(() => { if (rig) applyCarAccent(rig.scene, accent); }, [rig, accent]);
  const trailMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: PALETTE.cyan,
    transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), []);
  useEffect(() => () => trailMaterial.dispose(), [trailMaterial]);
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
    if (event.type === 'attach') impulse.current = 0.06;
    if (event.type === 'release' && !event.canceled) impulse.current = -.035;
    if (event.type === 'closeCall') impulse.current = .025;
    if (event.type === 'burst' || event.type === 'start') impulse.current = event.type === 'burst' ? -.13 : -.09;
  });
  useFrame((_, delta) => {
    const s = getGameRuntimeState();
    const pose = getGameRenderPose();
    const dt = Math.min(delta, 0.05);
    if (run.current !== s.runId) {
      run.current = s.runId; visualYaw.current = 0; impulse.current = -0.06; wheelAngle.current = 0;
      rig?.wheels.forEach(wheel => { wheel.steer.rotation.y = 0; wheel.spin.rotation.x = 0; });
    }
    if (s.phase !== 'paused') time.current += dt;
    if (!root.current || !rig) return;
    if (usePresentationStore.getState().carStatus !== 'ready') usePresentationStore.getState().setCarStatus('ready');
    const crashing = s.phase === 'crashing' || s.phase === 'gameOver' || (s.phase === 'paused' && !!s.crashCause);
    const crashT = crashing ? s.crashElapsed / CRASH_SECONDS : 0;
    const sign = s.crashCause === 'inside' ? -1 : 1;
    const crashTravel = s.settings.reducedMotion ? 0 : (1 - Math.exp(-crashT * 4)) * 1.6;
    root.current.position.set(pose.x + Math.cos(pose.heading) * crashTravel, CAR_Y, pose.z + Math.sin(pose.heading) * crashTravel);
    root.current.rotation.y = Math.PI / 2 - pose.heading + (s.settings.reducedMotion ? 0 : sign * crashT * 0.65);
    if (s.phase !== 'paused') {
      const targetYaw = s.settings.reducedMotion ? 0 : clamp(s.turnRate * 0.13 - s.lateralVelocity * 0.025, -0.2, 0.2);
      visualYaw.current += (targetYaw - visualYaw.current) * (1 - Math.exp(-9 * dt));
      impulse.current *= Math.exp(-9 * dt);
      const idle = s.phase === 'menu' ? Math.sin(time.current * 15) * 0.006 : Math.sin(s.distance * 3.5) * 0.009;
      rig.body.position.y = rig.bodyRestY + (s.settings.reducedMotion ? 0 : idle + Math.abs(impulse.current) * 0.16);
      rig.body.rotation.set(s.settings.reducedMotion ? 0 : impulse.current + s.burstRemaining * -0.055,
        visualYaw.current, s.settings.reducedMotion ? 0 : clamp(s.turnRate * s.speed * -0.004, -0.11, 0.11));
    }
    if (s.phase !== 'paused') {
      if (s.phase === 'playing') wheelAngle.current = (wheelAngle.current + s.speed * dt / rig.wheelRadius) % (Math.PI * 2);
      const steering = clamp(-Math.atan(2 * WHEEL_HALF_BASE * s.turnRate / Math.max(1, s.speed)), -0.42, 0.42);
      for (const wheel of rig.wheels) {
        wheel.spin.rotation.x = wheelAngle.current;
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
    if (burstTrail.current) {
      burstTrail.current.visible = s.burstRemaining > 0 && s.phase === 'playing';
      burstTrail.current.scale.set(1, 1 + s.burstRemaining * 5, 1);
      trailMaterial.opacity = Math.min(0.48, s.burstRemaining);
    }
  });
  return <group ref={root}>
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.016, 0]} scale={[0.97, 1.8, 1]}>
      <circleGeometry args={[1, 20]} /><meshBasicMaterial color="#233c31" transparent opacity={0.2} depthWrite={false} />
    </mesh>
    <mesh ref={burstTrail} rotation-x={-Math.PI / 2} position={[0, 0.03, -2.4]} material={trailMaterial}>
      <planeGeometry args={[0.9, 1.9]} />
    </mesh>
    {rig && <primitive object={rig.scene} dispose={null} />}
  </group>;
}
