import * as THREE from 'three';
import { FOG, NOISE, OUTPUT, shared } from './shared.js';

const { smoothstep } = THREE.MathUtils;
const BUILT_UNTIL = 2150;

/** Window-lit walls, used for the city and for the towers in the flight path. */
export function buildingMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uSink: { value: 0 }, uGlow: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uDist, uSink;
      varying vec3 vLocal, vNormal2, vSize;
      varying float vDepth, vSeed;
      #ifdef USE_INSTANCING
        attribute vec4 aPlace;
        attribute vec3 aSize;
      #endif
      void main() {
        vNormal2 = normal;
        #ifdef USE_INSTANCING
          const float LOOP = 1500.0;
          float z = mod(aPlace.y + uDist, LOOP) - LOOP + 60.0;
          float world = uDist - z;
          vSize = aSize * step(world, ${BUILT_UNTIL}.0);
          vSeed = aPlace.w;
          vec3 pos = vec3(position.x, position.y + 0.5, position.z) * vSize;
          vLocal = pos;
          vec4 view = viewMatrix * vec4(pos + vec3(aPlace.x, -uSink, z), 1.0);
        #else
          vSize = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
          vSeed = fract(modelMatrix[3].x * 0.137);
          vLocal = vec3(position.x, position.y + 0.5, position.z) * vSize;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
        #endif
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE} ${FOG}
      uniform float uGlow;
      uniform vec3 uSun, uSunColor, uMid;
      varying vec3 vLocal, vNormal2, vSize;
      varying float vDepth, vSeed;
      void main() {
        vec3 n = normalize(vNormal2);
        vec3 wall = mix(vec3(0.05, 0.055, 0.1), vec3(0.13, 0.09, 0.12), vSeed);
        float facing = max(dot(n, normalize(vec3(uSun.x * 1.6, 0.5, 0.3))), 0.0);
        vec3 color = wall * (0.55 + 1.2 * facing) + uMid * 0.05;
        if (abs(n.y) < 0.5) {
          float side = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
          vec2 grid = vec2(side / 2.1, vLocal.y / 2.6) + 0.5;
          vec2 cell = fract(grid), id = floor(grid);
          float pane = step(0.2, cell.x) * step(cell.x, 0.8) * step(0.25, cell.y) * step(cell.y, 0.78);
          float r = hash(id + floor(vSeed * 97.0) + n.x * 13.0 + n.z * 7.0);
          float lit = step(0.64, r);
          vec3 lamp = mix(vec3(1.0, 0.55, 0.2), vec3(0.55, 0.85, 1.0), step(0.86, r));
          float soft = smoothstep(700.0, 150.0, vDepth);
          color += lamp * (pane * lit * (0.5 + r) * 1.1 * soft + 0.16 * (1.0 - soft)) * uGlow;
          color += uSunColor * pane * (1.0 - lit) * 0.05;
        } else color *= 0.8;
        gl_FragColor = vec4(haze(color, vDepth), 1.0);
        ${OUTPUT}
      }`,
  });
}

function scatter(count, make) {
  const data = Array.from({ length: count }, (_, i) => make(i));
  return (size) => new THREE.InstancedBufferAttribute(new Float32Array(data.flat()), size);
}

/** Even-looking but repeatable random numbers for scenery. */
function sequence(seed) {
  let n = seed;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}

export function createLand() {
  const group = new THREE.Group();
  const sink = { value: 0 };

  // Countryside: fields, roads, a river, and mountains on both sides.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 3600, 150, 110).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uSink: sink, uSnap: { value: 0 } },
      vertexShader: /* glsl */ `
        ${NOISE}
        uniform float uDist, uSink, uSnap;
        varying vec3 vWorld; varying float vDepth, vHill;
        void main() {
          vec3 p = position;
          vec2 w = vec2(p.x, p.z - uSnap);
          float away = smoothstep(260.0, 1300.0, abs(w.x));
          float ridge = 1.0 - abs(fbm(w * 0.0016 + 40.0) * 2.0 - 1.0);
          float hill = away * (pow(ridge, 3.0) * 460.0 + fbm(w * 0.008) * 50.0) - 0.4;
          vHill = hill;
          vWorld = vec3(w.x, hill, w.y);
          p.y = hill - uSink;
          p.z += uDist - uSnap - 1650.0;
          vWorld.z -= 1650.0;
          vec4 view = viewMatrix * vec4(p, 1.0);
          vDepth = -view.z;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        ${NOISE} ${FOG}
        uniform vec3 uSunColor, uMid, uSun;
        varying vec3 vWorld; varying float vDepth, vHill;
        void main() {
          vec2 w = vWorld.xz;
          vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          if (normal.y < 0.0) normal = -normal;
          vec2 turned = mat2(0.93, 0.36, -0.36, 0.93) * w / vec2(150.0, 105.0);
          vec2 id = floor(turned), cell = fract(turned);
          float r = hash(id);
          vec3 field = mix(vec3(0.035, 0.09, 0.045), vec3(0.16, 0.13, 0.05), step(0.55, r) * r);
          field = mix(field, vec3(0.05, 0.12, 0.09), step(0.8, hash(id + 9.0)));
          field *= 0.85 + 0.25 * sin((r > 0.5 ? cell.x : cell.y) * 70.0) * smoothstep(500.0, 80.0, vDepth);
          float hedge = min(min(cell.x, 1.0 - cell.x) * 150.0, min(cell.y, 1.0 - cell.y) * 105.0);
          field = mix(vec3(0.018, 0.04, 0.03), field, smoothstep(1.5, 4.0, hedge));
          field *= 0.75 + 0.5 * fbm(w * 0.05);
          // The city floor near the flight path.
          float city = smoothstep(330.0, 180.0, abs(w.x)) * step(-${BUILT_UNTIL}.0, w.y);
          vec2 block = abs(fract(w / vec2(62.0, 80.0) + vec2(0.5, 0.0)) - 0.5) * vec2(62.0, 80.0);
          float street = smoothstep(26.0, 27.0, block.x) + smoothstep(35.0, 36.0, block.y);
          float plaza = step(0.6, hash(floor(w / vec2(62.0, 80.0) + vec2(0.5, 0.0))));
          vec3 paving = mix(mix(vec3(0.05, 0.05, 0.075), vec3(0.03, 0.085, 0.045) * (0.7 + 0.6 * fbm(w * 0.12)), plaza), vec3(0.022, 0.022, 0.035), min(street, 1.0));
          field = mix(field, paving, city);
          float avenue = smoothstep(9.0, 8.0, abs(w.x));
          field = mix(field, vec3(0.02, 0.02, 0.032), avenue);
          float hills = smoothstep(20.0, 160.0, vHill);
          field = mix(field, mix(vec3(0.05, 0.06, 0.05), vec3(0.11, 0.08, 0.1), smoothstep(80.0, 260.0, vHill)), hills);
          field = mix(field, vec3(0.75, 0.68, 0.75), smoothstep(210.0, 300.0, vHill + 60.0 * fbm(w * 0.02)));
          float light = max(dot(normal, normalize(vec3(uSun.x * 1.5, 0.55, -0.35))), 0.0);
          vec3 color = field * (0.45 * uMid * 2.2 + uSunColor * light * 1.5);
          // Street lamps, traffic and the lit centre line that marks the way ahead.
          float near = smoothstep(900.0, 60.0, vDepth);
          float lamp = smoothstep(1.6, 0.2, length(vec2(abs(w.x) - 9.6, (fract(w.y / 26.0) - 0.5) * 26.0)));
          color += vec3(1.0, 0.62, 0.25) * lamp * 2.4 * near;
          float crossing = smoothstep(1.7, 0.2, length(vec2((fract(w.x / 24.0) - 0.5) * 24.0, 36.0 - block.y)));
          color += vec3(1.0, 0.66, 0.35) * crossing * city * (1.0 - avenue) * 1.5 * near;
          float dash = smoothstep(0.34, 0.2, abs(w.x)) * step(0.5, fract(w.y / 16.0));
          color += vec3(0.25, 1.0, 0.8) * dash * 1.4 * near;
          float river = abs(w.x - 520.0 - 130.0 * sin(w.y * 0.0021) - 50.0 * sin(w.y * 0.006));
          float water = smoothstep(46.0, 42.0, river) * (1.0 - city);
          color = mix(color, mix(uMid * 0.8, uSunColor, 0.45) * 0.75, water);
          gl_FragColor = vec4(haze(color, vDepth), 1.0);
          ${OUTPUT}
        }`,
    }),
  );
  ground.frustumCulled = false;
  group.add(ground);

  const random = sequence(77);
  const cityBox = new THREE.BoxGeometry(1, 1, 1);
  const COUNT = 330;
  const lots = Array.from({ length: COUNT }, (_, i) => {
    const column = 1 + Math.floor(random() ** 1.5 * 6);
    const side = i % 2 ? 1 : -1;
    const x = side * (62 * column + 31 + (random() - 0.5) * 24);
    const tall = 14 + random() ** 2.4 * 95 * (column < 4 ? 1 : 0.6);
    return { x, z: random() * 1500, w: 13 + random() * 14, h: tall, l: 13 + random() * 16, s: random() };
  });
  cityBox.setAttribute('aPlace', scatter(COUNT, (i) => [lots[i].x, lots[i].z, 0, lots[i].s])(4));
  cityBox.setAttribute('aSize', scatter(COUNT, (i) => [lots[i].w, lots[i].h, lots[i].l])(3));
  const cityMaterial = buildingMaterial();
  cityMaterial.uniforms.uSink = sink;
  const city = new THREE.InstancedMesh(cityBox, cityMaterial, COUNT);
  city.frustumCulled = false;
  group.add(city);

  return {
    group,
    update(d) {
      sink.value = Math.max(0, d - 1900) ** 1.25 * 0.09;
      ground.material.uniforms.uSnap.value = Math.floor(d / 32.727) * 32.727;
      group.visible = d < 3700;
      city.visible = d < BUILT_UNTIL + 60;
    },
  };
}

/** A sheet of cloud. Overhead at first, then a sea of cloud falling away below. */
export function createCloudDeck() {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uFade: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uDist;
      varying vec3 vPos; varying vec2 vMap; varying float vDepth;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xyz;
        vMap = vec2(world.x, world.z - uDist);
        vec4 view = viewMatrix * world;
        vDepth = length(view.xyz);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform float uFade, uTime;
      uniform vec3 uFog, uSunColor, uMid, uTop, uSun;
      varying vec3 vPos; varying vec2 vMap; varying float vDepth;
      void main() {
        vec2 p = vMap * 0.0016;
        float warp = fbm(p * 0.7 + 3.0);
        float n = fbm(p * 1.6 + warp * 1.8);
        float lit = fbm(p * 1.6 + warp * 1.8 + vec2(uSun.x, -0.5) * 0.2);
        bool below = vPos.y < cameraPosition.y;
        float body = below ? smoothstep(0.12, 0.42, n) : smoothstep(0.34, 0.62, n) * 0.85;
        float shade = clamp((n - lit) * 4.0 + 0.5, 0.0, 1.0);
        vec3 dark = mix(uMid, uTop, 0.35) * 0.75;
        vec3 color = mix(dark, mix(uFog, vec3(1.0), 0.35), shade * 0.75 + n * 0.35);
        color += uSunColor * pow(shade, 4.0) * 0.25;
        color = mix(color, uFog, smoothstep(900.0, 5200.0, vDepth));
        float alpha = body * uFade * smoothstep(5200.0, 1700.0, vDepth) * smoothstep(20.0, 160.0, abs(vPos.y - cameraPosition.y) + vDepth * 0.12);
        gl_FragColor = vec4(color, alpha);
        ${OUTPUT}
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(13000, 9000).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return {
    mesh,
    update(d) {
      mesh.visible = d < 7200;
      const height = d < 3000 ? 60 + (3000 - d) * 0.24 : 26 - (d - 3000) * 0.17;
      mesh.position.set(0, height, -3200);
      material.uniforms.uFade.value =
        smoothstep(d, 100, 1500) *
        0.9 *
        (1 - smoothstep(d, 5400, 7000)) *
        smoothstep(Math.abs(height - 32), 8, 110);
    },
  };
}

/** Individual clouds that rush past. They thin out near the flight line so the way stays visible. */
export function createCloudPuffs(count) {
  const random = sequence(991);
  const geometry = new THREE.InstancedBufferGeometry().copy(
    /** @type {any} */ (new THREE.PlaneGeometry(1, 1)),
  );
  geometry.instanceCount = count;
  geometry.setAttribute(
    'aPuff',
    scatter(count, () => {
      const side = random() < 0.5 ? -1 : 1;
      return [side * (18 + random() ** 1.6 * 520), -90 + random() * 230, random() * 1400, random()];
    })(4),
  );
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAmount: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uDist, uAmount;
      attribute vec4 aPuff;
      varying vec2 vUv; varying float vSeed, vAlpha, vDepth;
      void main() {
        vUv = uv - 0.5; vSeed = aPuff.w;
        float z = mod(aPuff.z + uDist, 1400.0) - 1360.0;
        float size = (60.0 + 130.0 * fract(aPuff.w * 7.3)) * (0.6 + min(abs(aPuff.x) / 260.0, 1.0));
        vec4 view = viewMatrix * vec4(aPuff.x, aPuff.y, z, 1.0);
        vDepth = -view.z;
        view.xy += vUv * vec2(size * 1.5, size);
        float on = step(fract(aPuff.w * 3.7), uAmount);
        vAlpha = on * smoothstep(10.0, 150.0, vDepth) * smoothstep(1340.0, 900.0, vDepth);
        vAlpha *= mix(0.42, 0.95, smoothstep(40.0, 150.0, abs(aPuff.x)));
        if (vAlpha < 0.01) view = vec4(0.0, 0.0, 10.0, 1.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE} ${FOG}
      uniform vec3 uMid, uTop, uSunColor;
      varying vec2 vUv; varying float vSeed, vAlpha, vDepth;
      void main() {
        vec2 p = vUv * 2.0;
        float n = fbm(vUv * 5.0 + vSeed * 60.0);
        float r = length(p * vec2(1.0, 1.15 + 0.5 * step(p.y, 0.0)));
        float shape = smoothstep(1.0, 0.1, r + (n - 0.45) * 1.1);
        float alpha = shape * vAlpha;
        if (alpha < 0.01) discard;
        float top = smoothstep(-0.5, 0.7, p.y + (n - 0.5) * 1.6);
        vec3 color = mix(mix(uMid, uTop, 0.3) * 0.85, mix(uFog, vec3(1.0, 0.96, 0.94), 0.45), top);
        color += uSunColor * pow(top, 3.0) * 0.12;
        gl_FragColor = vec4(haze(color, vDepth * 1.1), alpha);
        ${OUTPUT}
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    update(d) {
      const amount = 0.16 * smoothstep(d, 300, 1500) + 0.84 * smoothstep(d, 1700, 2900);
      material.uniforms.uAmount.value =
        amount * (1 - 0.72 * smoothstep(d, 3200, 3900)) * (1 - smoothstep(d, 4800, 6200));
      mesh.visible = material.uniforms.uAmount.value > 0.01;
    },
  };
}

/** Fine specks that stretch into streaks with speed. */
export function createDust(count) {
  const random = sequence(4242);
  const spots = [];
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 9 + random() ** 0.7 * 150;
    const place = [Math.cos(angle) * radius, 26 + Math.sin(angle) * radius, random() * 700];
    spots.push(...place, 0, ...place, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  geometry.setAttribute('aSpot', new THREE.BufferAttribute(new Float32Array(spots), 4));
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uStretch: { value: 1 }, uTint: { value: new THREE.Color() } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uDist, uStretch;
      attribute vec4 aSpot;
      varying float vAlpha;
      void main() {
        float z = mod(aSpot.z + uDist, 700.0) - 680.0;
        z -= aSpot.w * uStretch;
        vAlpha = smoothstep(-680.0, -420.0, z) * (1.0 - aSpot.w * 0.9) * smoothstep(14.0, -20.0, z);
        gl_Position = projectionMatrix * viewMatrix * vec4(aSpot.xy, z, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; varying float vAlpha;
      void main() { gl_FragColor = vec4(uTint * vAlpha, vAlpha); ${OUTPUT} }`,
  });
  const mesh = new THREE.LineSegments(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    update(d, speed, calm) {
      material.uniforms.uStretch.value = calm ? 1.5 : 1 + Math.min(70, speed * 0.05);
      const space = smoothstep(d, 6000, 9000);
      const strength = (0.12 + 0.4 * space) * (0.6 + Math.min(1.4, speed / 500));
      material.uniforms.uTint.value.setRGB(0.75, 0.88, 1).multiplyScalar(strength);
    },
  };
}
