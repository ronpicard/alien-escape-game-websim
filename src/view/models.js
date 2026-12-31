import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingMaterial } from './land.js';

const HALF = Math.PI / 2;
const HAZARD = '#ff4a2a';

/** Collects simple shapes and merges them, so each model costs one or two draw calls. */
class Kit {
  constructor() {
    this.solids = [];
    this.lights = [];
  }

  add(list, geometry, color, { at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] } = {}, power = 1) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(...size),
      ),
    );
    const paint = new THREE.Color(color).multiplyScalar(power);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) paint.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    list.push(g);
    return this;
  }

  solid(geometry, color, place) {
    return this.add(this.solids, geometry, color, place);
  }

  light(geometry, color, place, power = 2.4) {
    return this.add(this.lights, geometry, color, place, power);
  }

  build() {
    return {
      solid: this.solids.length ? mergeGeometries(this.solids) : null,
      light: this.lights.length ? mergeGeometries(this.lights) : null,
    };
  }
}

const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const ball = (r, detail = 14) => new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7));
const tube = (a, b, h, sides = 14) => new THREE.CylinderGeometry(a, b, h, sides);
/** Turn a profile around the vertical axis. Points must rise, or the surface faces inwards. */
const lathe = (points, sides = 48) =>
  new THREE.LatheGeometry(
    points.toSorted((a, b) => a[1] - b[1]).map(([x, y]) => new THREE.Vector2(x, y)),
    sides,
  );
const ring = (r, thick, sides = 40) => new THREE.TorusGeometry(r, thick, 8, sides);

/** A thin wing between a root and a tip. */
function wing(root, tip, span, sweep, thick = 0.22) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -root / 2);
  shape.lineTo(span, sweep - tip / 2);
  shape.lineTo(span, sweep + tip / 2);
  shape.lineTo(0, root / 2);
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateX(HALF);
}

function bothSides(kit, geometry, color, at, turn = [0, 0, 0]) {
  kit.solid(geometry, color, { at, turn });
  const other = geometry.clone().scale(-1, 1, 1);
  // Mirroring flips the triangle order, so put it back.
  const g = other.index ? other.toNonIndexed() : other;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (const a of [p, n]) {
    for (let i = 0; i < a.count; i += 3) {
      const v = [a.getX(i), a.getY(i), a.getZ(i)];
      a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1));
      a.setXYZ(i + 1, v[0], v[1], v[2]);
    }
  }
  kit.solid(g, color, { at: [-at[0], at[1], at[2]], turn });
}

