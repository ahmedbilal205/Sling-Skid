import type { CrashContact } from '../store/types';
import { endsFenceRun, FENCE_POST_OFFSET, type RoadsideItem } from '../track/roadsidePlacement';
import { WHEELS } from '../track/wheelContacts';

export type LoosePart = { kind: 'Splinter' | 'Bale'; x: number; y: number; z: number; vx: number; vy: number; vz: number; angle: number; roll: number; spin: number };
export type Damage = { time: number; direction: number; hard: boolean };
type PostLean = { along: number; across: number };
export type WreckSkid = { x: number; z: number; angle: number; length: number; width: number; wheel: typeof WHEELS[number]['name']; time: number };
export const WRECK_STEP = 1 / 120;
export const WRECK_SKID_LIMIT = 192;
const FLOOR = .56;
const CHASSIS_CONTACTS = [1.15, 0, -1.15];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Post-failure presentation only. Fixed ticks never write back to the driving engine. */
export class Wreck {
  x: number; z: number; heading: number; vx: number; vz: number;
  y = FLOOR; pitch = 0; roll = 0; vy = 0; pitchRate = 0; rollRate: number; yawRate: number;
  time = 0; travel = 0; impact = 0; lastImpactTime = -10; tipped = false; restRoll = 0;
  damage = new Map<string, Damage>();
  readonly fencePostsHit = new Map<string, PostLean>();
  loose: LoosePart[] = [];
  readonly skids: WreckSkid[] = [];
  private readonly wheels = WHEELS.map(wheel => ({ ...wheel, x: 0, z: 0, height: 0, pitchLever: 0, rollLever: 0,
    sliding: false, lastX: 0, lastZ: 0 }));
  private readonly fenceEnds: ReadonlySet<string>;
  constructor(readonly contact: CrashContact, readonly scenery: RoadsideItem[]) {
    this.x = contact.x; this.z = contact.z; this.heading = contact.heading;
    this.vx = contact.velocity.x; this.vz = contact.velocity.z;
    this.rollRate = contact.side * Math.min(2.4, .3 + Math.abs(contact.lateralSpeed) * .16);
    this.yawRate = contact.turnRate + contact.side * Math.min(1.8, .18 + Math.abs(contact.lateralSpeed) * .1);
    this.vy = Math.min(1.8, Math.abs(contact.lateralSpeed) * .10);
    const ids = new Set(scenery.map(p => p.id));
    this.fenceEnds = new Set(scenery.filter(p => p.kind === 'fence' && endsFenceRun(p, ids)).map(p => p.id));
  }
  private debris(kind: LoosePart['kind'], x: number, z: number, angle: number, speed: number, vx = this.vx, vz = this.vz) {
    if (this.loose.length >= 16) return;
    this.loose.push({ kind, x, z, y: kind === 'Bale' ? 0 : .8, vx: vx * .35, vz: vz * .35,
      vy: kind === 'Bale' ? .6 : Math.min(4, speed * .24), angle, roll: 0, spin: Math.min(7,speed * .4) });
  }
  private breakRails(prop: RoadsideItem, speed: number) {
    const ux = Math.cos(prop.angle), uz = Math.sin(prop.angle);
    this.debris('Splinter', prop.x + ux * .65, prop.z + uz * .65, prop.angle, speed);
    this.debris('Splinter', prop.x - ux * .65, prop.z - uz * .65, prop.angle + .4, speed * .8);
  }
  private applyImpact(into: number, nx: number, nz: number, fore: number, strength: number, canTip: boolean, sign: number) {
    const forwardX = Math.cos(this.heading), forwardZ = Math.sin(this.heading);
    const across = forwardX * nz - forwardZ * nx;
    const speed = Math.hypot(this.vx, this.vz);
    if (into > 2 && (this.lastImpactTime !== this.time || into > this.impact)) {
      this.impact = into;
      this.lastImpactTime = this.time;
    }
    const impulse = into * strength;
    this.vx += nx * impulse; this.vz += nz * impulse;
    this.yawRate += clamp(fore * across * impulse * .13,-2,2);
    if (!this.tipped && canTip && speed > 11 && into > 7 && Math.abs(across) > .48) {
      this.tipped = true;
      this.rollRate = (Math.sign(across) || sign) * Math.min(12, into * .63);
      this.restRoll = Math.sign(this.rollRate) * (into > 12 ? Math.PI : Math.PI/2);
      this.vy = Math.min(3.4,into*.25);
    } else {
      this.rollRate += sign * Math.min(2, impulse * .18);
      this.pitchRate += clamp(fore * impulse * .12,-1.5,1.5);
    }
  }
  private hitFencePost(prop: RoadsideItem, end: boolean, forwardX: number, forwardZ: number) {
    const id = end ? prop.id + '/end' : prop.id;
    if (this.fencePostsHit.has(id)) return false;
    const angleX = Math.cos(prop.angle), angleZ = Math.sin(prop.angle);
    const offset = end ? FENCE_POST_OFFSET : -FENCE_POST_OFFSET;
    const x = prop.x + angleX * offset, z = prop.z + angleZ * offset;
    for (const fore of CHASSIS_CONTACTS) {
      const dx = this.x + fore * forwardX - x, dz = this.z + fore * forwardZ - z;
      const distance = Math.hypot(dx, dz);
      if (distance > .86 || distance < 1e-6) continue;
      const nx = dx / distance, nz = dz / distance;
      const into = Math.max(0, -this.vx * nx - this.vz * nz);
      if (into <= 2) continue;
      const across = angleX * nz - angleZ * nx;
      const sign = Math.sign(across) || 1;
      const lean = Math.min(.42, (into - 2) * .055);
      this.fencePostsHit.set(id, { along: (angleX * nx + angleZ * nz) * lean, across: -across * lean });
      const hard = into > 4.5;
      const old = this.damage.get(prop.id);
      if (hard && !old?.hard) this.breakRails(prop, Math.hypot(this.vx, this.vz));
      if (!old || (hard && !old.hard)) this.damage.set(prop.id, { time: this.time, direction: sign, hard });
      this.applyImpact(into, nx, nz, fore, .72, true, sign);
      return true;
    }
    return false;
  }
  private hitScenery() {
    const forwardX = Math.cos(this.heading), forwardZ = Math.sin(this.heading);
    for (const prop of this.scenery) {
      if (Math.abs(prop.x - this.x) > 4.6 || Math.abs(prop.z - this.z) > 4.6) continue;
      if (!['fence', 'gate', 'wall', 'bale'].includes(prop.kind)) continue;
      // A damaged rail no longer resists motion. The posts can still catch the chassis.
      if (prop.kind === 'fence' &&
          (this.hitFencePost(prop, false, forwardX, forwardZ) ||
            (this.fenceEnds.has(prop.id) && this.hitFencePost(prop, true, forwardX, forwardZ)))) continue;
      if (this.damage.has(prop.id)) continue;
      const ux = Math.cos(prop.angle), uz = Math.sin(prop.angle);
      // Three overlapping discs cover the chassis. Test against the actual oriented panel.
      for (const fore of CHASSIS_CONTACTS) {
        const dx = this.x + fore * forwardX - prop.x, dz = this.z + fore * forwardZ - prop.z;
        const along = dx * ux + dz * uz, across = -dx * uz + dz * ux;
        const ends = Math.max(0, Math.abs(along) - (prop.kind === 'bale' ? .72 : 1.78));
        const sides = Math.max(0, Math.abs(across) - (prop.kind === 'bale' ? .76 : .12));
        if (ends * ends + sides * sides > .72 ** 2) continue;
        const sign = Math.sign(across) || 1, nx = -uz * sign, nz = ux * sign;
        const speed = Math.hypot(this.vx, this.vz);
        const into = Math.max(0, -this.vx * nx - this.vz * nz);
        const hard = into > 4.5;
        this.damage.set(prop.id, { time: this.time, direction: sign, hard });
        if (prop.kind === 'bale') this.debris('Bale', prop.x, prop.z, prop.angle, speed);
        if (prop.kind === 'fence' && hard) this.breakRails(prop, speed);
        this.applyImpact(into, nx, nz, fore, prop.kind === 'wall' ? 1.18 : .47, prop.kind === 'wall', sign);
        break;
      }
    }
  }
  private positionWheels() {
    const dx = Math.cos(this.heading), dz = Math.sin(this.heading);
    const pitchCos = Math.cos(this.pitch), pitchSin = Math.sin(this.pitch);
    const rollCos = Math.cos(this.roll), rollSin = Math.sin(this.roll);
    for (const wheel of this.wheels) {
      // Same local axes, centre and rotation order as the rendered chassis.
      const across = -wheel.side * rollCos + FLOOR * rollSin;
      const up = -wheel.side * rollSin - FLOOR * rollCos;
      const forward = up * pitchSin + wheel.fore * pitchCos;
      wheel.x = this.x + forward * dx + across * dz;
      wheel.z = this.z + forward * dz - across * dx;
      wheel.height = this.y + up * pitchCos - wheel.fore * pitchSin;
      wheel.pitchLever = -forward;
      wheel.rollLever = across * pitchCos;
    }
  }
  private recordSkids() {
    if (this.skids.length >= WRECK_SKID_LIMIT) return;
    const moving = Math.hypot(this.vx, this.vz) > 1.5;
    for (const wheel of this.wheels) {
      if (wheel.height > .1 || !moving) { wheel.sliding = false; continue; }
      const dx = wheel.x - wheel.lastX, dz = wheel.z - wheel.lastZ;
      const length = Math.hypot(dx, dz);
      if (wheel.sliding && length < .28) continue;
      if (wheel.sliding && this.skids.length < WRECK_SKID_LIMIT) {
        this.skids.push({ x: (wheel.x + wheel.lastX) * .5, z: (wheel.z + wheel.lastZ) * .5, angle: Math.atan2(dz, dx),
          length: length + .026, width: .12 + clamp((.1 - wheel.height) * .65, 0, .09), wheel: wheel.name, time: this.time });
      }
      wheel.sliding = true;
      wheel.lastX = wheel.x; wheel.lastZ = wheel.z;
    }
  }
  step() {
    const dt = WRECK_STEP;
    this.time += dt;
    this.x += this.vx * dt; this.z += this.vz * dt; this.heading += this.yawRate * dt;
    this.travel += Math.hypot(this.vx, this.vz) * dt;
    this.hitScenery();
    // Four damped suspension contacts under a rigid body, plus a body support when tipped.
    let lift = -12, pitchTorque = 0, rollTorque = 0;
    this.positionWheels();
    for (const wheel of this.wheels) {
      if (wheel.height > .10 || this.tipped) continue;
      const rate = this.vy + wheel.pitchLever * this.pitchRate + wheel.rollLever * this.rollRate;
      const force = Math.max(0, 3 - wheel.height * 84 - rate * 5);
      lift += force; pitchTorque += wheel.pitchLever * force; rollTorque += wheel.rollLever * force;
    }
    if (this.tipped) {
      const support = FLOOR + .40 * Math.abs(Math.sin(this.roll));
      if (this.y < support) lift += (support - this.y) * 165 - this.vy * 10;
      rollTorque = (this.restRoll - this.roll) * 22 - this.rollRate * 4;
    }
    this.vy += lift * dt; this.y += this.vy * dt;
    this.pitchRate = (this.pitchRate + pitchTorque * dt) * Math.exp(-2 * dt);
    this.rollRate = (this.rollRate + rollTorque * dt) * Math.exp(-1.4 * dt);
    this.pitch += this.pitchRate * dt; this.roll += this.rollRate * dt;
    const drag = Math.exp(-1.95 * dt);
    this.vx *= drag; this.vz *= drag; this.yawRate *= Math.exp(-2.2 * dt);
    this.positionWheels();
    this.recordSkids();
    for (const part of this.loose) {
      part.x += part.vx * dt; part.z += part.vz * dt; part.y += part.vy * dt;
      part.vy -= 12 * dt;
      if (part.y < 0) { part.y = 0; part.vy *= -.21; part.spin *= .97; }
      part.vx *= drag; part.vz *= drag; part.roll += (part.kind === 'Bale' ? -(part.vx*Math.cos(part.angle)+part.vz*Math.sin(part.angle))/.86 : part.spin)*dt;
      if (part.kind === 'Splinter') for (const bale of this.scenery) {
        if (bale.kind === 'bale' && !this.damage.has(bale.id) && Math.hypot(part.x-bale.x, part.z-bale.z) < .95 && part.y < 1.5) {
          this.damage.set(bale.id, {time:this.time,direction:1,hard:false});
          this.debris('Bale',bale.x,bale.z,bale.angle,Math.hypot(part.vx,part.vz),part.vx,part.vz);
        }
      }
    }
  }
  advanceTo(seconds: number) {
    const tick = Math.round(Math.min(2, seconds) / WRECK_STEP);
    while (Math.round(this.time / WRECK_STEP) < tick) this.step();
  }
}
