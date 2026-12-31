import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, OUTPUT, shared } from './shared.js';

const { smoothstep, lerp } = THREE.MathUtils;

const PLANET = /* glsl */ `
  ${NOISE}
  uniform float uKind, uFade, uTime;
  uniform vec3 uA, uB, uC, uAir, uLight;
  varying vec3 vN, vView, vLocal;
  void main() {
    vec3 n = normalize(vN), g = normalize(vLocal);
    vec4 t = textureCube(uNoise, g);
    vec3 color; float glow = 0.0;
    if (uKind < 0.5) {
      // Cratered rock
      vec4 u = textureCube(uNoise, normalize(g.zxy + 0.2));
      float pits = smoothstep(0.62, 0.7, u.b) * 0.5 + smoothstep(0.55, 0.75, t.b) * 0.3;
      color = mix(uA, uB, smoothstep(0.35, 0.65, t.a)) * (0.7 + 0.6 * t.g) - pits * 0.14;
      n = normalize(n + (vec3(t.b, u.b, t.g) - 0.5) * 0.35);
    } else if (uKind < 1.5) {
      // Banded gas giant
      float warp = (t.g - 0.5) * 0.16 + (t.a - 0.5) * 0.08;
      float bands = 0.5 + 0.5 * sin((g.y + warp) * 26.0) * (0.6 + 0.4 * sin(g.y * 9.0));
      color = mix(uA, uB, bands);
      color = mix(color, uC, smoothstep(0.55, 0.9, t.g) * 0.55);
      float storm = length((g - normalize(vec3(-0.35, -0.3, 0.88))) * vec3(1.0, 2.0, 1.0));
      color = mix(uC * 1.1, color, smoothstep(0.1, 0.24, storm + (t.b - 0.5) * 0.08));
    } else {
      // Dark crust split by glowing cracks
      float crack = 1.0 - smoothstep(0.0, 0.07, abs(t.r - 0.5));
      crack += (1.0 - smoothstep(0.0, 0.045, abs(t.g - 0.55))) * 0.7;
      color = mix(uA, uB, t.b);
      glow = crack * (0.6 + 0.6 * t.a);
    }
    float day = smoothstep(-0.1, 0.65, dot(n, uLight));
    float rim = pow(clamp(1.0 - dot(normalize(vN), normalize(vView)), 0.0, 1.0), 3.0);
    color = color * (0.025 + 1.35 * day) + uC * glow * 1.6 * step(1.5, uKind);
    color += uAir * rim * (0.12 + 1.0 * smoothstep(-0.35, 0.6, dot(normalize(vN), uLight)));
    gl_FragColor = vec4(max(color, 0.0), uFade);
    ${OUTPUT}
  }`;

