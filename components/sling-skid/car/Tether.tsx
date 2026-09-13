/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { PALETTE, ROAD_Y } from '../store/constants';
import { useGameEvents } from '../scene/useGameEvents';
const POINTS = 24;
export default function Tether() {
  const mesh = useRef<THREE.Mesh>(null);
  const anim = useRef({ run: -1, extension: 0, recoil: 0, x: 0, z: 0, time: 0 });
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3));
    const indices: number[] = [];
    for (let i = 0; i < POINTS - 1; i++) { const n = i * 2; indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    geo.setIndex(indices); return geo;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useGameEvents(event => {
    const a = anim.current, s = getGameRuntimeState();
    if (event.type === 'start') { a.extension = 0; a.recoil = 0; }
    if (event.type === 'attach') {
      const arc = s.segments[s.activeArcIndex];
      if (arc?.type === 'arc') { a.x = arc.center.x; a.z = arc.center.z; a.extension = 0.05; a.recoil = 0; }
    }
    if (event.type === 'release') a.recoil = a.extension;
    if (event.type === 'crash') a.recoil = a.extension;
  });
  useFrame((_, delta) => {
    if (!mesh.current) return;
    const s = getGameRuntimeState(), p = getGameRenderPose(), a = anim.current;
    if (a.run !== s.runId) { a.run = s.runId; a.extension = 0; a.recoil = 0; }
    if (s.phase === 'paused') return;
    const dt = Math.min(delta, 0.05); a.time += dt;
    const arc = s.segments[s.swing.anchorIndex];
    if (s.swing.engaged && arc?.type === 'arc') {
      a.x = arc.center.x; a.z = arc.center.z; a.extension = Math.min(1, a.extension + dt * 11); a.recoil = 0;
    } else if (a.extension > 0) a.extension = Math.max(0, a.extension - dt * 5.5);
    mesh.current.visible = a.extension > 0 && s.phase !== 'menu';
    if (!mesh.current.visible) return;
    const startX = p.x - Math.cos(p.heading) * 0.95;
    const startZ = p.z - Math.sin(p.heading) * 0.95;
    const dx = (a.x - startX) * a.extension, dz = (a.z - startZ) * a.extension;
    const length = Math.hypot(dx, dz) || 1;
    const sideX = -dz / length, sideZ = dx / length;
    const width = 0.045 + s.swing.tension * 0.025;
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      const shake = s.settings.reducedMotion ? 0 : Math.sin(t * 34 - a.time * 30) * Math.sin(t * Math.PI) * s.swing.tension * 0.025;
      const y = ROAD_Y + 0.85 + t * 1.5 - Math.sin(t * Math.PI) * (0.42 * (1 - s.swing.tension));
      for (let side = 0; side < 2; side++) {
        const offset = (side ? -width : width) + shake;
        attr.setXYZ(i * 2 + side, startX + dx * t + sideX * offset, y, startZ + dz * t + sideZ * offset);
      }
    }
    attr.needsUpdate = true;
    const material = mesh.current.material as THREE.MeshBasicMaterial;
    material.color.set(s.swing.engaged ? PALETTE.orange : PALETTE.cyan);
    material.opacity = 0.85 * Math.min(1, a.extension * 4);
  });
  return <mesh ref={mesh} geometry={geometry} frustumCulled={false} visible={false}>
    <meshBasicMaterial color={PALETTE.orange} side={THREE.DoubleSide} transparent depthWrite={false} />
  </mesh>;
}
