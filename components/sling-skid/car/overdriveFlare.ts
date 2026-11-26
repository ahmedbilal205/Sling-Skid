import * as THREE from 'three/webgpu';
import { OVERDRIVE_SPEED_RATIO, ROAD_Y } from '../store/constants';
import type { CarPose, GameRuntimeState } from '../store/types';
import { clamp } from '../track/roadMath';

export function createOverdriveFlare() {
  const geometry = new THREE.BufferGeometry();
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const gold = new THREE.Color('#ffbc58'), core = new THREE.Color('#fff1c1');
  // Keep the bright part beside the car. The two tapered tails fan away from the tyres.
  const shape = [
    [-3.2, 1.59, .014, 0],
    [-1.55, 1.53, .29, .95],
    [.9, 1.30, .25, .88],
    [1.78, 1.12, .018, 0],
  ];
  for (const side of [-1, 1]) {
    const base = vertices.length / 3;
    for (const [forward, outside, halfWidth, intensity] of shape) {
      for (const edge of [-1, 0, 1]) {
        vertices.push(forward, 0, side * (outside + edge * halfWidth));
        const ink = edge === 0 ? core : gold;
        colors.push(ink.r, ink.g, ink.b, intensity * (edge === 0 ? 1 : .09));
      }
    }
    for (let section = 0; section < shape.length - 1; section++) {
      for (let edge = 0; edge < 2; edge++) {
        const a = base + section * 3 + edge, b = a + 3;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const flare = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  flare.visible = false;
  return flare;
}

type OverdriveFlare = ReturnType<typeof createOverdriveFlare>;
export function updateOverdriveFlare(flare: OverdriveFlare, state: GameRuntimeState, pose: CarPose) {
  const active = state.phase === 'playing' || state.phase === 'paused';
  const power = active && state.overdriveActive
    ? clamp((state.speed / state.paceSpeed - 1) / OVERDRIVE_SPEED_RATIO, 0, 1) : 0;
  flare.visible = power > .06;
  if (!flare.visible) return;
  const reduced = state.settings.reducedMotion;
  flare.position.set(pose.x, ROAD_Y + .055, pose.z);
  flare.rotation.y = -pose.heading;
  flare.scale.x = reduced ? .72 : .7 + .3 * power;
  flare.material.opacity = reduced ? .64 : power;
}