function planet({ kind, radius, a, b, c, air, rings = false, light = [-0.55, 0.5, 0.66] }) {
  const group = new THREE.Group();
  const fade = { value: 0 };
  const uniforms = {
    ...shared,
    uFade: fade,
    uKind: { value: kind },
    uA: { value: new THREE.Color(a) },
    uB: { value: new THREE.Color(b) },
    uC: { value: new THREE.Color(c) },
    uAir: { value: new THREE.Color(air) },
    uLight: { value: new THREE.Vector3(...light).normalize() },
  };
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 80, 50),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec3 vN, vView, vLocal;
        void main() {
          vLocal = position;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vView = normalize(cameraPosition - world.xyz);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: PLANET,
    }),
  );
  group.add(ball);
  if (rings) {
    const disk = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.35, radius * 2.4, 140, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uRadius: { value: radius } },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec3 vLocal; void main() { vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          ${NOISE}
          uniform float uFade, uRadius; uniform vec3 uB, uC;
          varying vec3 vLocal;
          void main() {
            float r = length(vLocal.xz) / uRadius;
            float bands = vnoise(vec2(r * 34.0, 1.0)) * 0.6 + vnoise(vec2(r * 120.0, 4.0)) * 0.4;
            float gap = 1.0 - smoothstep(0.02, 0.0, abs(r - 1.93) - 0.025);
            float alpha = bands * smoothstep(1.35, 1.45, r) * smoothstep(2.4, 2.25, r) * gap;
            gl_FragColor = vec4(mix(uB, uC, bands) * 0.95, alpha * 0.85 * uFade);
            ${OUTPUT}
          }`,
      }),
    );
    group.add(disk);
  }
  group.rotation.set(0.32, 0, -0.38);
  return { object: group, setFade: (v) => (fade.value = v), spin: ball };
}

function fromParts(parts, material) {
  const list = parts.map(([geometry, color, power = 1]) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    const paint = new THREE.Color(color).multiplyScalar(power);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) paint.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  return new THREE.Mesh(mergeGeometries(list), material);
}

/** A slowly turning station in low orbit. */
function station() {
  const group = new THREE.Group();
  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.5,
    roughness: 0.45,
    transparent: true,
  });
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
  const wheel = new THREE.Group();
  /** @type {any[]} */
  const body = [[new THREE.TorusGeometry(120, 13, 14, 90), '#cfd6e2']];
  const lamps = [];
  for (let i = 0; i < 4; i++) {
    body.push([new THREE.BoxGeometry(8, 214, 8).rotateZ((i * Math.PI) / 4), '#8c97aa']);
  }
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    if (i % 6 === 0) continue;
    lamps.push([
      new THREE.BoxGeometry(5, 5, 27.4).translate(120, 0, 0).rotateZ(a),
      i % 9 === 0 ? '#6ad8ff' : '#ffd49a',
      1.5,
    ]);
  }
  wheel.add(fromParts(body, solid), fromParts(lamps, light));
  group.add(wheel);
  /** @type {any[]} */
  const core = [
    [new THREE.CylinderGeometry(24, 24, 150, 20).rotateX(Math.PI / 2), '#dfe4ec'],
    [new THREE.CylinderGeometry(12, 26, 40, 20).rotateX(Math.PI / 2).translate(0, 0, 94), '#96a0b4'],
  ];
  for (const x of [-1, 1]) {
    core.push([new THREE.BoxGeometry(150, 3, 46).translate(x * 105, 0, -62), '#1d3d94']);
  }
  group.add(fromParts(core, solid));
  group.rotation.set(0.35, 0.75, 0.1);
  return {
    object: group,
    setFade: (v) => {
      solid.opacity = v;
      light.opacity = v;
    },
    spin: wheel,
    axis: 'z',
    rate: 0.12,
  };
}

/** A city-sized mothership hanging over the flight path. */
function mothership() {
  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.55,
    roughness: 0.5,
    transparent: true,
  });
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
  const profile = (points) =>
    new THREE.LatheGeometry(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
      72,
    );
  /** @type {any[]} */
  const body = [
    [
      profile([
        [5, -70],
        [90, -60],
        [230, -22],
        [420, 0],
        [430, 10],
        [250, 46],
        [130, 66],
        [70, 120],
        [5, 135],
      ]),
      '#4d4468',
    ],
  ];
  /** @type {any[]} */
  const lamps = [
    [new THREE.TorusGeometry(426, 4, 8, 120).rotateX(Math.PI / 2).translate(0, 5, 0), '#ff4ad0', 2],
    [new THREE.TorusGeometry(88, 5, 8, 70).rotateX(Math.PI / 2).translate(0, -62, 0), '#6affe0', 2.6],
    [new THREE.CircleGeometry(66, 40).rotateX(Math.PI / 2).translate(0, -71, 0), '#3fe8d0', 1.4],
  ];
  for (let ring = 0; ring < 4; ring++) {
    const count = 36 + ring * 18;
    for (let i = 0; i < count; i++) {
      if ((i * 7 + ring * 3) % 5 === 0) continue;
      const a = (i / count) * Math.PI * 2;
      const r = 130 + ring * 72;
      const y = -52 + ring * 14.5;
      lamps.push([
        new THREE.BoxGeometry(7, 3, 4).translate(Math.cos(a) * r, y, Math.sin(a) * r),
        ring % 2 ? '#ffd28a' : '#c9a2ff',
        1.6,
      ]);
    }
  }
  const group = new THREE.Group();
  group.add(fromParts(body, solid), fromParts(lamps, light));
  group.rotation.set(-0.08, 0, 0.12);
  return {
    object: group,
    setFade: (v) => {
      solid.opacity = v;
      light.opacity = v;
    },
    spin: group,
    rate: 0.05,
  };
}

/**
 * Landmarks that drift past at their own pace. Each one appears between `from` and `to`
 * metres, moving from far ahead to just behind the ship.
 */
export function createScenery(scene) {
  /** @type {any[]} */
  const items = [
    { ...station(), from: 7600, to: 10900, x: -330, y: 190, far: -3600, near: 260 },
    {
      ...planet({ kind: 0, radius: 900, a: '#6d6a70', b: '#b5aea6', c: '#d8d2c8', air: '#30343e' }),
      from: 10200,
      to: 15000,
      x: 1500,
      y: 560,
      far: -7800,
      near: 500,
    },
    {
      ...planet({
        kind: 1,
        radius: 1250,
        a: '#8f4f38',
        b: '#e0b283',
        c: '#fff0d6',
        air: '#c8743c',
        rings: true,
      }),
      from: 14100,
      to: 19000,
      x: -2100,
      y: 420,
      far: -9000,
      near: 300,
    },
    { ...mothership(), from: 16200, to: 18900, x: 260, y: 330, far: -4600, near: 620 },
    {
      ...planet({ kind: 1, radius: 700, a: '#14507e', b: '#47b0c4', c: '#d8fbff', air: '#3cc4ff' }),
      from: 17600,
      to: 21400,
      x: 1500,
      y: 420,
      far: -8000,
      near: 300,
    },
    {
      ...planet({ kind: 2, radius: 800, a: '#120a0c', b: '#3a1c1a', c: '#ff5a1c', air: '#a02a10' }),
      from: 19700,
      to: 23600,
      x: -1500,
      y: 340,
      far: -7600,
      near: 400,
    },
  ];
  for (const item of items) {
    item.object.visible = false;
    scene.add(item.object);
  }
  return {
    update(d, dt) {
      for (const item of items) {
        const t = (d - item.from) / (item.to - item.from);
        item.object.visible = t > 0 && t < 1;
        if (!item.object.visible) continue;
        item.object.position.set(item.x, item.y, lerp(item.far, item.near, t));
        item.setFade(smoothstep(t, 0, 0.1));
        const axis = item.axis ?? 'y';
        item.spin.rotation[axis] += dt * (item.rate ?? 0.025);
      }
    },
  };
}
