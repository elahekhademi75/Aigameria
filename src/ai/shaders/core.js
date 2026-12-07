// The AI core: one indexed icosphere that is morphed on the GPU between an
// organic liquid-glass body and a rounded display slab. Both shapes are
// radial functions of the same vertex direction, so the two topologies are
// compatible by construction and the transition is continuous.

export const coreVertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;
uniform float uPrep;
uniform float uEnergy;
uniform float uAudio;
uniform float uRound;
uniform vec3 uFrame;
uniform float uFlat;
uniform float uPulse;

const float LOGO_HALF = 0.9;

varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vFramePos;
varying float vVein;
varying float vBlend;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

// 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT)
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// Superellipsoid ray hit. The p-norm of the scaled direction is smooth at
// every point, unlike a per-axis min() (which created the serrated rim).
// The exponent sets the squareness: low gives a soft ellipsoid mid-morph,
// high gives the rounded display slab.
float frameRadius(vec3 dir, vec3 h, float n) {
  vec3 q = max(abs(dir) / h, vec3(1e-5));
  float s = pow(q.x, n) + pow(q.y, n) + pow(q.z, n);
  return pow(s, -1.0 / n);
}

// Flat logo plate: each direction is squeezed onto a squircle outline, so the
// plate keeps evenly spread vertices and its rim is the plate's outline.
vec3 logoShape(vec3 dir) {
  float L = length(dir.xy);
  vec2 u = L > 1e-5 ? dir.xy / L : vec2(1.0, 0.0);
  const float n = 5.0;
  float c = pow(abs(u.x), n) + pow(abs(u.y), n);
  float r = LOGO_HALF * pow(max(c, 1e-4), -1.0 / n);
  return vec3(u * r * L, dir.z * 0.09);
}

vec3 coreShape(vec3 dir) {
  float t = uTime;

  float n1 = snoise(dir * 1.55 + vec3(0.0, t * 0.11, t * 0.07));
  float n2 = snoise(dir * 3.35 - vec3(t * 0.08, 0.0, t * 0.12) + 9.7);

  float r = 1.0;
  r += (n1 * 0.085 + n2 * 0.03) * (1.0 - 0.35 * uMorph);
  r += sin(t * 0.85 + n1 * 1.7) * 0.013;
  float audioWave = 0.5 + 0.5 * sin(dir.y * 7.0 - t * 9.0 + n2 * 2.0);
  r += uEnergy * (0.02 + 0.03 * (0.5 + 0.5 * n2) + uAudio * 0.07 * audioWave);
  r += uPrep * 0.05 * (0.5 + 0.5 * sin(dir.y * 6.0 - t * 5.0));
  r += uPulse * 0.02;
  vec3 blob = dir * r;

  // Superellipsoid display slab. Exponent eases from a soft ellipsoid
  // (mid-morph, organic) to a squarish rounded box (display).
  vec3 d = max(abs(dir), vec3(0.0001));
  float expo = mix(2.2, 9.0, smoothstep(0.1, 0.95, uRound));
  float tf = frameRadius(dir, uFrame, expo);
  float trans = uMorph * (1.0 - uMorph) * 4.0;
  tf += trans * 0.012 * sin(dir.y * 8.0 + t * 6.0);
  vec3 frame = dir * tf;

  vec3 shape = mix(blob, frame, smoothstep(0.0, 1.0, uMorph));
  return mix(shape, logoShape(dir), uFlat);
}

