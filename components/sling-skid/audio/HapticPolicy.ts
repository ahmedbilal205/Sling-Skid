export type HapticStrength = 1 | 2 | 3;
/** Coalesces each dispatch pass and drops repetitive light pulses. */
export class HapticPolicy {
  private pending = 0;
  private lastTime = -Infinity;
  private lastStrength = 0;
  queue(strength: HapticStrength) { this.pending = Math.max(this.pending, strength); }
  clear() { this.pending = 0; }
  take(now: number): HapticStrength | null {
    const strength = this.pending; this.pending = 0;
    if (!strength || (now - this.lastTime < .16 && strength <= this.lastStrength)) return null;
    this.lastTime = now; this.lastStrength = strength; return strength as HapticStrength;
  }
}
