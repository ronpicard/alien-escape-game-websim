import * as THREE from 'three';
import { NOISE, OUTPUT, shared } from './shared.js';

const { smoothstep } = THREE.MathUtils;

/** Where the black hole sits, in render space, and how many metres its horizon radius spans. */
const HOLE = { x: 0, y: 30, at: 25330, radius: 130 };

/**
 * One big shader for everything too far away to be a model: the evening sky, stars,
 * nebulae, the Earth, and the black hole with light bent around it.
 */
export function createSky() {
  const uniforms = {
    ...shared,
    uStars: { value: 0 },
    uSpace: { value: 0 },
    uNebula: { value: 0 },
    uNebA: { value: new THREE.Color() },
    uNebB: { value: new THREE.Color() },
    uEarth: { value: new THREE.Vector3(0, -1.01, 0) },
    uEarthOn: { value: 0 },
    uHole: { value: new THREE.Vector3(0, 0, -1) },
    uHoleDist: { value: 1000 },
    uSteps: { value: 90 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = position;
      gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100.0, 1.0);
      gl_Position.z = gl_Position.w * 0.9999; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      ${NOISE}
      varying vec3 vDir;
      uniform float uTime, uDist, uStars, uSpace, uNebula, uEarthOn, uHoleDist, uSteps;
      uniform vec3 uTop, uMid, uFog, uLow, uSun, uSunColor, uNebA, uNebB, uEarth, uHole;

      vec3 starLayer(vec3 dir, float scale, float amount) {
        vec3 p = dir * scale;
        vec3 id = floor(p);
        vec3 r = hash3(id);
        float d = length(fract(p) - 0.5 - (r - 0.5) * 0.6);
        float size = 0.035 + 0.09 * pow(r.y, 12.0);
        float on = step(1.0 - amount, r.x);
        float twinkle = 0.85 + 0.15 * sin(uTime * 2.0 + r.z * 40.0);
        vec3 tint = mix(vec3(1.0, 0.78, 0.58), vec3(0.66, 0.8, 1.0), r.z);
        return tint * on * smoothstep(size, 0.0, d) * (0.6 + 5.0 * pow(r.y, 10.0)) * twinkle;
      }

      vec3 space(vec3 dir) {
        vec3 color = starLayer(dir, 42.0, 0.22) + starLayer(dir.yzx, 95.0, 0.24) * 0.6;
        color *= uStars;
        if (uNebula > 0.01) {
          vec4 n = textureLod(uNoise, dir, 0.0);
          vec4 m = textureLod(uNoise, vec3(dir.z, -dir.y, dir.x), 0.0);
          float a = smoothstep(0.32, 0.95, n.a) * (0.35 + 1.3 * n.g * n.g);
          float b = smoothstep(0.4, 1.0, m.r) * (0.25 + 1.5 * m.g * m.g);
          float dust = 1.0 - 0.75 * smoothstep(0.45, 0.8, m.g) * smoothstep(0.3, 0.7, n.r);
          float band = exp(-pow(dot(dir, normalize(vec3(0.5, 0.75, 0.2))) * 2.6, 2.0));
          color += (uNebA * a * 1.1 + uNebB * b * 1.0) * dust * uNebula;
          color += (uNebA + uNebB + 0.08) * band * (0.1 + 0.32 * n.g) * dust * uNebula * 0.6;
          color += uNebA * 2.2 * pow(a, 4.0) * uNebula;
        }
        return color;
      }

      vec3 heat(float t) {
        return mix(vec3(0.9, 0.16, 0.02), mix(vec3(1.0, 0.55, 0.16), vec3(1.0, 0.93, 0.8), smoothstep(0.45, 1.0, t)), smoothstep(0.0, 0.5, t));
      }

      // Follow light backwards through curved space around a black hole of radius 1.
      vec3 blackHole(vec3 dir) {
        const float FAR = 18.0;
        vec3 axis = normalize(vec3(0.24, 1.0, 0.17));
        vec3 start = -uHole * uHoleDist;
        float along = dot(start, dir);
        float closest = sqrt(max(uHoleDist * uHoleDist - along * along, 0.0));
        if (closest > FAR || (along > 0.0 && uHoleDist > FAR)) return space(dir);
        vec3 p = start;
        if (uHoleDist > FAR) p += dir * (-along - sqrt(FAR * FAR - closest * closest));
        vec3 v = dir;
        float h2 = dot(cross(p, v), cross(p, v));
        vec3 glow = vec3(0.0);
        float clear = 1.0;
        bool caught = false;
        for (int i = 0; i < 110; i++) {
          if (float(i) > uSteps) break;
          float r = length(p);
          if (r < 1.0) { caught = true; break; }
          if (r > FAR + 0.5 && dot(p, v) > 0.0) break;
          float dt = clamp(r * 0.13, 0.05, 1.6);
          v += -1.5 * h2 * p / pow(r, 5.0) * dt;
          vec3 q = p + v * dt;
          float a = dot(p, axis), b = dot(q, axis);
          if (a * b < 0.0 && clear > 0.02) {
            vec3 hit = mix(p, q, a / (a - b));
            float hr = length(hit);
            if (hr > 2.4 && hr < 12.0) {
              vec3 east = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
              vec3 north = cross(axis, east);
              float turn = uTime * 0.35;
              vec2 flat2 = vec2(dot(hit, east), dot(hit, north));
              float ang = atan(flat2.y, flat2.x);
              float swirl = ang + 7.0 / sqrt(hr) - turn;
              vec3 ring = vec3(cos(swirl), sin(swirl), hr * 0.42 - 2.6);
              float streaks = textureLod(uNoise, normalize(ring), 0.0).g;
              float fine = textureCube(uNoise, normalize(vec3(ring.xy * 0.35, sin(hr * 3.1)))).b;
              float edge = smoothstep(2.4, 3.0, hr) * smoothstep(12.0, 5.5, hr);
              float dens = edge * (0.25 + 1.5 * streaks * streaks + 0.5 * fine);
              float temp = pow(2.9 / hr, 0.8);
              vec3 flow = normalize(cross(axis, hit));
              float beam = pow(1.0 / (1.0 + 0.33 * dot(flow, v) / length(v)), 3.0);
              glow += clear * heat(temp * (0.75 + 0.5 * streaks)) * dens * beam * (0.3 + 1.05 * temp * temp);
              clear *= 1.0 - clamp(dens * 0.75, 0.0, 0.92);
            }
          }
          p = q;
        }
        vec3 behind = vec3(0.0);
        if (!caught) {
          vec3 outDir = normalize(mix(normalize(v), dir, smoothstep(9.0, FAR, closest)));
          behind = space(outDir);
        }
        // Dim the disk far away and close up, where it would drown out what is in front of it.
        glow *= mix(0.4, 1.0, smoothstep(120.0, 40.0, uHoleDist)) * mix(0.34, 1.0, smoothstep(3.0, 16.0, uHoleDist));
        return glow + behind * clear;
      }

      vec3 earth(vec3 dir, vec3 color) {
        float dist2 = dot(uEarth, uEarth);
        float b = dot(dir, uEarth);
        // Looking up, the nearest air is right here, so the glow fades instead of stopping.
        float miss2 = dist2 - max(b, 0.0) * max(b, 0.0);
        float upward = exp(min(b, 0.0) * 9.0);
        float height = sqrt(max(miss2, 0.0)) - 1.0;
        vec3 air = vec3(0.28, 0.58, 1.0);
        if (height > 0.0) {
          vec3 limb = normalize(dir * max(b, 0.0) - uEarth);
          float lit = 0.35 + 0.65 * smoothstep(-0.4, 0.5, dot(limb, normalize(vec3(-0.5, 0.75, -0.1))));
          color += air * (exp(-height * 38.0) * 0.55 + exp(-height * 170.0) * 1.3) * lit * upward;
          return color;
        }
        float t = b - sqrt(1.0 - miss2);
        vec3 n = normalize(dir * t - uEarth);
        float spin = uDist * 0.000016;
        vec3 g = vec3(n.x, n.y * cos(spin) - n.z * sin(spin), n.y * sin(spin) + n.z * cos(spin));
        vec4 tex = textureCube(uNoise, g);
        vec4 detail = textureCube(uNoise, normalize(fract(g * 2.0 + 0.5) - 0.5 + 0.001));
        float land = smoothstep(0.5, 0.54, tex.r + (tex.b - 0.5) * 0.12);
        vec3 ground = mix(vec3(0.05, 0.14, 0.05), vec3(0.32, 0.25, 0.13), smoothstep(0.35, 0.7, tex.a));
        ground = mix(ground, vec3(0.8), smoothstep(0.78, 0.92, abs(g.x)));
        vec3 sea = vec3(0.008, 0.04, 0.13);
        vec3 light = normalize(vec3(-0.5, 0.75, -0.1));
        float day = smoothstep(-0.12, 0.35, dot(n, light));
        vec3 base = mix(sea, ground, land);
        float cloud = smoothstep(0.42, 0.85, tex.g * 0.75 + tex.b * 0.3);
        float shine = pow(max(dot(reflect(dir, n), light), 0.0), 26.0) * (1.0 - land) * (1.0 - cloud);
        base = mix(base, vec3(0.92), cloud * 0.92) * (0.02 + 1.5 * day) + vec3(1.0, 0.85, 0.6) * shine * 0.7;
        float cities = land * smoothstep(0.62, 0.8, tex.b) * (1.0 - day) * (1.0 - cloud);
        base += vec3(1.0, 0.6, 0.25) * cities * 0.8;
        float rim = pow(clamp(1.0 - dot(n, -dir), 0.0, 1.0), 2.6);
        return mix(base, air * (0.2 + 1.1 * day), clamp(rim * 0.95 + 0.04, 0.0, 1.0));
      }

      void main() {
        vec3 dir = normalize(vDir);
        float up = dir.y;
        vec3 sky = mix(uFog, uMid, smoothstep(0.0, 0.2, up));
        sky = mix(sky, uTop, smoothstep(0.1, 0.62, up));
        sky = mix(sky, uLow, smoothstep(0.0, -0.22, up));
        float air = 1.0 - uSpace;
        if (air > 0.01) {
          float cirrus = textureCube(uNoise, normalize(vec3(dir.x * 0.6, 0.35 + up * 1.8, dir.z))).g;
          sky += uSunColor * smoothstep(0.5, 0.95, cirrus) * smoothstep(0.03, 0.2, up) * smoothstep(0.8, 0.25, up) * 0.22 * air;
          if (uStars > 0.01) sky += starLayer(dir, 42.0, 0.22) * uStars * smoothstep(0.1, 0.5, up) * air;
        }
        vec3 color = sky;
        if (uSpace > 0.01) color += (uHoleDist < 160.0 ? blackHole(dir) : space(dir)) * uSpace;
        float s = max(dot(dir, uSun), 0.0);
        color += uSunColor * (smoothstep(0.9988, 0.9994, s) * 6.0 + pow(s, 600.0) * 1.2 + pow(s, 24.0) * 0.35 * air + pow(s, 5.0) * 0.16 * air)
          * smoothstep(23500.0, 19000.0, uDist);
        if (uEarthOn > 0.001) color = mix(color, earth(dir, color), uEarthOn);
        color += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
        // A single bad pixel would be smeared across the screen by the bloom.
        if (!(dot(color, vec3(1.0)) < 1000.0)) color = vec3(0.0);
        gl_FragColor = vec4(clamp(color, 0.0, 6.0), 1.0);
        ${OUTPUT}
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;

  const hole = new THREE.Vector3();
  return {
    mesh,
    setSteps: (steps) => {
      uniforms.uSteps.value = steps;
    },
    /** `fall` runs from 0 to 1 while the ship drops into the hole at the end. */
    update(d, palette, camera, fall) {
      uniforms.uStars.value = palette.stars;
      uniforms.uSpace.value = palette.space;
      uniforms.uNebula.value = palette.neb;
      uniforms.uNebA.value.copy(palette.a);
      uniforms.uNebB.value.copy(palette.b);

      // The Earth shrinks and slips under the ship as it climbs.
      const climb = smoothstep(d, 5000, 15500);
      const half = THREE.MathUtils.lerp(1.5, 0.35, climb ** 0.62);
      const down = THREE.MathUtils.lerp(-Math.PI / 2, -1.02, smoothstep(d, 6500, 14500));
      const range = 1 / Math.sin(half);
      uniforms.uEarth.value.set(-0.16 * climb, Math.sin(down), -Math.cos(down)).setLength(range);
      uniforms.uEarthOn.value = smoothstep(d, 4700, 6600) * (1 - smoothstep(d, 14000, 15800));

      hole.set(HOLE.x, HOLE.y, d - HOLE.at).sub(camera.position);
      const metres = hole.length();
      uniforms.uHole.value.copy(hole).divideScalar(metres);
      uniforms.uHoleDist.value = THREE.MathUtils.lerp(metres / HOLE.radius, 1.02, fall);
    },
  };
}
