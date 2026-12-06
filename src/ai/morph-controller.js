import { Spring } from './springs.js';
import { AIState } from './animation-state.js';
import { frameExtentsFor } from './ai-core-geometry.js';

const ENERGY_BY_STATE = {
  [AIState.IDLE]: 0.14,
  [AIState.LISTENING]: 0.62,
  [AIState.THINKING]: 0.82,
  [AIState.PROCESSING]: 0.64,
  [AIState.SPEAKING]: 0.72,
  [AIState.TEXT_RESPONSE]: 0.32,
  [AIState.IMAGE_PREPARATION]: 0.92,
  [AIState.MORPHING_TO_IMAGE]: 0.85,
  [AIState.IMAGE_DISPLAY]: 0.22,
  [AIState.VIDEO_PREPARATION]: 0.92,
  [AIState.MORPHING_TO_VIDEO]: 0.85,
  [AIState.VIDEO_PLAYING]: 0.3,
  [AIState.MEDIA_PAUSED]: 0.18,
  [AIState.MORPHING_TO_CORE]: 0.5,
  [AIState.ERROR]: 0.95,
};

// Drives the whole transformation with springs and a small phase machine:
// prep -> expand -> settle -> media -> contract. The same object writes the
// shader uniforms, so the geometry, material, particles and camera always
// agree on where the shape is in time.
export class MorphController {
  constructor({ scene, mediaFrame, state, reducedMotion = false }) {
    this.scene = scene;
    this.mediaFrame = mediaFrame;
    this.state = state;
    this.reducedMotion = reducedMotion;
    this.pad = 0.085;

    this.morph = new Spring(0, { stiffness: 76, damping: 17.5 });
    this.prep = new Spring(0, { stiffness: 92, damping: 19 });
    this.frameW = new Spring(1.18, { stiffness: 68, damping: 17 });
    this.frameH = new Spring(0.78, { stiffness: 68, damping: 17 });
    this.depth = new Spring(0.085, { stiffness: 58, damping: 16 });
    this.energy = new Spring(0.15, { stiffness: 26, damping: 9 });
    this.audio = new Spring(0, { stiffness: 34, damping: 11 });
    this.error = new Spring(0, { stiffness: 30, damping: 10 });

    this.phase = 'idle';
    this.mode = 'core';
    this.asset = null;
    this.assetKind = null;
    this.prepTime = 0;
    this.token = 0;
    this.micLevel = 0;
    this.errorTimer = 0;

    this.mediaFrame.on('play', () => {
      if (this.mode === 'media' && this.assetKind === 'video') this.state.set(AIState.VIDEO_PLAYING);
    });
    this.mediaFrame.on('pause', () => {
      if (this.mode === 'media' && this.assetKind === 'video' && !this.mediaFrame.isEnded) {
        this.state.set(AIState.MEDIA_PAUSED);
      }
    });
    this.mediaFrame.on('ended', () => {
      if (this.mode === 'media') this.dismiss();
    });
    this.mediaFrame.on('error', () => {
      if (this.mode === 'media') this.fail('The media stopped playing.');
    });

    const initial = frameExtentsFor(16 / 9, { pad: this.pad });
    this.frameW.snap(initial.halfW);
    this.frameH.snap(initial.halfH);
    this.depth.snap(initial.halfD);
    this.writeUniforms();
  }

  get isDisplayed() {
    return this.mode === 'media';
  }

  setMicLevel(level) {
    this.micLevel = Math.max(0, Math.min(1, level));
  }

  setAspect(aspect) {
    const extents = frameExtentsFor(aspect, { pad: this.pad });
    this.frameW.target = extents.halfW;
    this.frameH.target = extents.halfH;
    this.depth.target = extents.halfD;
  }

  async presentMedia(media) {
    if (!media?.url) return false;
    const token = ++this.token;
    this.state.set(media.kind === 'video' ? AIState.VIDEO_PREPARATION : AIState.IMAGE_PREPARATION, {
      url: media.url,
    });

    let asset;
    try {
      asset = await this.mediaFrame.prepare(media);
    } catch (error) {
      if (token === this.token) {
        this.fail(error instanceof Error ? error.message : 'That media could not be loaded.');
      }
      return false;
    }
    if (token !== this.token) {
      this.mediaFrame.discard(asset);
      return false;
    }

    this.asset = asset;
    this.assetKind = asset.kind;
    this.setAspect(asset.aspect);

    if (this.phase === 'idle' || this.phase === 'contract') {
      this.startForward(asset);
    } else {
      // The display is already forming or standing: swap the content in
      // place, crossfading only when it is visible.
      const crossfade = this.mode === 'media' || this.phase === 'settle';
      this.mediaFrame.mount(asset, { reveal: crossfade, fade: crossfade });
      if (this.mode === 'media') this.state.set(this.displayState());
    }
    return true;
  }

