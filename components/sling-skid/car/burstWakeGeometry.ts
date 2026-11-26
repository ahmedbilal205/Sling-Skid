import * as THREE from 'three/webgpu';
import { BURST_SPEED_RATIO, OVERDRIVE_CHAIN, PALETTE, ROAD_Y } from '../store/constants';
import type { CarPose, GameRuntimeState } from '../store/types';
import { clamp } from '../track/roadMath';
import { REAR_WHEELS } from './rearSkid';

const CAPACITY = 32;
const VERTICES_PER_SAMPLE = REAR_WHEELS.length * 3;
const Y = ROAD_Y + .046;
const release = { color: new THREE.Color('#bce8e7'), halfWidth: .12, life: .15 };
const ordinary = { color: new THREE.Color(PALETTE.cyan), halfWidth: .18, life: .29 };
const streak = { color: new THREE.Color('#80f5ee'), halfWidth: .24, life: .37 };
const linked = { color: new THREE.Color('#9effdc'), halfWidth: .24, life: .33 };
const linkedStreak = { ...linked, halfWidth: .27, life: .39 };
const comeback = { color: new THREE.Color('#c5fff5'), halfWidth: .23, life: .34 };
const overdrive = { color: new THREE.Color('#ffca79'), halfWidth: .28, life: .42 };
const triple = { color: new THREE.Color('#ffd58b'), halfWidth: .34, life: .44 };
const gold = { color: new THREE.Color('#fff0a8'), halfWidth: .39, life: .42 };

interface Sample extends CarPose {
  time: number;
  stroke: number;
  strength: number;
  style: typeof ordinary;
}

function boostStyle(state: GameRuntimeState): Sample['style'] {
  if (state.goldKickRemaining > 0) return gold;
  if (state.overdriveActive) return state.lastTurn?.tripleLink ? triple : overdrive;
  if (state.lastTurn?.comebackLaunch) return comeback;
  const oneAway = state.launchChain === OVERDRIVE_CHAIN - 1;
  if (state.lastTurn?.linkedLaunch) return oneAway ? linkedStreak : linked;
  return oneAway ? streak : ordinary;
}

/** One bounded mesh holds the two fading trails drawn by the rear wheels. */
export class BurstWakeGeometry {
  readonly geometry = new THREE.BufferGeometry();
  private readonly position = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SAMPLE * 3), 3)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly color = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SAMPLE * 4), 4)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly index = new THREE.BufferAttribute(new Uint16Array((CAPACITY - 1) * REAR_WHEELS.length * 12), 1)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly samples: Sample[] = Array.from({ length: CAPACITY }, () => ({
    x: 0, z: 0, heading: 0, time: 0, stroke: 0, strength: 0, style: ordinary,
  }));
  private runId = -1;
  private count = 0;
  private cursor = 0;
  private stroke = 0;
  private drawing = false;

  constructor() {
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('color', this.color);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
  }

  update(state: GameRuntimeState, pose: CarPose): boolean {
    if (state.runId !== this.runId || state.settings.reducedMotion || (state.phase !== 'playing' && state.phase !== 'paused')) {
      this.runId = state.runId;
      this.clear();
    }
    if (state.settings.reducedMotion || state.phase !== 'playing') return this.geometry.drawRange.count > 0;
    const strength = state.burstRemaining <= 0 ? 0 : state.mode === 'practice' ? Math.min(1, state.burstRemaining / .25)
      : clamp((state.speed / state.paceSpeed - 1) / BURST_SPEED_RATIO, 0, 1);
    // An aligned lift leaves a short trace of the tyres unloading. Keep the
    // longer wake reserved for the boost after the wheel-checked exit.
    const unloading = state.swing.releaseCandidate && state.swing.releasedAt !== null && !state.swing.engaged;
    const drawing = unloading || strength > 0;
    if (drawing) {
      const style = unloading ? release : boostStyle(state);
      const head = this.samples[(this.cursor + CAPACITY - 1) % CAPACITY];
      const continues = this.drawing && state.elapsed - head.time < .15 && Math.hypot(pose.x - head.x, pose.z - head.z) < 6;
      if (!continues) this.stroke++;
      // Interpolated renders between physics ticks move the head in place.
      const replaceHead = continues && state.elapsed === head.time;
      const sample = replaceHead ? head : this.samples[this.cursor];
      sample.x = pose.x; sample.z = pose.z; sample.heading = pose.heading;
      sample.time = state.elapsed; sample.stroke = this.stroke; sample.strength = unloading ? .74 : strength; sample.style = style;
      if (!replaceHead) {
        this.cursor = (this.cursor + 1) % CAPACITY;
        this.count = Math.min(this.count + 1, CAPACITY);
      }
    }
    this.drawing = drawing;
    if (this.count) this.write(state.elapsed);
    return this.geometry.drawRange.count > 0;
  }

  private clear() {
    this.count = 0; this.cursor = 0; this.stroke = 0; this.drawing = false;
    this.geometry.setDrawRange(0, 0);
  }

  private write(time: number) {
    let vertices = 0, indices = 0, previousStroke = -1;
    for (let offset = this.count; offset > 0; offset--) {
      const sample = this.samples[(this.cursor + CAPACITY - offset) % CAPACITY];
      const life = 1 - (time - sample.time) / sample.style.life;
      if (life <= 0) { previousStroke = -1; continue; }
      const dx = Math.cos(sample.heading), dz = Math.sin(sample.heading);
      const width = sample.style.halfWidth * (.45 + .55 * life);
      const alpha = .88 * sample.strength * life ** 1.6;
      const { r, g, b } = sample.style.color;
      const join = previousStroke === sample.stroke;
      for (const wheel of REAR_WHEELS) {
        const centerX = sample.x + dx * (wheel.fore - .55) - dz * wheel.side;
        const centerZ = sample.z + dz * (wheel.fore - .55) + dx * wheel.side;
        for (let side = -1; side <= 1; side++) {
          const at = vertices++;
          this.position.setXYZ(at, centerX - dz * width * side, Y, centerZ + dx * width * side);
          this.color.setXYZW(at, r, g, b, side === 0 ? alpha : 0);
          if (join && side < 1) {
            const previous = at - VERTICES_PER_SAMPLE;
            this.index.array[indices++] = previous;
            this.index.array[indices++] = previous + 1;
            this.index.array[indices++] = at;
            this.index.array[indices++] = previous + 1;
            this.index.array[indices++] = at + 1;
            this.index.array[indices++] = at;
          }
        }
      }
      previousStroke = sample.stroke;
    }
    if (!vertices) { this.clear(); return; }
    this.geometry.setDrawRange(0, indices);
    if (indices) {
      this.position.needsUpdate = true;
      this.color.needsUpdate = true;
      this.index.needsUpdate = true;
    }
  }
}
