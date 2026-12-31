import * as THREE from 'three';

/** Uniforms every custom shader reads. Updated once per frame. */
export const shared = {
  uDist: { value: 0 },
  uTime: { value: 0 },
  uSpeed: { value: 0 },
  uNoise: { value: null },
  uFog: { value: new THREE.Color() },
  uFogNear: { value: 100 },
  uFogFar: { value: 1000 },
  uTop: { value: new THREE.Color() },
  uMid: { value: new THREE.Color() },
  uLow: { value: new THREE.Color() },
  uSunColor: { value: new THREE.Color() },
  uSun: { value: new THREE.Vector3(-0.35, 0.12, -1).normalize() },
};

export const NOISE = /* glsl */ `
  uniform samplerCube uNoise;
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, amp = 0.5;
    for (int i = 0; i < 4; i++) { sum += amp * vnoise(p); p = p * 2.03 + 17.1; amp *= 0.5; }
    return sum;
  }
`;

export const FOG = /* glsl */ `
  uniform vec3 uFog;
  uniform float uFogNear, uFogFar;
  vec3 haze(vec3 color, float depth) {
    return mix(color, uFog, smoothstep(uFogNear, uFogFar, depth));
  }
`;

export const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/**
 * Bake four kinds of 3D noise into one cube map. The sky, Earth, clouds and planets
 * all read it, which is far cheaper than computing noise for every pixel each frame.
 */
export function bakeNoise(renderer, size) {
  const target = new THREE.WebGLCubeRenderTarget(size, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      float h(vec3 p) {
        p = fract(p * 0.3183099 + 0.1); p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float n3(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float f3(vec3 p, int octaves) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 8; i++) { if (i >= octaves) break; s += a * n3(p); p = p * 2.02 + 7.3; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir) + 9.0;
        vec3 warp = vec3(f3(d * 2.0, 4), f3(d * 2.0 + 5.2, 4), f3(d * 2.0 + 9.7, 4));
        float land = f3(d * 2.1 + warp * 0.7, 8);
        float wisps = f3(d * 3.0 + warp * 2.6, 8);
        float fine = f3(d * 11.0, 6);
        float broad = f3(d * 1.5 + warp * 1.3 + 3.0, 6);
        gl_FragColor = clamp((vec4(land, wisps, fine, broad) - 0.22) * 1.8, 0.0, 1.0);
      }`,
  });
  const scene = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  scene.add(box);
  new THREE.CubeCamera(0.1, 10, target).update(renderer, scene);
  box.geometry.dispose();
  material.dispose();
  shared.uNoise.value = target.texture;
}