  startForward(asset) {
    this.phase = 'prep';
    this.mode = 'preparing';
    this.prepTime = 0;
    this.prep.target = 1;
    this.mediaFrame.mount(asset, { reveal: false });
    this.setAspect(asset.aspect);
    this.state.set(asset.kind === 'video' ? AIState.VIDEO_PREPARATION : AIState.IMAGE_PREPARATION);
  }

  dismiss() {
    if (this.phase === 'idle') return;
    this.token += 1;
    this.mediaFrame.conceal();
    this.phase = 'contract';
    this.mode = 'returning';
    this.morph.target = 0;
    this.prep.target = 0;
    this.state.set(AIState.MORPHING_TO_CORE);
  }

  displayState() {
    if (this.assetKind === 'video') {
      return this.mediaFrame.isPlaying ? AIState.VIDEO_PLAYING : AIState.MEDIA_PAUSED;
    }
    return AIState.IMAGE_DISPLAY;
  }

  fail(message) {
    this.token += 1;
    this.failMessage = message;
    this.state.set(AIState.ERROR, { message });
    this.errorTimer = 3.4;
    this.mediaFrame.conceal();
    if (this.phase !== 'idle' && this.phase !== 'contract') {
      this.phase = 'contract';
      this.morph.target = 0;
      this.prep.target = 0;
    }
    this.mode = 'core';
  }

  update(dt, { speechLevel = 0 } = {}) {
    this.energy.step(dt, ENERGY_BY_STATE[this.state.current] ?? 0.2);
    this.audio.step(dt, Math.min(1, Math.max(speechLevel, this.micLevel)));
    this.error.step(dt, this.state.current === AIState.ERROR ? 1 : 0);

    if (this.state.current === AIState.ERROR && this.errorTimer > 0) {
      this.errorTimer -= dt;
      if (this.errorTimer <= 0 && this.phase === 'idle') this.state.set(AIState.IDLE);
    }

    if (this.phase === 'prep') {
      this.prepTime += dt;
      if (this.prepTime > 0.36 && this.prep.value > 0.6) {
        this.phase = 'expand';
        this.morph.target = 1;
        this.prep.target = 0.22;
        this.state.set(this.assetKind === 'video' ? AIState.MORPHING_TO_VIDEO : AIState.MORPHING_TO_IMAGE);
      }
    } else if (this.phase === 'expand') {
      if (this.morph.value > 0.92) {
        this.phase = 'settle';
        this.mediaFrame.reveal();
      }
    } else if (this.phase === 'settle') {
      if (this.mediaFrame.opacity > 0.7) {
        this.phase = 'media';
        this.mode = 'media';
        this.state.set(this.displayState());
      }
    } else if (this.phase === 'contract') {
      if (this.morph.value < 0.015 && this.mediaFrame.opacity < 0.02) {
        this.mediaFrame.unmount();
        this.asset = null;
        this.assetKind = null;
        this.phase = 'idle';
        this.mode = 'core';
        this.morph.snap(0);
        if (this.state.current === AIState.ERROR) {
          if (this.errorTimer <= 0) this.state.set(AIState.IDLE);
        } else if (this.state.current !== AIState.LISTENING && this.state.current !== AIState.SPEAKING) {
          this.state.set(AIState.IDLE);
        }
      }
    }

    this.morph.step(dt);
    this.prep.step(dt);
    this.frameW.step(dt);
    this.frameH.step(dt);
    this.depth.step(dt);

    this.mediaFrame.update(dt, {
      mediaHalfW: Math.max(0.04, this.frameW.value - this.pad),
      mediaHalfH: Math.max(0.04, this.frameH.value - this.pad),
      depth: this.depth.value,
    });

    this.writeUniforms();
  }

  writeUniforms() {
    const u = this.scene.uniforms;
    u.uMorph.value = this.morph.value;
    u.uPrep.value = this.prep.value;
    u.uRound.value = Math.min(1, this.morph.value * 1.15);
    u.uEnergy.value = this.energy.value;
    u.uAudio.value = this.audio.value;
    u.uError.value = this.error.value;
    u.uFrame.value.set(this.frameW.value, this.frameH.value, this.depth.value);
    u.uMediaHalf.value.set(
      Math.max(0.03, this.frameW.value - this.pad),
      Math.max(0.03, this.frameH.value - this.pad),
    );
  }
}
