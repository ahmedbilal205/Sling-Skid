import * as THREE from 'three/webgpu';
import type { ArcSegment, CarPose, GameRuntimeState } from '../store/types';
import { CHARGE_SECONDS } from '../store/constants';
import { normalizeAngle } from './roadMath';
import { stationPosition } from './stationPlacement';

export const ANCHOR_SOCKET = [0, 1.63, 1.025] as const;
const gaugeColors = {
  off: new THREE.Color('#344944'), available: new THREE.Color('#e9d7ac'),
  loading: new THREE.Color('#efa45d'), ready: new THREE.Color('#80dce1'),
};
type AnchorSlot = {
  id: number; segment?: ArcSegment; base: THREE.Mesh; drum: THREE.Mesh; group: THREE.Group; head: THREE.Group; socket: THREE.Object3D;
  stripe: THREE.Group; brackets: THREE.Mesh; ripple: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  angle: number; impact: number; carryLoad: number; release: number; completion: number; slingshot: boolean;
};
/** One mounted station library owns these render-only attachment points. */
export const stationVisuals: { slots: AnchorSlot[]; clasp: THREE.Mesh | null } = { slots: [], clasp: null };
export function getStationSocket(turnId: number) {
  return stationVisuals.slots.find(slot => slot.id === turnId && slot.group.visible)?.socket;
}
function groundBrackets() {
  const positions: number[] = [], indices: number[] = [];
  for (let arc = 0; arc < 3; arc++) for (let step = 0; step <= 10; step++) {
    const angle = arc * Math.PI * 2 / 3 + step / 10 * 1.25;
    for (const radius of [1.65, 1.79]) positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (step < 10) { const n = (arc * 11 + step) * 2; indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices);
  geometry.computeBoundingSphere(); return geometry;
}

export function createAnchorLibrary(scene: THREE.Group) {
  const sources = ['Anchor_Base', 'Anchor_Head', 'Grapple_Clasp'].map(name => {
    const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
    if (!mesh?.isMesh || Array.isArray(mesh.material) || !mesh.geometry.getAttribute('color')) throw new Error(`Sling asset is missing ${name}`);
    return mesh;
  });
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const bracketsGeometry = groundBrackets(), rippleGeometry = new THREE.RingGeometry(1.56, 1.61, 48);
  const stripeGeometry = new THREE.BoxGeometry(.28,.012,.065);
  const stripeMaterial = new THREE.MeshBasicMaterial({color:'#ffdd92'});
  const gaugeGeometry = new THREE.RingGeometry(0.48, 0.72, 6, 1, 0.10, Math.PI / 4 - 0.2);
  const gaugeMaterial = new THREE.MeshBasicMaterial({ color: 'white', side: THREE.DoubleSide });
  const gauge = new THREE.InstancedMesh(gaugeGeometry, gaugeMaterial, 24); gauge.count = 0;
  gauge.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  gauge.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(72).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
  gauge.frustumCulled = false;
  const root = new THREE.Group(); root.add(gauge);
  const slots: AnchorSlot[] = Array.from({ length: 3 }, () => {
    const group = new THREE.Group(), head = new THREE.Group(), socket = new THREE.Object3D();
    const base = new THREE.Mesh(sources[0].geometry, material), drum = new THREE.Mesh(sources[1].geometry, material);
    base.receiveShadow = drum.receiveShadow = true;
    const stripe = new THREE.Group(), paint = new THREE.Mesh(stripeGeometry,stripeMaterial);
    paint.position.set(.26,1.973,0); stripe.add(paint); head.add(stripe);
    socket.position.set(...ANCHOR_SOCKET); head.add(drum, socket); group.add(base, head);
    const brackets = new THREE.Mesh(bracketsGeometry, new THREE.MeshBasicMaterial({ color: '#f2dbab', transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
    brackets.position.y = 0.031;
    const ripple = new THREE.Mesh(rippleGeometry, new THREE.MeshBasicMaterial({ color: '#f1dbb1', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    ripple.rotation.x = -Math.PI / 2; ripple.position.y = 0.038; ripple.visible = false;
    group.add(brackets, ripple); group.visible = false; root.add(group);
    return { id: -1, base, drum, group, head, socket, stripe, brackets, ripple, angle: 0, impact: -99, carryLoad: 0, release: -99, completion: -99, slingshot: false };
  });
  const clasp = new THREE.Mesh(sources[2].geometry, material); clasp.visible = false;
  for (const sourceMaterial of new Set(sources.map(source => source.material as THREE.Material))) sourceMaterial.dispose();
  let disposed = false;
  return {
    root, slots, clasp, gauge, time: 0, runId: -1, eventCursor: 0,
    connect() { stationVisuals.slots = slots; stationVisuals.clasp = clasp; },
    desired: [undefined, undefined, undefined] as (ArcSegment | undefined)[], transform: new THREE.Object3D(),
    dispose() {
      if (disposed) return; disposed = true;
      root.removeFromParent(); clasp.removeFromParent(); gauge.dispose();
      for (const geometry of new Set([...sources.map(s => s.geometry), bracketsGeometry, rippleGeometry, gaugeGeometry,stripeGeometry])) geometry.dispose();
      for (const slot of slots) { (slot.brackets.material as THREE.Material).dispose(); slot.ripple.material.dispose(); }
      material.dispose(); gaugeMaterial.dispose(); stripeMaterial.dispose();
      if (stationVisuals.slots === slots) { stationVisuals.slots = []; stationVisuals.clasp = null; }
    },
  };
}
export type AnchorLibrary = ReturnType<typeof createAnchorLibrary>;

/** Slot identities survive turn/role changes; only presentation reads this state. */
export function updateAnchorLibrary(library: AnchorLibrary, state: GameRuntimeState, pose: CarPose, delta: number, low: boolean) {
  const dt = Math.min(Math.max(delta, 0), 0.05);
  if (library.runId !== state.runId) {
    library.runId = state.runId; library.time = 0;
    for (const slot of library.slots) { slot.id = -1; slot.segment = undefined; slot.impact = slot.release = slot.completion = -99; slot.carryLoad = 0; slot.slingshot = false; slot.group.visible = false; }
  }
  for (const slot of library.slots) slot.base.castShadow = slot.drum.castShadow = !low;
  if (state.phase === 'paused') return;
  library.time += dt;
  const active = state.segments[state.activeArcIndex], next = state.segments[state.nextArcIndex];
  const last = state.segments.find(s => s.id === state.lastTurn?.turnId);
  library.desired[0] = active?.type === 'arc' ? active : undefined;
  library.desired[1] = next?.type === 'arc' && next.id !== active?.id ? next : undefined;
  library.desired[2] = last?.type === 'arc' && last.id !== active?.id && last.id !== next?.id ? last : undefined;
  for (const slot of library.slots) if (!library.desired.some(segment => segment?.id === slot.id)) { slot.id = -1; slot.segment = undefined; slot.group.visible = false; }
  for (const segment of library.desired) {
    if (!segment || library.slots.some(slot => slot.id === segment.id)) continue;
    const slot = library.slots.find(slot => slot.id < 0)!;
    const position = stationPosition(segment);
    slot.id = segment.id; slot.segment = segment;
    slot.angle = Math.atan2(pose.x - position.x, pose.z - position.z);
    slot.group.position.set(position.x, 0, position.z);
    slot.impact = slot.release = slot.completion = -99; slot.carryLoad = 0; slot.slingshot = false;
  }
  for (const event of state.events) {
    if (event.id <= library.eventCursor) continue;
    library.eventCursor = event.id;
    if (event.runId !== state.runId) continue;
    const turnId = event.type === 'turn' ? event.result.turnId
      : event.type === 'release' || event.type === 'attach' ? event.turnId : state.swing.turnId;
    const slot = library.slots.find(slot => slot.id === turnId);
    if (!slot) continue;
    const time = library.time - Math.max(0, state.elapsed - event.time);
    if (event.type === 'attach') {
      slot.impact = time;
      slot.carryLoad = state.phase === 'playing' && state.swing.engaged && turnId === state.swing.turnId
        ? event.carryLoad ?? 0 : 0;
    }
    if (event.type === 'release' || event.type === 'crash') slot.release = time;
    if (event.type === 'turn') { slot.completion = time; slot.slingshot = event.result.slingshot; }
  }
  let lights = 0;
  for (const slot of library.slots) {
    if (!slot.segment) continue;
    const isActive = active?.id === slot.id, isNext = next?.id === slot.id;
    const completionAge = library.time - slot.completion, releaseAge = library.time - slot.release;
    slot.group.visible = isActive || isNext || completionAge < 0.7;
    if (!slot.group.visible) continue;
    const engaged = state.swing.engaged && state.swing.turnId === slot.id;
    const tension = engaged ? state.swing.tension : 0;
    const charge = engaged ? Math.min(1, state.swing.chargedTime / CHARGE_SECONDS) : 0;
    const ready = engaged && state.swing.releaseReady;
    const { x, z } = slot.group.position;
    const targetAngle = Math.atan2(pose.x - x, pose.z - z);
    slot.angle += normalizeAngle(targetAngle - slot.angle) * (1 - Math.exp(-dt * 16));
    slot.head.rotation.y = slot.angle;
    slot.stripe.rotation.y = tension*2.8 + charge*Math.PI;
    const age = library.time - slot.impact;
    const recoil = state.settings.reducedMotion ? 0
      : -(0.14 + 0.16 * slot.carryLoad) * Math.exp(-age * 8) * Math.sin(age * 18)
        + 0.09 * Math.exp(-releaseAge * 9) * Math.sin(releaseAge * 16);
    slot.head.position.y = -0.06 * tension + recoil;
    const ink = slot.brackets.material as THREE.MeshBasicMaterial;
    ink.color.copy(ready ? gaugeColors.ready : isActive ? gaugeColors.loading : gaugeColors.available);
    ink.opacity = engaged ? 0.62 : isActive ? 0.48 : 0.27;
    const pulse = state.settings.reducedMotion ? 0 : Math.sin(library.time * 2.4) * 0.025;
    slot.brackets.scale.setScalar(1 + (isActive ? 0 : pulse));
    const rippleAge = completionAge < 0.7 ? completionAge : releaseAge;
    slot.ripple.visible = rippleAge >= 0 && rippleAge < 0.55 && !state.settings.reducedMotion;
    if (slot.ripple.visible) {
      slot.ripple.scale.setScalar(1 + rippleAge * 1.4);
      slot.ripple.material.opacity = (1 - rippleAge / 0.55) * 0.45;
      slot.ripple.material.color.copy(completionAge < 0.7 && slot.slingshot ? gaugeColors.ready : gaugeColors.available);
    }
    for (let i = 0; i < 8; i++) {
      const color = completionAge < 0.5 && slot.slingshot ? gaugeColors.ready
        : engaged ? (i < Math.ceil(charge * 8) ? ready ? gaugeColors.ready : gaugeColors.loading : gaugeColors.off)
          : isActive ? gaugeColors.available : gaugeColors.off;
      library.transform.position.set(x, 1.961 + slot.head.position.y, z);
      library.transform.rotation.set(-Math.PI / 2, 0, i * Math.PI / 4 - slot.angle);
      library.transform.updateMatrix(); library.gauge.setMatrixAt(lights, library.transform.matrix); library.gauge.setColorAt(lights++, color);
    }
    slot.group.updateMatrixWorld(true);
  }
  library.gauge.count = lights; library.gauge.instanceMatrix.needsUpdate = true; library.gauge.instanceColor!.needsUpdate = true;
}
