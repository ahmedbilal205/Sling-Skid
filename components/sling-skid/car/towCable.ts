import * as THREE from 'three/webgpu';

export const CABLE_POINTS = 80;
const LANES = [-1, -0.47, 0.47, 1];
const edge = new THREE.Color('#30413c'), gold = new THREE.Color('#d99448'), braid = new THREE.Color('#f4dba5'), glint = new THREE.Color('#fff5d2');
const woven = new THREE.Color('#8a9c9b'), charged = new THREE.Color('#eab451'), ready = new THREE.Color('#6dd8d0');
const launch = new THREE.Color('#a4f4eb'), overdrive = new THREE.Color('#ffd273');
export function createTowCable() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CABLE_POINTS * 12), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(CABLE_POINTS * 12), 3).setUsage(THREE.DynamicDrawUsage));
  const indices = [];
  for (let i = 0; i < CABLE_POINTS - 1; i++) for (let lane = 0; lane < 3; lane++) {
    const n = i * 4 + lane; indices.push(n, n + 4, n + 1, n + 1, n + 4, n + 5);
  }
  geometry.setIndex(indices);
  return { geometry, centers: new Float32Array(CABLE_POINTS * 3), pulse: new Float32Array(CABLE_POINTS),
    tip: new THREE.Vector3(), tangent: new THREE.Vector3(), color: new THREE.Color() };
}
export type TowCable = ReturnType<typeof createTowCable>;
export type CablePose = {
  start: THREE.Vector3; end: THREE.Vector3; camera: THREE.Vector3; cameraUp: THREE.Vector3;
  /** World half-width per camera-distance unit, for a ~3px minimum footprint. */
  viewScale: number; extension: number; tension: number; time: number;
  release: number; releaseEnergy?: number; payoff?: 'launch' | 'overdrive';
  attachAge: number; reducedMotion: boolean;
  style?: 'original' | 'braided'; signal?: 'neutral' | 'charged' | 'ready';
};

/** Camera-facing beveled ribbon with woven colors, without textures or geometry replacement. */
export function updateTowCable(cable: TowCable, pose: CablePose) {
  const { start, end, camera } = pose;
  const centers = cable.centers;
  const extension = THREE.MathUtils.clamp(pose.extension, 0, 1), tension = THREE.MathUtils.clamp(pose.tension, 0, 1);
  const dx = (end.x - start.x) * extension, dy = (end.y - start.y) * extension, dz = (end.z - start.z) * extension;
  const length = Math.hypot(dx, dy, dz), flatLength = Math.hypot(dx, dz) || 1;
  const sx = -dz / flatLength, sz = dx / flatLength;
  const snap = pose.reducedMotion ? 0 : pose.release;
  const snapEnergy = pose.releaseEnergy ?? 0;
  const snapEnvelope = snap > 0 ? Math.sin(snap * Math.PI) : 0;
  const waveCenter = 1 - snap * 1.15;
  const waveAmplitude = (.12 + snapEnergy * 1.55) * Math.min(1, length / 7);
  const payoff = pose.payoff === 'overdrive' ? overdrive : pose.payoff === 'launch' ? launch : null;
  for (let i = 0; i < CABLE_POINTS; i++) {
    const t = i / (CABLE_POINTS - 1), envelope = Math.sin(t * Math.PI);
    const distanceFromWave = t - waveCenter;
    const pulse = snapEnvelope > 0 ? snapEnvelope * Math.exp(-((distanceFromWave * 6.5) ** 2)) : 0;
    cable.pulse[i] = pulse;
    const wobble = pose.reducedMotion ? 0 : envelope * (Math.sin(t * 24 - pose.time * 24) * tension * 0.012
      + Math.sin(distanceFromWave * 19) * pulse * waveAmplitude);
    centers[i * 3] = start.x + dx * t + sx * wobble;
    centers[i * 3 + 1] = Math.max(0.23, start.y + dy * t
      - envelope * .56 * (1 - tension) * extension + envelope * pulse * waveAmplitude * .22);
    centers[i * 3 + 2] = start.z + dz * t + sz * wobble;
  }
  const positions = cable.geometry.getAttribute('position') as THREE.BufferAttribute;
  const colors = cable.geometry.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < CABLE_POINTS; i++) {
    const k = i * 3, prev = Math.max(0, i - 1) * 3, next = Math.min(CABLE_POINTS - 1, i + 1) * 3;
    const tx = centers[next] - centers[prev], ty = centers[next + 1] - centers[prev + 1], tz = centers[next + 2] - centers[prev + 2];
    const vx = camera.x - centers[k], vy = camera.y - centers[k + 1], vz = camera.z - centers[k + 2];
    let bx = ty * vz - tz * vy, by = tz * vx - tx * vz, bz = tx * vy - ty * vx;
    let magnitude = Math.hypot(bx, by, bz);
    if (magnitude < 1e-8) {
      bx = ty * pose.cameraUp.z - tz * pose.cameraUp.y;
      by = tz * pose.cameraUp.x - tx * pose.cameraUp.z;
      bz = tx * pose.cameraUp.y - ty * pose.cameraUp.x;
      magnitude = Math.hypot(bx, by, bz);
      if (magnitude < 1e-8) { bx = 1; by = 0; bz = 0; magnitude = 1; }
    }
    const width = Math.max(0.058 + tension * 0.012, Math.min(0.20, Math.hypot(vx, vy, vz) * pose.viewScale));
    bx *= width / magnitude; by *= width / magnitude; bz *= width / magnitude;
    const t = i / (CABLE_POINTS - 1), weave = 0.5 + Math.sin(t * length * (pose.style === 'braided' ? 12 : 8)) * 0.5;
    const highlight = pose.reducedMotion || pose.attachAge > .2 ? 0 : Math.exp(-Math.pow((t - pose.attachAge * 7) / 0.13, 2)) * .85;
    for (let lane = 0; lane < 4; lane++) {
      const vertex = i * 4 + lane;
      positions.setXYZ(vertex, centers[k] + bx * LANES[lane], centers[k + 1] + by * LANES[lane], centers[k + 2] + bz * LANES[lane]);
      if (lane === 0 || lane === 3) cable.color.copy(edge);
      else {
        cable.color.copy(pose.style === 'braided' ? woven : gold).lerp(braid, lane === 1 ? weave : 1 - weave).lerp(glint, highlight);
        if (pose.signal === 'ready') cable.color.lerp(ready, .8);
        else if (pose.signal === 'charged') cable.color.lerp(charged, .7);
        if (payoff) cable.color.lerp(payoff, pose.reducedMotion ? .65 : .48 + cable.pulse[i] * .52);
      }
      colors.setXYZ(vertex, cable.color.r, cable.color.g, cable.color.b);
    }
  }
  const last = (CABLE_POINTS - 1) * 3;
  cable.tip.fromArray(centers, last);
  cable.tangent.set(centers[last] - centers[last - 3], centers[last + 1] - centers[last - 2], centers[last + 2] - centers[last - 1]);
  if (cable.tangent.lengthSq() < 1e-10) cable.tangent.set(0, 0, 1); else cable.tangent.normalize();
  positions.needsUpdate = true; colors.needsUpdate = true;
}
