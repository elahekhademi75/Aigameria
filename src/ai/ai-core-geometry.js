import * as THREE from 'three';

// Indexed icosphere: shared vertices, so the vertex shader runs on ~10k
// points instead of ~61k triangle corners. Positions are unit directions;
// the core shader derives both shapes from them.
export function createIcosphere(subdivisions = 5, radius = 1) {
  const t = (1 + Math.sqrt(5)) / 2;
  const vertices = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(normalize);

  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const midpoints = new Map();
  const midpoint = (a, b) => {
    const key = a < b ? a + '_' + b : b + '_' + a;
    const cached = midpoints.get(key);
    if (cached !== undefined) return cached;
    const va = vertices[a];
    const vb = vertices[b];
    vertices.push(normalize([va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]]));
    const index = vertices.length - 1;
    midpoints.set(key, index);
    return index;
  };

  for (let s = 0; s < subdivisions; s++) {
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }

  const positions = new Float32Array(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) {
    positions[i * 3] = vertices[i][0] * radius;
    positions[i * 3 + 1] = vertices[i][1] * radius;
    positions[i * 3 + 2] = vertices[i][2] * radius;
  }

  const indices = new Uint32Array(faces.length * 3);
  for (let i = 0; i < faces.length; i++) {
    indices[i * 3] = faces[i][0];
    indices[i * 3 + 1] = faces[i][1];
    indices[i * 3 + 2] = faces[i][2];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

// World-space half extents of the display for a media aspect ratio. The
// media itself is inset by `pad`, which becomes the glass bezel.
export function frameExtentsFor(aspect, { pad = 0.105, maxW = 2.3, maxH = 1.42, depth = 0.085 } = {}) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  let w;
  let h;
  if (safeAspect >= 1) {
    w = maxW;
    h = w / safeAspect;
    if (h > maxH) {
      h = maxH;
      w = h * safeAspect;
    }
  } else {
    h = maxH;
    w = h * safeAspect;
    if (w > maxW) {
      w = maxW;
      h = w / safeAspect;
    }
  }
  return {
    mediaW: w,
    mediaH: h,
    halfW: w / 2 + pad,
    halfH: h / 2 + pad,
    halfD: depth,
  };
}

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}
