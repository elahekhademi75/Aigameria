// Image and video are drawn on the display's face with rounded corners,
// a subtle vignette, and the same glare that sits on the glass around it.

export const mediaVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const mediaFragmentShader = /* glsl */ `
precision highp float;

uniform sampler2D uMap;
uniform sampler2D uGlare;
uniform vec2 uSize;
uniform float uRadius;
uniform float uOpacity;

varying vec2 vUv;

float sdRoundedRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - halfSize + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = (vUv - 0.5) * uSize;
  float d = sdRoundedRect(p, uSize * 0.5, uRadius);
  float alpha = 1.0 - smoothstep(-0.0035, 0.0035, d);
  if (alpha <= 0.002) discard;

  vec3 col = texture2D(uMap, vUv).rgb;
  float vig = smoothstep(1.05, 0.35, length((vUv - 0.5) * 1.35));
  col *= 0.86 + 0.17 * vig;
  col += texture2D(uGlare, vUv).rgb * 0.05;

  gl_FragColor = vec4(col, alpha * uOpacity);
}
`;
