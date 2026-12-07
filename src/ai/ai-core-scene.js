import * as THREE from 'three';
import { createIcosphere } from './ai-core-geometry.js';
import { coreVertexShader, coreFragmentShader } from './shaders/core.js';
import { createParticleSystem } from './particles.js';
import { Spring } from './springs.js';
import { Pulse } from './pulse.js';

THREE.ColorManagement.enabled = false;

// Two moods of the same body: the core in tide blue, and in dusk violet.
const PALETTES = {
  tide: { deep: 0x04131f, mid: 0x0a4b80, high: 0x64e4ff, rim: 0x3fd0ff, particle: 0x9fe9ff },
  dusk: { deep: 0x0e0a1d, mid: 0x3a2a78, high: 0xc2a4ff, rim: 0x8f7bff, particle: 0xd6caff },
};

export class AICoreScene {
  constructor(container, { performanceManager = null, reducedMotion = false } = {}) {
    this.container = container;
    this.performance = performanceManager;
    this.reducedMotion = reducedMotion;
    this.timeScale = reducedMotion ? 0.45 : 1;
    this.onFrame = null;
    this.time = 0;
    this.raf = 0;
    this.last = 0;
    this.compact = false;
    this.framed = false;
    this.logoMode = false;
    this.uiTop = 0.58;
    this.pulse = new Pulse({ bpm: 72 });

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(this.performance ? this.performance.dpr : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer = renderer;
    container.appendChild(renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
    this.camera.position.set(0, 0, 5.2);

    this.frame = new THREE.Vector3(1.2, 0.78, 0.085);
    this.mediaHalf = new THREE.Vector2(1.0, 0.6);

    this.uniforms = {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uPrep: { value: 0 },
      uRound: { value: 0 },
      uEnergy: { value: 0.15 },
      uAudio: { value: 0 },
      uPulse: { value: 0 },
      uError: { value: 0 },
      uLogo: { value: 0 },
      uFlat: { value: 0 },
      uLogoCut: { value: 0 },
      uLogoMask: { value: null },
      uLogoBlur: { value: null },
      uFrame: { value: this.frame },
      uMediaHalf: { value: this.mediaHalf },
      uDeep: { value: new THREE.Color(PALETTES.tide.deep) },
      uMid: { value: new THREE.Color(PALETTES.tide.mid) },
      uHigh: { value: new THREE.Color(PALETTES.tide.high) },
      uRim: { value: new THREE.Color(PALETTES.tide.rim) },
      uLightKey: { value: new THREE.Vector3(-0.5, 0.75, 0.62).normalize() },
      uLightRim: { value: new THREE.Vector3(0.55, -0.4, 0.72).normalize() },
    };

    this.coreGroup = new THREE.Group();
    this.scene.add(this.coreGroup);

    this.geometry = createIcosphere(5, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: coreVertexShader,
      fragmentShader: coreFragmentShader,
    });
    this.coreMesh = new THREE.Mesh(this.geometry, this.material);
    this.coreMesh.frustumCulled = false;
    this.coreGroup.add(this.coreMesh);

    // The swarm is dense enough to draw a whole mark in points; at rest only
    // a small part of it drifts around the core.
    this.particles = createParticleSystem({ count: 4200, sharedUniforms: this.uniforms });
    this.particles.setCount(this.performance ? Math.min(this.performance.particles, 160) : 160);
    this.coreGroup.add(this.particles.points);

    this.paletteTarget = {
      deep: new THREE.Color(),
      mid: new THREE.Color(),
      high: new THREE.Color(),
      rim: new THREE.Color(),
      particle: new THREE.Color(),
    };
    this.paletteName = 'tide';
    this.setPalette('tide', true);

    this.pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    this.rotY = new Spring(0, { stiffness: 42, damping: 13 });
    this.rotX = new Spring(0, { stiffness: 42, damping: 13 });
    this.distance = new Spring(5.2, { stiffness: 30, damping: 12.5 });

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', this.resize);
    this.onVisibility = this.onVisibility.bind(this);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.resize();
    this.last = performance.now();
    this.tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this.tick);
  }

  setPointer(nx, ny) {
    this.pointer.targetX = Math.max(-1, Math.min(1, nx));
    this.pointer.targetY = Math.max(-1, Math.min(1, ny));
  }

  // How much of the screen the body may use, above the chat and its controls.
  setUiTop(fraction) {
    this.uiTop = Math.max(0.3, Math.min(0.92, fraction));
  }

  // In the logo the whole swarm gathers and draws the mark in points.
  setLogoMode(on) {
    this.logoMode = !!on;
    const idle = this.performance ? Math.min(this.performance.particles, 160) : 160;
    this.particles.setCount(on ? this.particles.count : idle);
  }

