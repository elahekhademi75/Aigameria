import * as THREE from 'three';
import { mediaVertexShader, mediaFragmentShader } from './shaders/media.js';
import { createGlareTexture } from './glare.js';
import { Spring } from './springs.js';

// The picture or film physically sits on the face of the morphing slab:
// it only becomes visible once the slab has enough surface to hold it.
export class MediaFrame {
  constructor({ parent, camera, renderer }) {
    this.camera = camera;
    this.renderer = renderer;

    this.group = new THREE.Group();
    this.group.name = 'media-frame';
    parent.add(this.group);

    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.glareTexture = createGlareTexture();

    this.uniforms = {
      uMap: { value: null },
      uGlare: { value: this.glareTexture },
      uSize: { value: new THREE.Vector2(1, 1) },
      uRadius: { value: 0.03 },
      uOpacity: { value: 0 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: mediaVertexShader,
      fragmentShader: mediaFragmentShader,
      transparent: true,
      depthWrite: true,
      side: THREE.FrontSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    this.group.add(this.mesh);

    this.opacitySpring = new Spring(0, { stiffness: 62, damping: 15 });
    this.opacityTarget = 0;
    this.asset = null;
    this.pendingAsset = null;
    this.pendingReveal = false;
    this.fadeOut = false;
    this.title = '';
    this.muted = true;
    this.listeners = new Map();

    this._corner = new THREE.Vector3();
  }

  get opacity() {
    return this.opacitySpring.value;
  }

  get isPlaying() {
    const video = this.asset?.video;
    return !!video && !video.paused && !video.ended;
  }

  get isEnded() {
    const video = this.asset?.video;
    return !!video && video.ended;
  }

  on(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
    return () => this.listeners.get(type)?.delete(listener);
  }

  emit(type, payload) {
    const set = this.listeners.get(type);
    if (set) for (const listener of [...set]) listener(payload);
  }

  async prepare(media) {
    if (!media?.url) throw new Error('No media address was provided.');
    return media.kind === 'video' ? this.prepareVideo(media) : this.prepareImage(media);
  }

  prepareImage(media) {
    return new Promise((resolve, reject) => {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      loader.load(
        media.url,
        (texture) => {
          texture.colorSpace = THREE.NoColorSpace;
          texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
          const image = texture.image || {};
          const width = image.naturalWidth || image.width || 16;
          const height = image.naturalHeight || image.height || 9;
          resolve({
            kind: 'image',
            url: media.url,
            title: media.title || 'Image',
            texture,
            width,
            height,
            aspect: width / height,
          });
        },
        undefined,
        () => reject(new Error('That image could not be loaded.')),
      );
    });
  }

  prepareVideo(media) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.className = 'media-source';
      video.crossOrigin = 'anonymous';
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'metadata';
      video.muted = true;
      video.src = media.url;
      document.body.appendChild(video);

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) fail('The video took too long to respond.');
      }, 20000);

      const fail = (message) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('error', onError);
        video.pause();
        video.removeAttribute('src');
        try {
          video.load();
        } catch {
          /* ignore */
        }
        video.remove();
        reject(new Error(message));
      };

      const onMeta = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeEventListener('error', onError);
        const width = video.videoWidth || 16;
        const height = video.videoHeight || 9;
        const texture = new THREE.VideoTexture(video);
        texture.colorSpace = THREE.NoColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        resolve({
          kind: 'video',
          url: media.url,
          title: media.title || 'Video',
          video,
          texture,
          width,
          height,
          aspect: width / height,
        });
      };

      const onError = () => fail('That video could not be loaded.');

      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('error', onError);
    });
  }

  mount(asset, { reveal = false, fade = false } = {}) {
    if (!asset) return;
    if (this.asset === asset) {
      if (reveal) this.reveal();
      return;
    }
    if (this.asset && fade && this.opacity > 0.02) {
      if (this.pendingAsset && this.pendingAsset !== asset) this.discard(this.pendingAsset);
      this.pendingAsset = asset;
      this.pendingReveal = reveal;
      this.fadeOut = true;
      this.opacityTarget = 0;
      return;
    }
    if (this.asset) this.disposeAsset(this.asset);
    this.applyAsset(asset);
    if (reveal) this.reveal();
  }

  applyAsset(asset) {
    this.asset = asset;
    this.title = asset.title;
    this.uniforms.uMap.value = asset.texture;
    this.uniforms.uOpacity.value = 0;
    this.opacitySpring.snap(0);
    this.opacityTarget = 0;
    this.mesh.visible = false;

    if (asset.video) {
      const video = asset.video;
      this._onPlay = () => this.emit('play');
      this._onPause = () => this.emit('pause');
      this._onEnded = () => this.emit('ended');
      this._onError = () => this.emit('error');
      video.addEventListener('play', this._onPlay);
      video.addEventListener('pause', this._onPause);
      video.addEventListener('ended', this._onEnded);
      video.addEventListener('error', this._onError);
      video.muted = this.muted;
      try {
        video.currentTime = 0;
      } catch {
        /* metadata may still be pending */
      }
    }
  }

  reveal() {
    if (!this.asset) return;
    this.opacityTarget = 1;
    this.mesh.visible = true;
    const video = this.asset.video;
    if (video) {
      video.muted = true;
      this.muted = true;
      const attempt = video.play();
      if (attempt?.catch) attempt.catch(() => this.emit('pause'));
    }
  }

  conceal() {
    this.opacityTarget = 0;
  }

  unmount() {
    if (this.pendingAsset) {
      this.discard(this.pendingAsset);
      this.pendingAsset = null;
    }
    if (this.asset) this.disposeAsset(this.asset);
    this.asset = null;
    this.pendingAsset = null;
    this.fadeOut = false;
    this.pendingReveal = false;
    this.uniforms.uMap.value = null;
    this.uniforms.uOpacity.value = 0;
    this.opacitySpring.snap(0);
    this.opacityTarget = 0;
    this.mesh.visible = false;
    this.title = '';
  }

  discard(asset) {
    if (!asset) return;
    if (this.asset === asset) return;
    this.disposeAsset(asset);
  }

  disposeAsset(asset) {
    if (asset.video) {
      const video = asset.video;
      video.removeEventListener('play', this._onPlay);
      video.removeEventListener('pause', this._onPause);
      video.removeEventListener('ended', this._onEnded);
      video.removeEventListener('error', this._onError);
      video.pause();
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        /* ignore */
      }
      video.remove();
    }
    if (asset.texture) asset.texture.dispose();
    if (this.asset === asset) {
      this.asset = null;
      this.uniforms.uMap.value = null;
      this.mesh.visible = false;
    }
  }

  togglePlay() {
    const video = this.asset?.video;
    if (!video) return;
    if (video.paused) {
      const attempt = video.play();
      if (attempt?.catch) attempt.catch(() => {});
    } else {
      video.pause();
    }
  }

  seek(fraction) {
    const video = this.asset?.video;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    video.currentTime = Math.max(0, Math.min(1, fraction)) * video.duration;
  }

  toggleMute() {
    const video = this.asset?.video;
    if (!video) return;
    video.muted = !video.muted;
    this.muted = video.muted;
  }

  enterFullscreen() {
    const video = this.asset?.video;
    if (!video) return false;
    if (typeof video.webkitEnterFullscreen === 'function') {
      try {
        video.webkitEnterFullscreen();
        return true;
      } catch {
        return false;
      }
    }
    if (typeof video.requestFullscreen === 'function') {
      video.requestFullscreen().catch(() => {});
      return true;
    }
    return false;
  }

  getAsset() {
    if (!this.asset) return null;
    return { url: this.asset.url, kind: this.asset.kind, title: this.asset.title };
  }

  describe() {
    const asset = this.asset;
    const video = asset?.video ?? null;
    return {
      visible: !!asset && this.opacity > 0.45,
      kind: asset?.kind ?? null,
      title: asset?.title ?? '',
      playing: !!video && !video.paused && !video.ended,
      muted: video ? video.muted : true,
      time: video && Number.isFinite(video.currentTime) ? video.currentTime : 0,
      duration: video && Number.isFinite(video.duration) ? video.duration : 0,
    };
  }

  getScreenRect() {
    if (!this.asset || this.mesh.visible === false) return null;
    this.mesh.updateWorldMatrix(true, false);
    const halfW = this.uniforms.uSize.value.x * 0.5;
    const halfH = this.uniforms.uSize.value.y * 0.5;
    const element = this.renderer.domElement;
    const width = element.clientWidth || 1;
    const height = element.clientHeight || 1;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        this._corner.set(sx * halfW, sy * halfH, 0).applyMatrix4(this.mesh.matrixWorld).project(this.camera);
        const px = (this._corner.x * 0.5 + 0.5) * width;
        const py = (-this._corner.y * 0.5 + 0.5) * height;
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
      }
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  update(dt, { mediaHalfW, mediaHalfH, depth }) {
    this.opacitySpring.step(dt, this.opacityTarget);
    const opacity = this.opacitySpring.value;

    this.uniforms.uOpacity.value = opacity;
    this.uniforms.uSize.value.set(mediaHalfW * 2, mediaHalfH * 2);
    this.uniforms.uRadius.value = Math.min(0.05, Math.min(mediaHalfW, mediaHalfH) * 0.07);

    this.mesh.scale.set(mediaHalfW * 2, mediaHalfH * 2, 1);
    this.mesh.position.set(0, 0, depth + 0.006);
    this.mesh.visible = !!this.asset && opacity > 0.004;

    if (this.fadeOut && opacity < 0.02) {
      this.fadeOut = false;
      const next = this.pendingAsset;
      const reveal = this.pendingReveal;
      this.pendingAsset = null;
      this.pendingReveal = false;
      if (next) {
        if (this.asset) this.disposeAsset(this.asset);
        this.applyAsset(next);
        if (reveal) this.reveal();
      }
    }
  }

  dispose() {
    this.unmount();
    this.geometry.dispose();
    this.material.dispose();
    this.glareTexture.dispose();
    this.group.removeFromParent();
  }
}