function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(4.5, 4);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const lump = (x, y, z, f) =>
    Math.sin(x * f + seed) * Math.sin(y * f * 1.1 + seed * 2) * Math.sin(z * f * 0.9 + seed * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const { x, y, z } = v;
    const bump = 1 + 0.3 * lump(x, y, z, 0.5) + 0.16 * lump(y, z, x, 1.1) + 0.07 * lump(z, x, y, 2.6);
    v.multiplyScalar(bump);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function buildShapes() {
  const shapes = {};

  shapes.tank = [
    new Kit()
      .solid(box(5.4, 1.4, 8.6), '#3c4a35', { at: [0, 0, 0] })
      .solid(box(1.4, 1.6, 9.2), '#1b1e20', { at: [2.6, -0.7, 0] })
      .solid(box(1.4, 1.6, 9.2), '#1b1e20', { at: [-2.6, -0.7, 0] })
      .solid(tube(1.7, 2.1, 1.3, 8), '#4c5d42', { at: [0, 1.2, 0.4] })
      .solid(tube(0.22, 0.28, 6.4), '#262c26', { at: [0, 1.6, 4], turn: [HALF - 0.2, 0, 0] })
      .light(ball(0.3), HAZARD, { at: [1.2, 2, -0.6] })
      .light(box(0.8, 0.3, 0.1), '#fff0c0', { at: [1.6, 0.2, 4.35] })
      .light(box(0.8, 0.3, 0.1), '#fff0c0', { at: [-1.6, 0.2, 4.35] })
      .build(),
  ];

  const heli = new Kit()
    .solid(ball(1.9, 20), '#c33a2c', { at: [0, 0, 2], size: [0.95, 1, 1.6] })
    .solid(ball(1.45, 18), '#0d1a2c', { at: [0, 0.25, 3.5], size: [0.95, 0.9, 1.2] })
    .solid(tube(0.7, 0.24, 6.6), '#c33a2c', { at: [0, 0.4, -3], turn: [HALF, 0, 0] })
    .solid(box(0.2, 2.6, 1.3), '#e8e3da', { at: [0, 1.4, -6], turn: [-0.3, 0, 0] })
    .solid(tube(0.2, 0.2, 1.4), '#444a55', { at: [0, 2.2, 1.6] })
    .solid(box(0.16, 0.16, 5.4), '#444a55', { at: [1.3, -2.3, 1.8] })
    .solid(box(0.16, 0.16, 5.4), '#444a55', { at: [-1.3, -2.3, 1.8] })
    .light(ball(0.26), HAZARD, { at: [0, 2.7, -6.3] })
    .light(ball(0.3), '#fff4d0', { at: [0, -1.5, 3.8] })
    .build();
  shapes.helicopter = [heli];

  const planes = ['#e9e6df', '#d8dee8', '#f0c24a'].map((body) => {
    const kit = new Kit()
      .solid(tube(0.95, 0.35, 8.5, 18), body, { at: [0, 0, -3], turn: [HALF, 0, 0] })
      .solid(tube(0.8, 0.95, 5, 18), body, { at: [0, 0, 3.6], turn: [HALF, 0, 0] })
      .solid(tube(0.3, 0.8, 1, 18), '#30343c', { at: [0, 0, 6.6], turn: [HALF, 0, 0] })
      .solid(ball(0.85), '#0e1c30', { at: [0, 0.7, 2.2], size: [0.9, 0.8, 1.8] })
      .solid(box(0.2, 2.6, 1.6), '#b8342a', { at: [0, 1.4, -6.6], turn: [-0.35, 0, 0] })
      .light(ball(0.28), HAZARD, { at: [-10.6, 0.5, 1] })
      .light(ball(0.28), '#4dffa0', { at: [10.6, 0.5, 1] });
    bothSides(kit, wing(3.2, 2, 10.6, -0.3), body, [0, 0.6, 1.2]);
    bothSides(kit, wing(1.7, 1, 3.6, -0.3), '#b8342a', [0, 0.3, -6.6]);
    return kit.build();
  });
  shapes.airplane = planes;

  shapes.parachutist = ['#ff6a3a', '#3f7bff', '#ffd23f'].map((color) => {
    const kit = new Kit();
    for (let i = 0; i < 12; i++) {
      kit.solid(
        new THREE.SphereGeometry(4.8, 5, 8, (i * Math.PI) / 6, Math.PI / 6, 0, HALF * 0.86),
        i % 2 ? color : '#fbf4e8',
        { at: [0, 3.4, 0], size: [1, 0.72, 1] },
      );
    }
    for (const [x, z] of [
      [4.3, 0],
      [-4.3, 0],
      [0, 4.3],
      [0, -4.3],
      [3, 3],
      [-3, -3],
    ]) {
      const from = new THREE.Vector3(x, 3.9, z);
      const to = new THREE.Vector3(0, -1.4, 0);
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const spin = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        from.clone().sub(to).normalize(),
      );
      const e = new THREE.Euler().setFromQuaternion(spin);
      kit.solid(tube(0.04, 0.04, from.distanceTo(to), 4), '#d8d8d8', {
        at: mid.toArray(),
        turn: [e.x, e.y, e.z],
      });
    }
    return kit
      .solid(new THREE.CapsuleGeometry(0.5, 1, 4, 10), '#2c3850', { at: [0, -2, 0] })
      .solid(ball(0.46), '#f0c8a0', { at: [0, -0.8, 0] })
      .solid(box(0.35, 1.5, 0.4), '#1c2436', { at: [0.3, -3.4, 0.2], turn: [-0.3, 0, 0] })
      .solid(box(0.35, 1.5, 0.4), '#1c2436', { at: [-0.3, -3.4, 0.2], turn: [-0.3, 0, 0] })
      .light(ball(0.2), HAZARD, { at: [0, -1.9, 0.6] })
      .build();
  });

  shapes.balloon = [
    ['#e2453c', '#ffd9a0'],
    ['#5b46c8', '#ff9a4a'],
    ['#1c93a8', '#fff1cf'],
  ].map(([a, b]) => {
    const kit = new Kit();
    const profile = [
      [1.3, -6.4],
      [2.6, -4.2],
      [4.8, -1],
      [5.8, 2],
      [5.4, 5],
      [3.6, 7.3],
      [0.05, 8.3],
    ];
    const curve = new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y)));
    for (let i = 0; i < 12; i++) {
      kit.solid(
        new THREE.LatheGeometry(curve.getPoints(16), 3, (i * Math.PI) / 6, Math.PI / 6),
        i % 2 ? a : b,
      );
    }
    return kit
      .solid(box(2, 1.6, 2), '#7a4e2b', { at: [0, -8.6, 0] })
      .solid(tube(0.05, 0.05, 2.2, 4), '#444', { at: [0.8, -7, 0.8] })
      .solid(tube(0.05, 0.05, 2.2, 4), '#444', { at: [-0.8, -7, 0.8] })
      .solid(tube(0.05, 0.05, 2.2, 4), '#444', { at: [0.8, -7, -0.8] })
      .solid(tube(0.05, 0.05, 2.2, 4), '#444', { at: [-0.8, -7, -0.8] })
      .light(tube(0.05, 0.45, 1.4), '#ffb84a', { at: [0, -6.4, 0] }, 4)
      .build();
  });

  const jet = new Kit()
    .solid(tube(0.95, 1.1, 10, 14), '#8d9bb0', { at: [0, 0, -1.4], turn: [HALF, 0, 0] })
    .solid(tube(0.06, 0.95, 4.6, 14), '#6d7a90', { at: [0, 0, 5.8], turn: [HALF, 0, 0] })
    .solid(ball(0.8), '#e0a030', { at: [0, 0.8, 2.6], size: [0.8, 0.8, 2] })
    .solid(tube(0.9, 0.7, 1, 14), '#23262e', { at: [0, 0, -6.8], turn: [HALF, 0, 0] })
    .light(tube(0.65, 0.65, 0.2, 14), '#6ab8ff', { at: [0, 0, -7.3], turn: [HALF, 0, 0] }, 4)
    .light(ball(0.24), HAZARD, { at: [-6.6, 0, -2.2] })
    .light(ball(0.24), HAZARD, { at: [6.6, 0, -2.2] });
  bothSides(jet, wing(6.4, 1.4, 6.4, -2.3), '#76849b', [0.4, 0, -0.6]);
  bothSides(jet, wing(2.4, 1, 2.8, -1.1), '#76849b', [0.4, 0, -5.6]);
  jet.solid(box(0.16, 2.6, 2), '#76849b', { at: [0.9, 1.6, -5], turn: [-0.4, 0, -0.25] });
  jet.solid(box(0.16, 2.6, 2), '#76849b', { at: [-0.9, 1.6, -5], turn: [-0.4, 0, 0.25] });
  shapes.jet = [jet.build()];

  const panels = (kit, color) => {
    for (const side of [-1, 1]) {
      kit.solid(tube(0.12, 0.12, 3, 6), '#aab', { at: [side * 2.6, 0, 0], turn: [0, 0, HALF] });
      for (let i = 0; i < 3; i++) {
        const x = side * (4.3 + i * 2.5);
        kit.solid(box(2.3, 0.16, 3.9), '#c8ccd6', { at: [x, 0, 0], turn: [0.35, 0, 0] });
        for (const z of [-0.95, 0.95]) {
          kit.solid(box(2.05, 0.2, 1.75), color, { at: [x, z * -0.34, z], turn: [0.35, 0, 0] });
        }
      }
    }
    return kit;
  };
  shapes.satellite = [
    panels(new Kit(), '#1b3f9c')
      .solid(box(2.6, 2.8, 3.6), '#d9a441')
      .solid(box(2.7, 0.5, 3.7), '#f1efe8', { at: [0, 0.9, 0] })
      .solid(
        lathe(
          [
            [0.1, 0],
            [1, 0.25],
            [1.9, 1],
          ],
          24,
        ),
        '#f1efe8',
        { at: [0, 0, 2.1], turn: [HALF, 0, 0] },
      )
      .solid(tube(0.07, 0.07, 3, 5), '#dcdcdc', { at: [0.7, 2.4, -1] })
      .light(ball(0.3), HAZARD, { at: [0.7, 3.9, -1] })
      .light(ball(0.26), HAZARD, { at: [0, -1.6, 1.4] })
      .build(),
    panels(new Kit(), '#3a2a86')
      .solid(tube(1.6, 1.6, 4.6, 8), '#e6e3dc', { turn: [HALF, 0, 0] })
      .solid(tube(1.7, 1.7, 0.6, 8), '#b0472e', { at: [0, 0, 1.2], turn: [HALF, 0, 0] })
      .solid(tube(0.5, 1.1, 1.1, 12), '#34383f', { at: [0, 0, -2.8], turn: [HALF, 0, 0] })
      .light(ball(0.3), HAZARD, { at: [0, 1.8, 1.2] })
      .light(ball(0.3), HAZARD, { at: [0, -1.8, 1.2] })
      .build(),
  ];

  shapes.asteroid = [1.3, 4.1, 7.7].map((seed, i) =>
    new Kit().solid(rockGeometry(seed), ['#8a7566', '#6f7280', '#8f6a55'][i]).build(),
  );

  shapes.saucer = [
    ['#7a2f86', '#ff3fa4'],
    ['#8c3626', '#ff7a2a'],
    ['#4a3a9c', '#c86bff'],
  ].map(([hull, glow]) => {
    const kit = new Kit()
      .solid(
        lathe([
          [0.1, -1.3],
          [2.2, -1.1],
          [5, -0.1],
          [5.1, 0.12],
          [2.6, 0.85],
          [1.9, 1],
        ]),
        hull,
      )
      .solid(ball(1.9, 20), '#1a0a26', { at: [0, 0.8, 0], size: [1, 0.85, 1] })
      .light(ring(4.95, 0.13), glow, { at: [0, 0.02, 0], turn: [HALF, 0, 0] })
      .light(tube(1.5, 1.1, 0.2, 20), glow, { at: [0, -1.3, 0] });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      kit.light(ball(0.24, 8), '#ffe9b0', { at: [Math.cos(a) * 3.6, 0.56, Math.sin(a) * 3.6] });
    }
    return kit.build();
  });

  shapes.crystal = ['#46d8ff', '#ff5a7a', '#a4ff5a'].map((color) => {
    const kit = new Kit().light(new THREE.OctahedronGeometry(1.5), color, { size: [1, 1.6, 1] }, 3);
    const shard = new THREE.OctahedronGeometry(1.3);
    for (const [x, y, z, s, t] of [
      [0, 0, 0, 1, 0],
      [1.9, -0.6, 0.3, 0.62, -0.5],
      [-1.8, -0.8, -0.4, 0.66, 0.45],
      [0.4, -1, 1.8, 0.55, 0.2],
      [-0.3, 1, -1.6, 0.5, -0.25],
    ]) {
      kit.solid(shard, color, { at: [x, y, z], turn: [t, 0, t], size: [s * 1.7, s * 3.8, s * 1.7] });
    }
    return kit.build();
  });

  const mine = new Kit()
    .solid(ball(2.2, 20), '#2a2d38')
    .light(ring(2.25, 0.16), HAZARD, { turn: [HALF, 0, 0] });
  mine.light(ring(2.25, 0.12), HAZARD);
  const spikes = new THREE.IcosahedronGeometry(1).attributes.position;
  for (let i = 0; i < spikes.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(spikes, i);
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()),
    );
    mine.solid(tube(0.02, 0.42, 1.5, 6), '#8a90a0', {
      at: v.clone().multiplyScalar(2.7).toArray(),
      turn: [e.x, e.y, e.z],
    });
  }
  shapes.mine = [mine.build()];
  return shapes;
}

