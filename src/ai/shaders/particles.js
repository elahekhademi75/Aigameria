// Fine particles that orbit the core and, while it becomes the display,
// travel to the frame's perimeter and settle into an edge orbit.

export const particleVertexShader = /* glsl */ `
attribute float aSeed;
attribute float aSize;

uniform float uTime;
uniform float uMorph;
uniform float uPrep;
uniform vec3 uFrame;
uniform float uEnergy;
uniform float uPulse;
uniform float uLogo;
uniform float uLogoCut;
attribute vec3 aLogo;

varying float vAlpha;

void main() {
  float t = uTime;
  vec3 dir = normalize(position);
  float rad = length(position) * (1.0 + 0.05 * sin(t * 0.7 + aSeed * 6.2831) + uPulse * 0.02);
  vec3 orbit = dir * rad;

  float ang = t * (0.04 + aSeed * 0.05);
  float ca = cos(ang);
  float sa = sin(ang);
  orbit.xz = mat2(ca, -sa, sa, ca) * orbit.xz;

  vec2 q = abs(dir.xy);
  float ks = max(q.x / max(uFrame.x, 1e-3), q.y / max(uFrame.y, 1e-3));
  vec3 edge = vec3(
    dir.x / max(ks, 1e-3),
    dir.y / max(ks, 1e-3),
    (aSeed - 0.5) * uFrame.z * 1.6
  );

  // During preparation they lean toward the frame before it exists.
  float m = smoothstep(0.0, 1.0, uMorph + uPrep * 0.18);
  vec3 p = mix(orbit, edge, m);
  p.y += m * sin(t * 0.6 + aSeed * 20.0) * 0.03;

  // In logo mode the particles gather into the mark's own shape.
  float lg = smoothstep(0.0, 1.0, uLogo);
  p = mix(p, aLogo, lg);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * (1.0 + uEnergy * 0.3 + uPulse * 0.2) * mix(13.0, 18.0, lg) / max(-mv.z, 0.1);
  // Once formed, the display keeps only a faint trace of particles on its
  // edge, so the outline reads as glass instead of fuzz. In the logo the
  // whole swarm gathers, so the mark reads as a cloud of points.
  vAlpha = (0.03 + 0.09 * abs(sin(t * 0.9 + aSeed * 17.0))) * (1.0 - 0.75 * m) * mix(1.0, 4.2, lg) * mix(1.0, 0.3, lg * (1.0 - uLogoCut)) * (1.0 + uPulse * 0.4);
}
`;

export const particleFragmentShader = /* glsl */ `
precision mediump float;

uniform vec3 uColor;
uniform float uOpacity;

varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.06, d);
  gl_FragColor = vec4(uColor, a * vAlpha * uOpacity);
}
`;
