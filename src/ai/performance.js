// Adaptive quality for phones: pixel ratio and particle budget step down
// when frames run long and recover when there is headroom. Resolution is
// the first lever because it costs the least visual fidelity.
export class PerformanceManager {
  constructor({ isMobile = false, reducedMotion = false } = {}) {
    this.reducedMotion = reducedMotion;
    this.tiers = [
      { dpr: 2.0, particles: 900 },
      { dpr: 1.5, particles: 560 },
      { dpr: 1.15, particles: 340 },
    ];
    this.level = isMobile ? 1 : 0;
    this.samples = [];
    this.cooldown = 1;
    this.lastChangeAt = 0;
  }

  get dpr() {
    const cap = this.tiers[this.level].dpr;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  get particles() {
    return this.tiers[this.level].particles;
  }

  reset() {
    this.samples.length = 0;
  }

  // Returns true when the tier changed and the renderer should re-apply.
  sample(dt) {
    if (!(dt > 0) || dt > 0.2) return false;
    this.samples.push(dt);
    if (this.samples.length < 90) return false;

    let sum = 0;
    for (const s of this.samples) sum += s;
    const avg = sum / this.samples.length;
    this.samples.length = 0;

    if (this.cooldown > 0) {
      this.cooldown -= 1;
      return false;
    }

    const now = performance.now();
    if (now - this.lastChangeAt < 2500) return false;

    const slowBudget = this.reducedMotion ? 0.028 : 0.0205;
    if (avg > slowBudget && this.level < this.tiers.length - 1) {
      this.level += 1;
      this.lastChangeAt = now;
      return true;
    }
    if (avg < 0.0135 && this.level > 0) {
      this.level -= 1;
      this.lastChangeAt = now;
      return true;
    }
    return false;
  }
}
