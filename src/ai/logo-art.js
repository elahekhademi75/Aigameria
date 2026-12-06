import * as THREE from 'three';

// Logos are drawn once into a canvas mask. The core's shader reads the mask
// to cut the logo out of its plate, and the particle system reads the mask's
// outline to place particles on the logo's edge.

export const LOGO_HALF = 0.9;
export const LOGO_KINDS = ['playstation', 'xbox', 'ios', 'android', 'windows'];
export const LOGO_LABELS = ['PlayStation', 'Xbox', 'iOS', 'Android', 'Windows'];

// 24-unit glyph paths from Simple Icons (CC0). Xbox and Windows are not in
// that set, so they are drawn below as simplified shapes.
const PATHS = {
  playstation:
    'M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z',
  ios:
    'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701',
  android:
    'M18.4395 5.5586c-.675 1.1664-1.352 2.3318-2.0274 3.498-.0366-.0155-.0742-.0286-.1113-.043-1.8249-.6957-3.484-.8-4.42-.787-1.8551.0185-3.3544.4643-4.2597.8203-.084-.1494-1.7526-3.021-2.0215-3.4864a1.1451 1.1451 0 0 0-.1406-.1914c-.3312-.364-.9054-.4859-1.379-.203-.475.282-.7136.9361-.3886 1.5019 1.9466 3.3696-.0966-.2158 1.9473 3.3593.0172.031-.4946.2642-1.3926 1.0177C2.8987 12.176.452 14.772 0 18.9902h24c-.119-1.1108-.3686-2.099-.7461-3.0683-.7438-1.9118-1.8435-3.2928-2.7402-4.1836a12.1048 12.1048 0 0 0-2.1309-1.6875c.6594-1.122 1.312-2.2559 1.9649-3.3848.2077-.3615.1886-.7956-.0079-1.1191a1.1001 1.1001 0 0 0-.8515-.5332c-.5225-.0536-.9392.3128-1.0488.5449zm-.0391 8.461c.3944.5926.324 1.3306-.1563 1.6503-.4799.3197-1.188.0985-1.582-.4941-.3944-.5927-.324-1.3307.1563-1.6504.4727-.315 1.1812-.1086 1.582.4941zM7.207 13.5273c.4803.3197.5506 1.0577.1563 1.6504-.394.5926-1.1038.8138-1.584.4941-.48-.3197-.5503-1.0577-.1563-1.6504.4008-.6021 1.1087-.8106 1.584-.4941z',
};

function drawGlyph(ctx, kind) {
  ctx.fillStyle = '#fff';
  if (kind === 'windows') {
    ctx.fillRect(1.2, 1.2, 9.9, 9.9);
    ctx.fillRect(12.9, 1.2, 9.9, 9.9);
    ctx.fillRect(1.2, 12.9, 9.9, 9.9);
    ctx.fillRect(12.9, 12.9, 9.9, 9.9);
  } else if (kind === 'xbox') {
    ctx.beginPath();
    ctx.arc(12, 12, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.lineTo(26, 26);
    ctx.moveTo(26, -2);
    ctx.lineTo(-2, 26);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  } else {
    ctx.fill(new Path2D(PATHS[kind]));
  }
}

function makeTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

export function createLogoArt(size = 384) {
  const make = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
  const sharp = make(size, size);
  const small = make(64, 64);
  const blur = make(size, size);
  const art = {
    size,
    sharp,
    sharpCtx: sharp.getContext('2d', { willReadFrequently: true }),
    small,
    smallCtx: small.getContext('2d'),
    blur,
    blurCtx: blur.getContext('2d'),
  };
  art.sharpTexture = makeTexture(sharp);
  art.blurTexture = makeTexture(blur);
  return art;
}

// Draws a logo into the sharp mask, and a soft copy into the blur mask.
export function drawLogo(art, kind) {
  const { size, sharpCtx: ctx } = art;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const s = (size * 0.8) / 24;
  const offset = (size - 24 * s) / 2;
  ctx.setTransform(s, 0, 0, s, offset, offset);
  drawGlyph(ctx, kind);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  art.smallCtx.clearRect(0, 0, 64, 64);
  art.smallCtx.drawImage(art.sharp, 0, 0, 64, 64);
  art.blurCtx.clearRect(0, 0, size, size);
  art.blurCtx.drawImage(art.small, 0, 0, size, size);

  art.sharpTexture.needsUpdate = true;
  art.blurTexture.needsUpdate = true;
}

// Positions on the logo's outline, in the plate's object space (matching the
// shader's mapping: canvas row 0 is the top, so y is flipped).
export function contourTargets(canvas, count) {
  const size = canvas.width;
  const data = canvas.getContext('2d').getImageData(0, 0, size, size).data;
  const inside = (x, y) =>
    x >= 0 && y >= 0 && x < size && y < size && data[(y * size + x) * 4 + 3] > 127;

  const edges = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (inside(x, y) && (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1))) {
        edges.push(y * size + x);
      }
    }
  }

  const out = new Float32Array(count * 3);
  if (!edges.length) return out;
  const jitter = LOGO_HALF * 0.006;
  for (let i = 0; i < count; i++) {
    const idx = edges[Math.floor(Math.random() * edges.length)];
    const cx = idx % size;
    const cy = Math.floor(idx / size);
    out[i * 3] = ((cx + 0.5) / size * 2 - 1) * LOGO_HALF + (Math.random() - 0.5) * jitter;
    out[i * 3 + 1] = -((cy + 0.5) / size * 2 - 1) * LOGO_HALF + (Math.random() - 0.5) * jitter;
    out[i * 3 + 2] = (Math.random() - 0.5) * 0.12;
  }
  return out;
}

export function disposeLogoArt(art) {
  art.sharpTexture.dispose();
  art.blurTexture.dispose();
}
