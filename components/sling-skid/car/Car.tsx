/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { CAR_Y, CRASH_SECONDS, PALETTE, WHEEL_HALF_BASE, WHEEL_HALF_TRACK } from '../store/constants';
import { clamp } from '../track/roadMath';
import { useGameEvents } from '../scene/useGameEvents';

const wheelPositions = [-1, 1].flatMap(side => [-1, 1].map(fore => ({
  key: `${side}:${fore}`, position: [side * WHEEL_HALF_TRACK, 0.29, fore * WHEEL_HALF_BASE] as [number, number, number], fore,
})));
function Wheel({ position, fore }: { position: [number, number, number]; fore: number }) {
  const steering = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const angle = useRef(0);
  useFrame((_, delta) => {
    const s = getGameRuntimeState();
    if (s.phase === 'paused') return;
    if (spin.current && s.phase === 'playing') {
      angle.current = (angle.current + s.speed * Math.min(delta, 0.05) / 0.28) % (Math.PI * 2);
      spin.current.rotation.x = angle.current;
    }
    if (steering.current && fore > 0) {
      const target = clamp(-Math.atan(2 * WHEEL_HALF_BASE * s.turnRate / Math.max(1, s.speed)), -0.42, 0.42);
      steering.current.rotation.y += (target - steering.current.rotation.y) * (1 - Math.exp(-12 * delta));
    }
  });
  return <group position={position} ref={steering}><group ref={spin}>
    <mesh rotation-z={Math.PI / 2} castShadow><cylinderGeometry args={[0.29, 0.29, 0.22, 12]} /><meshStandardMaterial color="#202c2c" roughness={0.95} /></mesh>
    <mesh rotation-z={Math.PI / 2}><cylinderGeometry args={[0.17, 0.17, 0.235, 8]} /><meshStandardMaterial color="#aeb7af" roughness={0.5} metalness={0.35} /></mesh>
    <mesh><boxGeometry args={[0.245, 0.055, 0.27]} /><meshStandardMaterial color="#e9e6d1" roughness={0.5} /></mesh>
  </group></group>;
}

