import * as THREE from 'three';
import { OUTPUT, shared } from './shared.js';

/** Sparks, debris and glints, all in one draw call. */
export function createSparks(limit) {
  const position = new Float32Array(limit * 3);
  const color = new Float32Array(limit * 3);
  const look = new Float32Array(limit * 2);
  const live = [];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('aLook', new THREE.BufferAttribute(look, 2));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute vec2 aLook; uniform float uScale; varying vec3 vColor; varying float vFade;
      void main() { vColor = color; vFade = aLook.y;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = min(aLook.x * uScale / max(-view.z, 1.0), 220.0);
        gl_Position = projectionMatrix * view; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor; varying float vFade;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(1.0 - r, 0.0), 2.0) * vFade;
        gl_FragColor = vec4(vColor * a * 2.0, a); ${OUTPUT} }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 8;

  const paint = new THREE.Color();
  const burst = (x, y, d, { count, speed, life, size, colors, forward = 0 }) => {
    for (let i = 0; i < count && live.length < limit; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const v = speed * (0.25 + Math.random() * 0.75);
      live.push({
        x,
        y,
        d,
        vx: Math.cos(a) * r * v,
        vy: Math.sin(a) * r * v,
        vd: u * v + forward,
        age: 0,
        life: life * (0.5 + Math.random() * 0.5),
        size: size * (0.5 + Math.random()),
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  };

  return {
    points,
    clear: () => {
      live.length = 0;
    },
    explode(x, y, d, forward) {
      burst(x, y, d, {
        count: 16,
        speed: 14,
        life: 0.7,
        size: 9,
        forward,
        colors: ['#ff7a24', '#ffb545', '#ff4a1c'],
      });
      burst(x, y, d, {
        count: 46,
        speed: 62,
        life: 0.9,
        size: 1.7,
        forward,
        colors: ['#ffd27a', '#ff8a3a', '#fff3d0'],
      });
    },
    glint(x, y, d, forward) {
      burst(x, y, d, {
        count: 14,
        speed: 26,
        life: 0.45,
        size: 1.5,
        forward,
        colors: ['#ffd84a', '#fff1b0'],
      });
    },
    muzzle(x, y, d, forward) {
      burst(x, y, d, { count: 4, speed: 8, life: 0.12, size: 2.2, forward, colors: ['#8affc0'] });
    },
    setScale: (height) => {
      material.uniforms.uScale.value = height;
    },
    update(dt, d) {
      let n = 0;
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.age += dt;
        if (p.age >= p.life) {
          live[i] = live[live.length - 1];
          live.pop();
        }
      }
      for (const p of live) {
        const drag = Math.exp(-dt * 2.2);
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.d += p.vd * dt;
        position[n * 3] = p.x;
        position[n * 3 + 1] = p.y;
        position[n * 3 + 2] = d - p.d;
        paint.set(p.color).toArray(color, n * 3);
        const left = 1 - p.age / p.life;
        look[n * 2] = p.size * (0.6 + 0.7 * (1 - left));
        look[n * 2 + 1] = left ** 1.4;
        n++;
      }
      geometry.setDrawRange(0, n);
      for (const a of Object.values(geometry.attributes)) a.needsUpdate = true;
    },
  };
}

/** Two ribbons of light behind the rim that show the path just flown. */
export function createTrails() {
  const LENGTH = 34;
  const history = [];
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color() } },
    vertexShader: `attribute float aAge; varying float vAge; void main() { vAge = aAge;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; varying float vAge;
      void main() { float a = pow(clamp(1.0 - vAge, 0.0, 1.0), 2.0) * 0.55; gl_FragColor = vec4(uColor * a, a); ${OUTPUT} }`,
  });
  const ribbons = [-1, 1].map((side) => {
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(LENGTH * 6);
    const age = new Float32Array(LENGTH * 2).map((_, i) => Math.floor(i / 2) / (LENGTH - 1));
    const index = [];
    for (let i = 0; i < LENGTH - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aAge', new THREE.BufferAttribute(age, 1));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { side, position, geometry };
  });
  return {
    group,
    clear: () => {
      history.length = 0;
    },
    update(ship, time, boosting) {
      history.unshift({ x: ship.position.x, y: ship.position.y, roll: ship.rotation.z, time });
      while (history.length > 2 && time - history[history.length - 1].time > 0.4) history.pop();
      material.uniforms.uColor.value.set(boosting ? '#ff9a3a' : '#38ffd0');
      const span = boosting ? 0.34 : 0.2;
      let cursor = 0;
      for (let i = 0; i < LENGTH; i++) {
        const age = (i / (LENGTH - 1)) * span;
        while (cursor < history.length - 2 && time - history[cursor + 1].time < age) cursor++;
        const a = history[cursor];
        const b = history[Math.min(cursor + 1, history.length - 1)];
        const gap = a.time - b.time;
        const t = gap > 0 ? Math.min(1, Math.max(0, (a.time - (time - age)) / gap)) : 0;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        const z = (i / (LENGTH - 1)) * 26;
        const cos = Math.cos(a.roll);
        const sin = Math.sin(a.roll);
        for (const ribbon of ribbons) {
          const out = ribbon.side * 2.9;
          for (const [k, w] of [-0.09, 0.09].entries()) {
            const at = (i * 2 + k) * 3;
            ribbon.position[at] = x + cos * (out + w);
            ribbon.position[at + 1] = y + sin * (out + w);
            ribbon.position[at + 2] = z;
          }
        }
      }
      for (const { geometry } of ribbons) geometry.attributes.position.needsUpdate = true;
    },
  };
}

export function createBolts(limit) {
  const mesh = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.32, 9, 4, 10).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#5dffb0').multiplyScalar(3) }),
    limit,
  );
  mesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  return {
    mesh,
    update(bolts, d) {
      mesh.count = Math.min(limit, bolts.length);
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, matrix.makeTranslation(bolts[i].x, bolts[i].y, d - bolts[i].d));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Two brackets floating ahead of the ship that show where it is pointing. */
export function createSight() {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; void main() {
      vec2 p = abs(vUv); float edge = max(p.x, p.y);
      float line = step(0.86, edge) * step(edge, 0.98) * step(0.55, min(p.x, p.y));
      float dot2 = step(length(vUv), 0.07);
      float a = max(line, dot2) * 0.75; gl_FragColor = vec4(vec3(0.55, 1.0, 0.85), a); ${OUTPUT} }`,
  });
  for (const [z, size] of [
    [-70, 5.4],
    [-150, 6.4],
  ]) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    mesh.position.z = z;
    mesh.renderOrder = 20;
    group.add(mesh);
  }
  return group;
}
