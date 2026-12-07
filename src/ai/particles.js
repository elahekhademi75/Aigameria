import * as THREE from 'three';
import { particleVertexShader, particleFragmentShader } from './shaders/particles.js';

// A single Points draw call, fully GPU-animated from shared uniforms.
export function createParticleSystem({ count = 900, sharedUniforms }) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);

  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const shell = 3.0 + Math.pow((i % 97) / 97, 0.7) * 3.0;
    positions[i * 3] = Math.cos(theta) * radius * shell;
    positions[i * 3 + 1] = y * shell;
    positions[i * 3 + 2] = Math.sin(theta) * radius * shell;
    seeds[i] = (i * 0.6180339887) % 1;
    sizes[i] = 1.1 + ((i * 37) % 13) / 13 * 2.1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aLogo', new THREE.BufferAttribute(new Float32Array(count * 3), 3));

  const uniforms = {
    uTime: sharedUniforms.uTime,
    uMorph: sharedUniforms.uMorph,
    uPrep: sharedUniforms.uPrep,
    uEnergy: sharedUniforms.uEnergy,
    uPulse: sharedUniforms.uPulse,
    uFrame: sharedUniforms.uFrame,
    uLogo: sharedUniforms.uLogo,
    uLogoCut: sharedUniforms.uLogoCut,
    uColor: { value: new THREE.Color(0x9fe9ff) },
    uOpacity: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: particleVertexShader,
    fragmentShader: particleFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;

  return {
    points,
    uniforms,
    count,
    setLogoTargets(targets) {
      const attr = geometry.getAttribute('aLogo');
      attr.array.set(targets.subarray(0, attr.array.length));
      attr.needsUpdate = true;
    },
    setCount(n) {
      geometry.setDrawRange(0, Math.max(0, Math.min(n, count)));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
