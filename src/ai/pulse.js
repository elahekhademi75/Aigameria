// The core's heartbeat. A real beat is two thumps (lub-dub) followed by a
// rest, not a sine, and it quickens while the AI thinks or speaks. The shape,
// the light and the particles all read the same number, so the brain visibly
// beats instead of merely glowing.
export class Pulse {
  constructor({ bpm = 54 } = {}) {
    this.bpm = bpm;
    this.phase = 0;
    this.value = 0;
    this.strength = 0.6;
  }

  // Returns the beat to show (0..1), already scaled by how alive the AI is.
  step(dt, { energy = 0.15, audio = 0, reducedMotion = false } = {}) {
    const target = 46 + 58 * energy + 36 * audio;
    this.bpm += (target - this.bpm) * (1 - Math.exp(-1.6 * dt));
    this.phase = (this.phase + (dt * this.bpm) / 60) % 1;

    const p = this.phase;
    const lub = Math.exp(-((p - 0.1) * (p - 0.1)) / (0.05 * 0.05));
    const dub = Math.exp(-((p - 0.27) * (p - 0.27)) / (0.06 * 0.06));
    const echo = Math.exp(-((p - 0.56) * (p - 0.56)) / (0.12 * 0.12));
    this.value = Math.min(1, lub + dub * 0.62 + echo * 0.18);
    this.strength = (0.55 + 0.45 * energy) * (reducedMotion ? 0.4 : 1);
    return this.value * this.strength;
  }
}