  setPalette(name, immediate = false) {
    const palette = PALETTES[name] ?? PALETTES.tide;
    this.paletteName = PALETTES[name] ? name : 'tide';
    this.paletteTarget.deep.set(palette.deep);
    this.paletteTarget.mid.set(palette.mid);
    this.paletteTarget.high.set(palette.high);
    this.paletteTarget.rim.set(palette.rim);
    this.paletteTarget.particle.set(palette.particle);
    if (immediate) {
      this.uniforms.uDeep.value.copy(this.paletteTarget.deep);
      this.uniforms.uMid.value.copy(this.paletteTarget.mid);
      this.uniforms.uHigh.value.copy(this.paletteTarget.high);
      this.uniforms.uRim.value.copy(this.paletteTarget.rim);
      this.particles.uniforms.uColor.value.copy(this.paletteTarget.particle);
    }
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (!width || !height) return;
    this.compact = width < 760 || width / height < 0.85;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  applyQuality() {
    if (!this.performance) return;
    this.renderer.setPixelRatio(this.performance.dpr);
    // A quality drop must not thin a mark that is being drawn in points: the
    // logo keeps its whole swarm, and the idle count is restored after it.
    if (!this.logoMode) this.particles.setCount(this.performance.particles);
    this.resize();
  }

  onVisibility() {
    if (document.hidden) {
      this.pause();
    } else {
      this.resume();
    }
  }

  pause() {
    if (!this.raf) return;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.performance) this.performance.reset();
  }

  resume() {
    if (this.raf || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  tick(now) {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, Math.max(0.0005, (now - this.last) / 1000));
    this.last = now;

    if (this.onFrame) this.onFrame(dt);

    this.time += dt * this.timeScale;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uPulse.value = this.pulse.step(dt, {
      energy: this.uniforms.uEnergy.value,
      audio: this.uniforms.uAudio.value,
      reducedMotion: this.reducedMotion,
    });

    this.updatePointer(dt);
    this.updatePalette(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    if (this.performance && this.performance.sample(dt)) this.applyQuality();
  }

  updatePointer(dt) {
    const k = 1 - Math.exp(-8 * dt);
    this.pointer.x += (this.pointer.targetX - this.pointer.x) * k;
    this.pointer.y += (this.pointer.targetY - this.pointer.y) * k;

    const morph = this.uniforms.uMorph.value;
    const sway = 1 - THREE.MathUtils.smoothstep(morph, 0.15, 0.72);
    this.rotY.step(dt, this.pointer.x * 0.16 * sway);
    this.rotX.step(dt, -this.pointer.y * 0.1 * sway);

    const t = this.time;
    // A mark is a flat sign, so it is always shown square to the camera: the
    // sway and the pointer's lean fade out as the plate comes up.
    const sign = 1 - THREE.MathUtils.smoothstep(this.uniforms.uFlat.value, 0.05, 0.4);
    this.coreGroup.rotation.y = (this.rotY.value + Math.sin(t * 0.17) * 0.05 * sway) * sign;
    this.coreGroup.rotation.x = (this.rotX.value + Math.sin(t * 0.12 + 1.3) * 0.018 * sway) * sign;

    this.uniforms.uLightKey.value
      .set(-0.5 + this.pointer.x * 0.45, 0.72 + this.pointer.y * 0.22, 0.62)
      .normalize();
    this.uniforms.uLightRim.value
      .set(0.55 + this.pointer.x * 0.2, -0.4 - this.pointer.y * 0.15, 0.72)
      .normalize();
  }

  updatePalette(dt) {
    const k = 1 - Math.exp(-3.2 * dt);
    const u = this.uniforms;
    u.uDeep.value.lerp(this.paletteTarget.deep, k);
    u.uMid.value.lerp(this.paletteTarget.mid, k);
    u.uHigh.value.lerp(this.paletteTarget.high, k);
    u.uRim.value.lerp(this.paletteTarget.rim, k);
    this.particles.uniforms.uColor.value.lerp(this.paletteTarget.particle, k);
  }

  updateCamera(dt) {
    const u = this.uniforms;
    const morph = u.uMorph.value;
    const half = u.uFrame.value;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const aspect = Math.max(0.3, this.camera.aspect);
    // The chat and its controls hold the bottom of the screen, so the body is
    // fitted into the part above them, and centred in it at every size.
    const freeH = Math.max(0.3, Math.min(0.92, this.uiTop));
    const padY = 0.42;
    const padX = 0.28;

    const frameDist = Math.max(
      (half.y + padY) / (tanHalf * freeH),
      (half.x + padX) / (tanHalf * aspect),
    ) * 1.06;
    const coreHalf = 1.1;
    const coreDist = Math.max(
      coreHalf / (0.78 * tanHalf * freeH),
      coreHalf / (0.68 * tanHalf * aspect),
    );
    const blend = THREE.MathUtils.smoothstep(morph, 0.02, 0.85);

    const target = coreDist + (frameDist - coreDist) * blend;
    // The very first frame is framed at once, so the body never starts
    // oversized and eases down while the spring catches up.
    if (this.framed) this.distance.step(dt, target);
    else {
      this.distance.snap(target);
      this.framed = true;
    }
    this.camera.position.set(0, 0, this.distance.value);
    const lift = -this.distance.value * tanHalf * (1 - freeH);
    this.camera.lookAt(0, lift, 0);
  }

  dispose() {
    this.pause();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('orientationchange', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.geometry.dispose();
    this.material.dispose();
    this.particles.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