void main() {
  vec3 dir = normalize(position);
  vec3 p = coreShape(dir);

  // Finite-difference normals: the displaced surface stays smoothly shaded
  // all the way through the morph, including the flat display faces.
  vec3 up = abs(dir.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tx = normalize(cross(up, dir));
  vec3 ty = normalize(cross(dir, tx));
  float e = 0.012;
  vec3 p1 = coreShape(normalize(dir + tx * e));
  vec3 p2 = coreShape(normalize(dir + ty * e));
  vec3 nrm = normalize(cross(p1 - p, p2 - p));
  if (dot(nrm, dir) < 0.0) nrm = -nrm;

  vec3 lp = dir * 2.2 + vec3(uTime * 0.07, uTime * 0.16, -uTime * 0.09);
  float v1 = snoise(lp);
  float v2 = snoise(lp * 2.3 + 7.0);
  vVein = v1 * 0.6 + v2 * 0.4;

  vec4 world = modelMatrix * vec4(p, 1.0);
  mat3 normalFrame = mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz);
  vNormalW = normalize(normalFrame * nrm);
  vViewDirW = normalize(cameraPosition - world.xyz);
  vFramePos = p;
  vBlend = smoothstep(0.1, 0.9, uMorph);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const coreFragmentShader = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uPrep;
uniform float uEnergy;
uniform float uAudio;
uniform float uError;
uniform float uFlat;
uniform sampler2D uLogoMask;
uniform sampler2D uLogoBlur;
uniform float uLogoCut;
const float LOGO_HALF = 0.9;
uniform vec2 uMediaHalf;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uHigh;
uniform vec3 uRim;
uniform vec3 uLightKey;
uniform vec3 uLightRim;

varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vFramePos;
varying float vVein;
varying float vBlend;

void main() {
  // In the logo the mark is drawn by the points, so the plate is not drawn at
  // all once the mark is there: it would hide the points behind a dark slab.
  if (uFlat > 0.6) discard;

  // Cut the logo out of the plate. Outside the logo nothing is drawn, so
  // the background shows through, on both faces of the plate.
  vec2 luv = vFramePos.xy / (2.0 * LOGO_HALF) + 0.5;
  float mS = texture2D(uLogoMask, luv).a;
  float mB = texture2D(uLogoBlur, luv).a;
  if (uLogoCut > 0.0) {
    float thr = uLogoCut * 0.5;
    if (smoothstep(thr - 0.06, thr + 0.06, mS) < 0.01) discard;
  }

  vec3 N = normalize(vNormalW);
  vec3 V = normalize(vViewDirW);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float f = pow(1.0 - ndv, 2.6);
  float fSoft = pow(1.0 - ndv, 1.15);

  // ---- AI core: layered liquid glass ----
  float grad = 0.5 + 0.5 * N.y;
  vec3 core = mix(uDeep, uMid, smoothstep(0.05, 0.98, grad));
  core = mix(core, uHigh, pow(grad, 3.0) * 0.32);

  float veins = smoothstep(-0.05, 0.85, vVein + 0.08);
  core += uHigh * veins * (0.12 + 0.2 * uPrep + 0.22 * uAudio) * (0.35 + 0.65 * fSoft);

  vec3 H = normalize(V + uLightKey);
  float spec = pow(max(dot(N, H), 0.0), 90.0);
  core += vec3(0.6, 0.82, 0.96) * spec * 0.5;
  core += uMid * 0.3 * pow(max(dot(N, uLightKey), 0.0), 1.4);
  core += uRim * pow(f, 1.25) * (0.55 + 0.45 * uEnergy);
  core *= 0.72 + 0.4 * fSoft;

  // ---- display slab: smoked glass over the media ----
  vec3 R = reflect(-V, N);
  float envY = 0.5 + 0.5 * R.y;
  vec3 env = mix(vec3(0.028, 0.06, 0.1), vec3(0.28, 0.52, 0.68), envY);
  vec3 glass = vec3(0.012, 0.021, 0.034) + env * (0.1 + 0.32 * f);

  vec3 Hg = normalize(V + uLightRim);
  glass += vec3(0.55, 0.85, 1.0) * pow(max(dot(N, Hg), 0.0), 150.0) * 0.3;

  // Bezel: a lit line just outside the media edge, flowing with the core's
  // energy, and a soft inner shadow where the glass meets the picture.
  vec2 ex = abs(vFramePos.xy) - uMediaHalf;
  float rimD = min(ex.x, ex.y);
  float line = smoothstep(0.03, 0.048, rimD) * (1.0 - smoothstep(0.062, 0.086, rimD));
  float flow = 0.5 + 0.5 * sin(vFramePos.y * 5.0 + vFramePos.x * 3.2 - uTime * 1.9);
  glass += uRim * line * (0.32 + 0.45 * flow) * (0.45 + uEnergy);

  float side = 1.0 - smoothstep(0.35, 0.85, abs(N.z));
  glass += uRim * side * pow(f, 1.6) * 0.3;
  glass *= mix(0.52, 1.0, smoothstep(0.0, 0.085, rimD));
  glass += uRim * f * 0.1;

  vec3 col = mix(core, glass, vBlend);
  col += uRim * pow(f, 4.0) * 0.1;

  // Error is a restrained ember, not a red strobe.
  col = mix(col, vec3(0.34, 0.1, 0.07) + col * 0.6, uError * 0.65);

  // Logo edge: a bright line just inside the cut, blurred mask as the guide.
  float edge = (1.0 - smoothstep(0.5, 0.92, mB)) * uLogoCut;
  col += uHigh * (edge * 0.6 + uLogoCut * 0.06);

  gl_FragColor = vec4(col, 1.0);
}
`;
