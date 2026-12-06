// Critically-damped-ish springs stepped with a fixed substep, so animation
// stays stable and frame-rate independent. This is the same physics model
// react-spring uses, kept local because the project has no React.
export class Spring {
  constructor(value = 0, { stiffness = 80, damping = 16, precision = 0.0004 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
    this.precision = precision;
  }

  step(dt, target = this.target) {
    this.target = target;
    let remaining = Math.min(Math.max(dt, 0), 1 / 20);
    const substep = 1 / 180;
    while (remaining > 0) {
      const h = Math.min(remaining, substep);
      const accel = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
      remaining -= h;
    }
    if (Math.abs(this.value - this.target) < this.precision && Math.abs(this.velocity) < this.precision) {
      this.value = this.target;
      this.velocity = 0;
    }
    return this.value;
  }

  snap(value) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }
}

export const damp = (current, target, lambda, dt) =>
  current + (target - current) * (1 - Math.exp(-lambda * Math.max(0, dt)));