export function createModels() {
  const shapes = buildShapes();
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
  const rough = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const gem = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.78,
    flatShading: true,
  });
  const light = new THREE.MeshBasicMaterial({ vertexColors: true });
  const rotorMaterial = new THREE.MeshBasicMaterial({
    color: '#dfe8ff',
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tower = buildingMaterial();
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const beacon = new THREE.SphereGeometry(0.7, 10, 8);
  const band = new THREE.BoxGeometry(15.2, 0.5, 15.2);
  const alarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(HAZARD).multiplyScalar(2.4) });
  const disc = new THREE.CircleGeometry(6, 28).rotateX(-HALF);
  const blade = new THREE.BoxGeometry(12, 0.08, 0.4);
  const prop = new THREE.CircleGeometry(2, 20);
  const bladeMaterial = new THREE.MeshStandardMaterial({ color: '#20242c', roughness: 0.6 });

  /** Build the drawn object for one obstacle. Shapes and materials are shared, so this is cheap. */
  function make(o) {
    const group = new THREE.Group();
    if (o.type === 'tower') {
      const body = new THREE.Mesh(unit, tower);
      body.scale.set(15, o.height, 15);
      const top = new THREE.Mesh(beacon, alarm);
      top.position.y = o.height / 2 + 1;
      const upper = new THREE.Mesh(band, alarm);
      upper.position.y = o.height / 2 - 0.3;
      group.add(body, top, upper);
      group.userData.animate = (t) => {
        const on = Math.sin(t * 5 + o.turn) > -0.3;
        top.visible = on;
      };
      return group;
    }
    const options = shapes[o.type];
    const shape = options[Math.floor(o.look * options.length)];
    const body = new THREE.Group();
    const material = o.type === 'asteroid' ? rough : o.type === 'crystal' ? gem : solid;
    if (shape.solid) body.add(new THREE.Mesh(shape.solid, material));
    if (shape.light) body.add(new THREE.Mesh(shape.light, light));
    body.scale.setScalar(o.size);
    group.add(body);

    if (o.type === 'helicopter') {
      const spin = new THREE.Group();
      spin.add(new THREE.Mesh(blade, bladeMaterial), new THREE.Mesh(disc, rotorMaterial));
      spin.position.set(0, 2.9, 1.6);
      body.add(spin);
      body.rotation.y = (o.look - 0.5) * 0.7;
      group.userData.animate = (t) => {
        spin.rotation.y = t * 26;
      };
    } else if (o.type === 'airplane' || o.type === 'jet') {
      if (o.type === 'airplane') {
        const blur = new THREE.Mesh(prop, rotorMaterial);
        blur.position.z = 7.2;
        body.add(blur);
      }
      group.userData.animate = (t) => {
        body.rotation.z = -Math.cos(t * o.rate + o.turn) * 0.16;
      };
    } else if (o.type === 'asteroid') {
      group.userData.animate = (t) => {
        body.rotation.set(t * 0.4 * o.rate + o.turn, t * 0.3 * o.rate, 0);
      };
    } else if (o.type === 'saucer') {
      group.userData.animate = (t) => {
        body.rotation.y = t * 2;
        group.rotation.z = -Math.cos(t * o.rate + o.turn) * 0.22;
      };
    } else if (o.type === 'crystal' || o.type === 'mine') {
      group.userData.animate = (t) => {
        body.rotation.y = t * 0.8 + o.turn;
      };
    } else if (o.type === 'satellite') {
      group.userData.animate = (t) => {
        body.rotation.x = Math.sin(t * 0.3 + o.turn) * 0.15;
      };
    } else if (o.type === 'parachutist') {
      group.userData.animate = (t) => {
        body.rotation.z = Math.sin(t * o.rate + o.turn) * 0.1;
      };
    }
    return group;
  }

  return { make };
}

