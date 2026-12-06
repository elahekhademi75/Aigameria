import * as THREE from 'three';
import { createIcosphere } from './ai-core-geometry.js';
import { coreVertexShader, coreFragmentShader } from './shaders/core.js';
import { createParticleSystem } from './particles.js';
import { createGlowTexture } from './glow.js';
import { Spring } from './springs.js';

THREE.ColorManagement.enabled = false;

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

    this.particles = createParticleSystem({ count: 900, sharedUniforms: this.uniforms });
    this.particles.setCount(this.performance ? this.performance.particles : 900);
    this.coreGroup.add(this.particles.points);

    this.glowTexture = createGlowTexture();
    this.glowMaterial = new THREE.SpriteMaterial({
      map: this.glowTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      opacity: 0.5,
      color: PALETTES.tide.rim,
    });
    this.glow = new THREE.Sprite(this.glowMaterial);
    this.glow.scale.set(6, 6, 1);
    this.glow.position.set(0, 0, -2);
    this.scene.add(this.glow);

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
    this.particles.setCount(this.performance.particles);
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

    this.updatePointer(dt);
    this.updatePalette(dt);
    this.updateCamera(dt);
    this.updateGlow();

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
    this.coreGroup.rotation.y = this.rotY.value + Math.sin(t * 0.17) * 0.05 * sway;
    this.coreGroup.rotation.x = this.rotX.value + Math.sin(t * 0.12 + 1.3) * 0.018 * sway;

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
    const padY = 0.55;
    const padX = 0.28;

    const frameDist = Math.max((half.y + padY) / tanHalf, (half.x + padX) / (tanHalf * aspect)) * 1.08;
    const coreDist = Math.max((1.1 + 0.42) / tanHalf, (1.1 + 0.22) / (tanHalf * aspect)) * 1.1;
    const blend = THREE.MathUtils.smoothstep(morph, 0.02, 0.85);

    this.distance.step(dt, coreDist + (frameDist - coreDist) * blend);
    this.camera.position.set(0, 0, this.distance.value);
    const lift = -0.08 * this.distance.value;
    this.camera.lookAt(0, lift, 0);
  }

  updateGlow() {
    const energy = this.uniforms.uEnergy.value;
    const morph = this.uniforms.uMorph.value;
    this.glowMaterial.opacity = (0.1 + energy * 0.12) * (1 - morph * 0.6);
    this.glowMaterial.color.copy(this.uniforms.uRim.value);
    const scale = 4.6 + energy * 0.8 + morph * 0.6;
    this.glow.scale.set(scale, scale, 1);
  }

  dispose() {
    this.pause();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('orientationchange', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.geometry.dispose();
    this.material.dispose();
    this.particles.dispose();
    this.glowTexture.dispose();
    this.glowMaterial.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
