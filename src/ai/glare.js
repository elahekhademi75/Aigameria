import * as THREE from 'three';

// A single soft highlight band plus a corner sheen, sampled by the media
// shader and reused as the glass reflection on top of pictures and video.
export function createGlareTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const band = ctx.createLinearGradient(0, size * 0.15, size, size * 0.85);
  band.addColorStop(0, 'rgba(255,255,255,0)');
  band.addColorStop(0.4, 'rgba(255,255,255,0)');
  band.addColorStop(0.49, 'rgba(240,252,255,0.5)');
  band.addColorStop(0.56, 'rgba(255,255,255,0)');
  band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, size, size);

  const corner = ctx.createRadialGradient(size * 0.82, size * 0.12, 0, size * 0.82, size * 0.12, size * 0.55);
  corner.addColorStop(0, 'rgba(225,248,255,0.4)');
  corner.addColorStop(0.5, 'rgba(200,235,255,0.08)');
  corner.addColorStop(1, 'rgba(200,235,255,0)');
  ctx.fillStyle = corner;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}