/** The player's saucer: brushed hull, glass dome, and a small green pilot. */
export function createShip() {
  const group = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: '#b9c6d8', metalness: 0.85, roughness: 0.28 });
  const dark = new THREE.MeshStandardMaterial({ color: '#27304a', metalness: 0.7, roughness: 0.4 });
  const skin = new THREE.MeshStandardMaterial({
    color: '#59e06a',
    roughness: 0.45,
    emissive: '#1a7a30',
    emissiveIntensity: 0.6,
  });
  const eye = new THREE.MeshStandardMaterial({ color: '#05070c', roughness: 0.1 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#38ffd0').multiplyScalar(2.2) });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#bff4ff',
    metalness: 0,
    roughness: 0.04,
    transparent: true,
    opacity: 0.22,
    clearcoat: 1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const part = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  part(
    lathe(
      [
        [1.25, 0.72],
        [1.5, 0.66],
        [2.1, 0.5],
        [2.75, 0.16],
        [2.95, 0.02],
      ],
      72,
    ),
    hull,
  );
  part(
    lathe(
      [
        [2.95, -0.06],
        [2.7, -0.22],
        [1.9, -0.5],
        [1.1, -0.66],
        [0.05, -0.7],
      ],
      72,
    ),
    dark,
  );
  part(ring(2.94, 0.06, 90), glow).rotation.x = HALF;
  part(ring(1.3, 0.09, 60), dark, 0, 0.72).rotation.x = HALF;
  part(ring(1.72, 0.03, 60), glow, 0, 0.6).rotation.x = HALF;
  part(ring(1.2, 0.08, 50), glow, 0, -0.66).rotation.x = HALF;

  // Panel lines and lights around the rim.
  const lamps = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const seam = part(box(0.04, 0.03, 1.1), dark, c * 2.12, 0.46, s * 2.12);
    seam.rotation.set(0.38, 0, 0);
    seam.rotation.order = 'YXZ';
    seam.rotation.y = -angle + HALF;
    const lamp = part(
      ball(0.085, 10),
      new THREE.MeshBasicMaterial({ color: '#fff' }),
      c * 2.52,
      0.34,
      s * 2.52,
    );
    lamps.push(lamp);
  }

  const dome = part(new THREE.SphereGeometry(1.22, 36, 18, 0, Math.PI * 2, 0, HALF), glass, 0, 0.7);
  dome.scale.y = 0.92;
  dome.renderOrder = 3;

  const pilot = new THREE.Group();
  const add = (geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    pilot.add(mesh);
    return mesh;
  };
  add(ball(0.5, 22), skin, 0, 0.58, 0, 1.05, 0.95, 0.9);
  add(ball(0.32, 16), skin, 0, 0.12, 0, 1, 1.1, 0.8);
  add(ball(0.17, 14), eye, 0.2, 0.6, -0.38, 0.8, 1.2, 0.5).rotation.z = 0.35;
  add(ball(0.17, 14), eye, -0.2, 0.6, -0.38, 0.8, 1.2, 0.5).rotation.z = -0.35;
  for (const side of [-1, 1]) {
    const stalk = add(tube(0.025, 0.035, 0.36, 6), skin, side * 0.22, 1.05, 0);
    stalk.rotation.z = -side * 0.4;
    add(ball(0.08, 10), glow, side * 0.3, 1.24, 0);
  }
  pilot.position.y = 0.62;
  pilot.scale.setScalar(0.74);
  group.add(pilot);

  // Twin engines facing the camera.
  const flames = [];
  for (const side of [-1, 1]) {
    const pod = part(tube(0.36, 0.44, 1.1, 18), dark, side * 1.15, -0.12, 2.35);
    pod.rotation.x = HALF;
    part(ring(0.35, 0.05, 24), glow, side * 1.15, -0.12, 2.92);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.33, 1, 18, 1, true).translate(0, 0.5, 0).rotateX(HALF),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
        vertexShader: `varying float vAlong; void main() { vAlong = position.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying float vAlong; uniform vec3 uColor; uniform float uTime;
          void main() { float a = pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.6) * (0.8 + 0.2 * sin(vAlong * 24.0 - uTime * 60.0));
          gl_FragColor = vec4(mix(uColor, vec3(2.4), pow(clamp(1.0 - vAlong, 0.0, 1.0), 6.0)) * a, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      }),
    );
    flame.position.set(side * 1.15, -0.12, 2.92);
    group.add(flame);
    flames.push(flame);
  }

  const cool = new THREE.Color('#1fd8c0').multiplyScalar(1.5);
  const hot = new THREE.Color('#ff8a2a').multiplyScalar(2.2);
  const lampOn = new THREE.Color('#ffe9a8').multiplyScalar(2);
  const lampOff = new THREE.Color('#3a4258');
  let heat = 0;
  return {
    group,
    pilot,
    update(time, dt, boosting, speedRatio) {
      heat += ((boosting ? 1 : 0) - heat) * (1 - Math.exp(-dt * 6));
      const length = 0.9 + speedRatio * 1.2 + heat * 3.4 + Math.sin(time * 50) * 0.12;
      for (const flame of flames) {
        flame.scale.set(1 + heat * 0.35, 1 + heat * 0.35, length);
        flame.material.uniforms.uTime.value = time;
        flame.material.uniforms.uColor.value.lerpColors(cool, hot, heat);
      }
      const step = Math.floor(time * (boosting ? 24 : 9)) % 4;
      for (const [i, lamp] of lamps.entries()) {
        lamp.material.color.copy(i % 4 === step ? lampOn : lampOff);
      }
      pilot.rotation.z = -group.rotation.z * 0.5;
    },
  };
}

export function createCoins(limit) {
  const face = new Kit()
    .solid(tube(2.3, 2.3, 0.42, 40), '#ffc526', { turn: [HALF, 0, 0] })
    .solid(ring(2.05, 0.2, 40), '#fff0a0', { at: [0, 0, 0.16] })
    .solid(ring(2.05, 0.2, 40), '#fff0a0', { at: [0, 0, -0.16] })
    .solid(new THREE.OctahedronGeometry(1), '#fff3b0', { size: [0.85, 1.25, 0.42] })
    .build().solid;
  const mesh = new THREE.InstancedMesh(
    face,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.65,
      roughness: 0.25,
      emissive: '#ff9d00',
      emissiveIntensity: 0.45,
    }),
    limit,
  );
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  return {
    mesh,
    update(coins, d, time) {
      let count = 0;
      for (const coin of coins) {
        if (count >= limit) break;
        dummy.position.set(coin.x, coin.y, d - coin.d);
        dummy.rotation.set(0, time * 3 + coin.d * 0.02, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(count++, dummy.matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
