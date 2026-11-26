import { clamp } from '../track/roadMath';

const DECAY = 13;
const FREQUENCY = 13;
const MAX_LEAN = .15;

/** Render-only suspension, solved for a constant lateral load over each frame. */
export class BodyRoll {
  angle = 0;
  private velocity = 0;

  reset() {
    this.angle = 0;
    this.velocity = 0;
  }

  recover(side: number) {
    // Rebound on the side that was loaded through the edge skim.
    this.takeLoad(side, 1.05);
  }

  takeLoad(direction: number, strength: number) {
    this.velocity = clamp(this.velocity - direction * strength, -1.2, 1.2);
  }

  update(turnRate: number, speed: number, dt: number) {
    const target = clamp(-turnRate * speed * .007, -MAX_LEAN, MAX_LEAN);
    const difference = this.angle - target;
    const sine = Math.sin(FREQUENCY * dt);
    const cosine = Math.cos(FREQUENCY * dt);
    const fade = Math.exp(-DECAY * dt);
    const response = (this.velocity + DECAY * difference) / FREQUENCY;
    const displacement = difference * cosine + response * sine;
    this.angle = clamp(target + fade * displacement, -MAX_LEAN, MAX_LEAN);
    this.velocity = fade * (FREQUENCY * (response * cosine - difference * sine) - DECAY * displacement);
  }
}
