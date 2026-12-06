import { Spring } from './springs.js';
import {
  LOGO_KINDS,
  LOGO_LABELS,
  createLogoArt,
  drawLogo,
  contourTargets,
  disposeLogoArt,
} from './logo-art.js';

const HOLD_SECONDS = 2.6;

const smooth = (edge0, edge1, x) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

// Shows the core as each logo in turn. A change never passes through the
// sphere: the plate stays flat, its cut fades out, the next mask and particle
// targets load while the plate is blank, then the cut returns.
export class LogoCycle {
  constructor({ scene, particles, onChange = null }) {
    this.scene = scene;
    this.particles = particles;
    this.onChange = onChange;
    this.art = createLogoArt(384);
    this.spring = new Spring(0, { stiffness: 58, damping: 14 });
    this.cut = new Spring(1, { stiffness: 70, damping: 15 });
    this.active = false;
    this.swapping = false;
    this.timer = 0;
    this.index = -1;

    scene.uniforms.uLogoMask.value = this.art.sharpTexture;
    scene.uniforms.uLogoBlur.value = this.art.blurTexture;
    this.advance();
    this.writeUniforms(0, 1);
  }

  get isOn() {
    return this.active;
  }

  get label() {
    return this.index >= 0 ? LOGO_LABELS[this.index] : '';
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.swapping = false;
    this.timer = 0;
    this.onChange?.(this.label);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.swapping = false;
    this.onChange?.(null);
  }

  advance() {
    this.index = (this.index + 1) % LOGO_KINDS.length;
    drawLogo(this.art, LOGO_KINDS[this.index]);
    this.particles.setLogoTargets(contourTargets(this.art.sharp, this.particles.count));
    if (this.active) this.onChange?.(this.label);
  }

  update(dt) {
    if (this.active) {
      this.timer += dt;
      if (!this.swapping && this.timer > HOLD_SECONDS) this.swapping = true;
      if (this.swapping && this.cut.value < 0.03) {
        this.advance();
        this.swapping = false;
        this.timer = 0;
      }
    }
    const logo = this.spring.step(dt, this.active ? 1 : 0);
    const cut = this.cut.step(dt, this.swapping ? 0 : 1);
    this.writeUniforms(logo, cut);
    return logo;
  }

  writeUniforms(logo, cut = 1) {
    const u = this.scene.uniforms;
    u.uLogo.value = logo;
    u.uFlat.value = smooth(0, 0.7, logo);
    u.uLogoCut.value = smooth(0.7, 1, logo) * cut;
  }

  dispose() {
    disposeLogoArt(this.art);
  }
}
