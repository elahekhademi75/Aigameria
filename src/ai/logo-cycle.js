import { Spring } from './springs.js';
import {
  LOGO_KINDS,
  LOGO_LABELS,
  createLogoArt,
  drawLogo,
  fillTargets,
  disposeLogoArt,
} from './logo-art.js';

// How long a mark is held, and how long the core rests between marks.
const HOLD_SECONDS = 3.2;
const REST_SECONDS = 2.2;

const smooth = (edge0, edge1, x) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

// Shows the core as each of the marks in turn, on its own, while it is idle.
// A change never passes through the core's own shape: the plate stays flat,
// its cut closes, the next mask and particle targets load while the plate is
// blank, then the cut opens again.
export class LogoCycle {
  constructor({ scene, particles, onChange = null }) {
    this.scene = scene;
    this.particles = particles;
    this.onChange = onChange;
    this.art = createLogoArt(384);
    this.spring = new Spring(0, { stiffness: 130, damping: 21 });
    this.cut = new Spring(1, { stiffness: 150, damping: 23 });
    this.phase = 'rest';
    this.timer = 0;
    this.index = -1;

    scene.uniforms.uLogoMask.value = this.art.sharpTexture;
    scene.uniforms.uLogoBlur.value = this.art.blurTexture;
    this.advance();
    this.writeUniforms(0, 0);
  }

  get isOn() {
    return this.phase !== 'rest';
  }

  get label() {
    return this.index >= 0 ? LOGO_LABELS[this.index] : '';
  }

  // The gallery stops while the core has something else to do.
  hold() {
    this.phase = 'rest';
    this.timer = 0;
  }

  advance() {
    this.index = (this.index + 1) % LOGO_KINDS.length;
    drawLogo(this.art, LOGO_KINDS[this.index]);
    this.particles.setLogoTargets(fillTargets(this.art.sharp, this.particles.count));
    this.scene.setLogoMode(true);
    this.onChange?.(this.label);
  }

  update(dt) {
    this.timer += dt;
    if (this.phase === 'rest') {
      if (this.timer > REST_SECONDS) {
        this.timer = 0;
        this.advance();
        this.phase = 'show';
      }
    } else if (this.phase === 'show') {
      if (this.timer > HOLD_SECONDS) {
        this.timer = 0;
        this.phase = 'fade';
      }
    } else if (this.cut.value < 0.03) {
      this.phase = 'rest';
      this.timer = 0;
      this.scene.setLogoMode(false);
      this.onChange?.(null);
    }

    const logo = this.spring.step(dt, this.phase === 'show' || this.phase === 'fade' ? 1 : 0);
    const cut = this.cut.step(dt, this.phase === 'fade' || this.phase === 'rest' ? 0 : 1);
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
