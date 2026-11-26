/* eslint-disable react/no-unknown-property */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { CHARGE_SECONDS, PALETTE } from '../store/constants';
import { currentAnchor } from './roadMath';
import { ANCHOR_SOCKET } from './anchorRig';
import { stationPosition } from './stationPlacement';

/** Mark the current winch and show its bearing through a camera handoff. */
export default function AnchorBearing() {
  const group = useRef<THREE.Group>(null);
  const ink = useRef<THREE.MeshBasicMaterial>(null);
  const pointer = useRef<THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>>(null);
  const vectors = useMemo(() => ({
    car: new THREE.Vector3(), hook: new THREE.Vector4(), unit: new THREE.Vector3(),
  }), []);
  useFrame(({ camera, size }) => {
    const marker = group.current, arrow = pointer.current, color = ink.current;
    if (!marker || !arrow || !color) return;
    marker.visible = false;
    const state = getGameRuntimeState();
    if (state.phase !== 'playing') return;
    const portrait = size.height > size.width;
    const arc = currentAnchor(state, true);
    if (!arc || arc.startS - state.pathS > state.speed * 1.85) return;
    const { car, hook, unit } = vectors;
    const pose = getGameRenderPose();
    camera.updateMatrixWorld();
    car.set(pose.x, .7, pose.z).project(camera);
    const position = stationPosition(arc);
    hook.set(position.x, ANCHOR_SOCKET[1], position.z, 1)
      .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    let x = hook.x / hook.w, y = hook.y / hook.w;
    const side = .89, top = portrait ? .66 : .77, bottom = portrait ? -.49 : -.73;
    const onScreen = hook.w > 0 && Math.abs(x) <= side && y >= bottom && y <= top;
    marker.quaternion.copy(camera.quaternion);
    arrow.visible = !onScreen;
    if (!onScreen) {
      // Use the undivided clip coordinates so the bearing remains continuous
      // even when the incoming winch briefly passes behind the camera.
      const dx = hook.x - hook.w * car.x;
      const dy = hook.y - hook.w * car.y;
      const originX = THREE.MathUtils.clamp(car.x, -side + .01, side - .01);
      const originY = THREE.MathUtils.clamp(car.y, bottom + .01, top - .01);
      const tx = Math.abs(dx) < 1e-6 ? Infinity : ((dx > 0 ? side : -side) - originX) / dx;
      const ty = Math.abs(dy) < 1e-6 ? Infinity : ((dy > 0 ? top : bottom) - originY) / dy;
      const t = Math.min(tx, ty);
      if (!Number.isFinite(t)) return;
      x = originX + t * dx;
      y = originY + t * dy;
      marker.rotateZ(Math.atan2(dy * size.height, dx * size.width));
    }
    marker.visible = true;
    marker.position.set(x, y, .62).unproject(camera);
    unit.set(x + 2 / size.width, y, .62).unproject(camera);
    marker.scale.setScalar(unit.distanceTo(marker.position) * (portrait ? 10 : 9));
    const attached = state.swing.engaged && arc.id === state.swing.turnId;
    color.color.set(attached && state.swing.releaseReady ? PALETTE.cyan
      : attached && state.swing.chargedTime >= CHARGE_SECONDS ? '#ffbd67' : PALETTE.cream);
    arrow.material.color.copy(color.color);
  });
  return <group ref={group} visible={false}>
    <mesh renderOrder={20}><ringGeometry args={[.6, 1.15, 24]} /><meshBasicMaterial color="#20362c" depthTest={false} depthWrite={false} fog={false} /></mesh>
    <mesh renderOrder={21}><ringGeometry args={[.75, .94, 24]} /><meshBasicMaterial ref={ink} depthTest={false} depthWrite={false} fog={false} /></mesh>
    <mesh ref={pointer} position={[1.2, 0, 0]} rotation-z={-Math.PI / 2} renderOrder={21}><coneGeometry args={[.32, .55, 3]} /><meshBasicMaterial depthTest={false} depthWrite={false} fog={false} /></mesh>
  </group>;
}