/** Local +Z is the front. Only the outer group follows physics; all squash/drift is visual. */
export default function Car() {
  const root = useRef<THREE.Group>(null);
  const chassis = useRef<THREE.Group>(null);
  const red = useRef<THREE.Mesh>(null);
  const blue = useRef<THREE.Mesh>(null);
  const burstTrail = useRef<THREE.Mesh>(null);
  const impulse = useRef(0);
  const visualYaw = useRef(0);
  const run = useRef(-1);
  const time = useRef(0);
  const trailMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: PALETTE.cyan,
    transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), []);
  useEffect(() => () => trailMaterial.dispose(), [trailMaterial]);
  useGameEvents(event => {
    if (event.type === 'attach') impulse.current = 0.06;
    if (event.type === 'burst' || event.type === 'start') impulse.current = -0.09;
  });
  useFrame((_, delta) => {
    const s = getGameRuntimeState();
    const pose = getGameRenderPose();
    const dt = Math.min(delta, 0.05);
    if (run.current !== s.runId) { run.current = s.runId; visualYaw.current = 0; impulse.current = -0.06; }
    if (s.phase !== 'paused') time.current += dt;
    if (!root.current || !chassis.current) return;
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
      chassis.current.position.y = s.settings.reducedMotion ? 0 : idle + Math.abs(impulse.current) * 0.16;
      chassis.current.rotation.set(s.settings.reducedMotion ? 0 : impulse.current + s.burstRemaining * -0.055,
        visualYaw.current, s.settings.reducedMotion ? 0 : clamp(s.turnRate * s.speed * -0.004, -0.11, 0.11));
    }
    for (const [index, light] of [red.current, blue.current].entries()) {
      if (!light) continue;
      const material = light.material as THREE.MeshStandardMaterial;
      const pulse = s.settings.reducedMotion ? 0.45 : 0.35 + 0.65 * Math.max(0, Math.sin(time.current * 5 + index * Math.PI));
      material.emissiveIntensity = pulse * 1.5;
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
    {wheelPositions.map(wheel => <Wheel key={wheel.key} position={wheel.position} fore={wheel.fore} />)}
    <group ref={chassis}>
      <mesh position={[0, 0.46, 0]} castShadow><boxGeometry args={[1.38, 0.42, 2.98]} /><meshStandardMaterial color="#f1efdc" roughness={0.62} /></mesh>
      <mesh position={[0, 0.6, 0.96]} castShadow><boxGeometry args={[1.42, 0.19, 0.9]} /><meshStandardMaterial color="#233a3a" roughness={0.58} /></mesh>
      <mesh position={[0, 0.57, -1.12]} castShadow><boxGeometry args={[1.4, 0.22, 0.63]} /><meshStandardMaterial color="#233a3a" roughness={0.58} /></mesh>
      <mesh position={[0, 0.87, -0.16]} castShadow><boxGeometry args={[1.13, 0.53, 1.48]} /><meshStandardMaterial color="#496e70" metalness={0.12} roughness={0.32} /></mesh>
      <mesh position={[0, 1.14, -0.17]} castShadow><boxGeometry args={[1.21, 0.09, 1.5]} /><meshStandardMaterial color="#f8f2d9" roughness={0.6} /></mesh>
      {[-1, 1].map(side => <group key={side}>
        <mesh position={[side * 0.575, 0.88, -0.12]}><boxGeometry args={[0.045, 0.5, 0.08]} /><meshStandardMaterial color="#f1efdc" /></mesh>
        <mesh position={[side * 0.708, 0.57, -0.1]} rotation-y={side * Math.PI / 2}><circleGeometry args={[0.18, 5]} /><meshStandardMaterial color="#e8bb5b" metalness={0.25} roughness={0.4} /></mesh>
        <mesh position={[side * 0.52, 0.49, 1.505]}><boxGeometry args={[0.31, 0.14, 0.045]} /><meshStandardMaterial color="#fff1ae" emissive="#ffe8a8" emissiveIntensity={0.55} /></mesh>
        <mesh position={[side * 0.53, 0.5, -1.515]}><boxGeometry args={[0.26, 0.1, 0.045]} /><meshStandardMaterial color="#d76644" emissive="#d74f35" emissiveIntensity={0.35} /></mesh>
        <mesh position={[side * 0.72, 0.45, 0]}><boxGeometry args={[0.035, 0.1, 1.42]} /><meshStandardMaterial color="#233a3a" /></mesh>
      </group>)}
      <mesh position={[0, 0.32, 1.54]}><boxGeometry args={[1.43, 0.11, 0.16]} /><meshStandardMaterial color="#abb6aa" metalness={0.3} roughness={0.5} /></mesh>
      <mesh position={[0, 0.45, 1.53]}><boxGeometry args={[0.53, 0.13, 0.04]} /><meshStandardMaterial color="#203a35" /></mesh>
      <mesh position={[0, 1.22, -0.1]}><boxGeometry args={[0.95, 0.09, 0.26]} /><meshStandardMaterial color="#243837" /></mesh>
      <mesh ref={red} position={[-0.27, 1.31, -0.1]}><boxGeometry args={[0.4, 0.16, 0.25]} /><meshStandardMaterial color="#ed7656" emissive="#e66148" /></mesh>
      <mesh ref={blue} position={[0.27, 1.31, -0.1]}><boxGeometry args={[0.4, 0.16, 0.25]} /><meshStandardMaterial color="#66bfc9" emissive="#51b5ce" /></mesh>
      <mesh position={[0, 0.85, -0.95]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.12, 0.12, 0.16, 10]} /><meshStandardMaterial color="#dcb660" metalness={0.4} roughness={0.4} /></mesh>
    </group>
  </group>;
}
