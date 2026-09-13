/* eslint-disable react/no-unknown-property */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { CHARGE_SECONDS, PALETTE } from '../store/constants';
import type { ArcSegment } from '../store/types';
function AnchorMarker({ segment }: { segment: ArcSegment }) {
  const group = useRef<THREE.Group>(null), head = useRef<THREE.Group>(null), ring = useRef<THREE.Mesh>(null);
  const cap = useRef<THREE.Mesh>(null);
  const time = useRef(0);
  useFrame((_, delta) => {
    const s = getGameRuntimeState();
    if (!group.current || !head.current || !ring.current || !cap.current || s.phase === 'paused') return;
    time.current += Math.min(delta, 0.05);
    const active = s.segments[s.activeArcIndex]?.id === segment.id;
    const upcoming = s.segments[s.nextArcIndex]?.id === segment.id;
    const event = [...s.events].reverse().find(e => e.type === 'turn' && e.result.turnId === segment.id);
    const completedAge = event ? s.elapsed - event.time : 99;
    group.current.visible = active || upcoming || completedAge < 0.85;
    if (!group.current.visible) return;
    const charged = active && s.swing.chargedTime >= CHARGE_SECONDS;
    const material = ring.current.material as THREE.MeshBasicMaterial;
    const capMaterial = cap.current.material as THREE.MeshStandardMaterial;
    const color = charged ? PALETTE.cyan : active ? PALETTE.orange : PALETTE.cream;
    material.color.set(color); capMaterial.color.set(color); capMaterial.emissive.set(color);
    capMaterial.emissiveIntensity = active ? 0.25 + s.swing.tension * 0.4 : 0.1;
    const pulse = s.settings.reducedMotion ? 0.5 : (Math.sin(time.current * 3) + 1) * 0.5;
    ring.current.scale.setScalar(completedAge < 0.85 ? 1 + completedAge * 2.4 : active ? 1 + s.swing.tension * 0.22 : 1 + pulse * 0.22);
    material.opacity = completedAge < 0.85 ? Math.max(0, 0.6 - completedAge * 0.7) : active ? 0.7 : 0.22 + pulse * 0.2;
    head.current.position.y = s.settings.reducedMotion ? 0 : active ? -0.08 * s.swing.tension : Math.sin(time.current * 2) * 0.035;
    head.current.rotation.y = s.settings.reducedMotion ? 0 : time.current * (active ? 0.6 : 0.15);
  });
  return <group ref={group} position={[segment.center.x, 0, segment.center.z]}>
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0]}><circleGeometry args={[2.5, 24]} /><meshBasicMaterial color="#304b3a" transparent opacity={0.2} depthWrite={false} /></mesh>
    <mesh position={[0, 0.18, 0]} receiveShadow><cylinderGeometry args={[1.35, 1.65, 0.3, 16]} /><meshStandardMaterial color="#c9b78c" roughness={0.95} /></mesh>
    <mesh position={[0, 1.05, 0]} castShadow><cylinderGeometry args={[0.28, 0.43, 1.75, 12]} /><meshStandardMaterial color="#49605a" roughness={0.72} metalness={0.15} /></mesh>
    <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.51, 0.51, 0.28, 12]} /><meshStandardMaterial color={PALETTE.orange} /></mesh>
    <group ref={head}>
      <mesh ref={cap} position={[0, 2.18, 0]} castShadow><cylinderGeometry args={[0.82, 0.65, 0.38, 12]} /><meshStandardMaterial color={PALETTE.cream} roughness={0.55} /></mesh>
      <mesh position={[0, 2.48, 0]}><cylinderGeometry args={[0.18, 0.3, 0.28, 10]} /><meshStandardMaterial color="#fff3d5" metalness={0.2} roughness={0.4} /></mesh>
      {[0, Math.PI / 2].map(angle => <mesh key={angle} position={[0, 2.395, 0]} rotation-y={angle}><boxGeometry args={[1.1, 0.022, 0.085]} /><meshBasicMaterial color="#49605a" /></mesh>)}
    </group>
    <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.35, 0]}><ringGeometry args={[1.75, 1.9, 40]} /><meshBasicMaterial color={PALETTE.cream} transparent opacity={0.4} depthWrite={false} side={THREE.DoubleSide} /></mesh>
  </group>;
}
export default function AnchorNodes() {
  const segments = useGameStore(s => s.segments);
  const next = useGameStore(s => s.nextArcIndex);
  const active = useGameStore(s => s.activeArcIndex);
  const lastTurnId = useGameStore(s => s.lastTurn?.turnId);
  const arcs = useMemo(() => segments.filter((s, index): s is ArcSegment => s.type === 'arc'
    && (index === next || index === active || s.id === lastTurnId)), [segments, next, active, lastTurnId]);
  return <group>{arcs.map(segment => <AnchorMarker key={segment.id} segment={segment} />)}</group>;
}
