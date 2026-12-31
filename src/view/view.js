import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CENTRE_Y } from '../config.js';
import { createBolts, createSight, createSparks, createTrails } from './effects.js';
import { createCloudDeck, createCloudPuffs, createDust, createLand } from './land.js';
import { createCoins, createModels, createShip } from './models.js';
import { paletteAt } from './palette.js';
import { createScenery } from './scenery.js';
import { bakeNoise, shared } from './shared.js';
import { createSky } from './sky.js';

const { damp, lerp, smoothstep } = THREE.MathUtils;

/** Drawing detail, best first. The view steps down on its own when frames take too long. */
const DETAIL = [
  { ratio: 2, bloom: true, steps: 100 },
  { ratio: 1.4, bloom: true, steps: 80 },
  { ratio: 1.1, bloom: false, steps: 64 },
  { ratio: 0.75, bloom: false, steps: 48 },
];

export class View {
  constructor(canvas, { compact }) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog('#ffffff', 200, 1500);
    this.scene.fog = this.fog;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 14000);
    bakeNoise(this.renderer, compact ? 512 : 1024);

    this.sky = createSky();
    this.land = createLand();
    this.deck = createCloudDeck();
    this.puffs = createCloudPuffs(compact ? 120 : 200);
    this.dust = createDust(compact ? 220 : 420);
    this.models = createModels();
    this.ship = createShip();
    this.coins = createCoins(160);
    this.sparks = createSparks(900);
    this.trails = createTrails();
    this.bolts = createBolts(40);
    this.sight = createSight();
    this.scene.add(
      this.sky.mesh,
      this.land.group,
      this.deck.mesh,
      this.puffs.mesh,
      this.dust.mesh,
      this.ship.group,
      this.coins.mesh,
      this.sparks.points,
      this.trails.group,
      this.bolts.mesh,
      this.sight,
    );
    this.scenery = createScenery(this.scene);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#40405a', 1);
    this.key = new THREE.DirectionalLight('#ffffff', 2.4);
    this.key.position.set(-0.5, 0.8, 0.7);
    this.rim = new THREE.DirectionalLight('#ffffff', 1.6);
    this.rim.position.set(0.4, 0.35, -1);
    this.scene.add(this.hemi, this.key, this.rim);
    this.scene.environment = this.makeReflections();
    this.scene.environmentIntensity = 0.55;

    this.drawn = new Map();
    this.clock = 0;
    this.shake = 0;
    this.slow = 0;
    this.frames = 0;
    this.detail = compact ? 1 : 0;
    this.offset = { x: 0, y: 0 };
    this.fall = 0;
    this.kick = 0;
    this.resize();
  }

  /** A small studio of soft lights, so the metal hull has something to reflect. */
  makeReflections() {
    const studio = new THREE.Scene();
    studio.background = new THREE.Color('#1c2440');
    const panel = (color, power, x, y, z, size) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(size, 16, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }),
      );
      mesh.position.set(x, y, z);
      studio.add(mesh);
    };
    panel('#ffd0a0', 7, -8, 7, -9, 3);
    panel('#8fc8ff', 5, 9, 8, 5, 3);
    panel('#ffffff', 6, 0, 13, 0, 3.4);
    panel('#5a3a80', 2, 0, -12, 0, 6);
    const maker = new THREE.PMREMGenerator(this.renderer);
    const target = maker.fromScene(studio, 0.03);
    maker.dispose();
    return target.texture;
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const { ratio, bloom, steps } = DETAIL[this.detail];
    // Cap the total work on very large screens as well as on dense ones.
    const cap = Math.sqrt(5.2e6 / (width * height));
    const scale = Math.min(window.devicePixelRatio || 1, ratio, Math.max(cap, 0.6));
    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.sparks.setScale(height * scale * 0.8);
    this.sky.setSteps(steps);
    this.composer?.dispose();
    this.composer = null;
    if (bloom) {
      const target = new THREE.WebGLRenderTarget(width * scale, height * scale, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.setPixelRatio(scale);
      this.composer.setSize(width, height);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(width / 2, height / 2), 0.42, 0.55, 1.05));
      this.composer.addPass(new OutputPass());
    }
  }

  reset() {
    for (const object of this.drawn.values()) this.scene.remove(object);
    this.drawn.clear();
    this.sparks.clear();
    this.trails.clear();
    this.shake = 0;
    this.fall = 0;
    this.kick = 0;
    this.fresh = true;
  }

  react(event, sim) {
    if (event.type === 'explode') {
      this.sparks.explode(event.x, event.y, event.d, sim.speed * 0.55);
    } else if (event.type === 'coin') {
      this.sparks.glint(event.x, event.y, event.d + 4, sim.speed);
    } else if (event.type === 'fire') {
      this.sparks.muzzle(sim.x, sim.y, sim.d + 6, sim.speed);
    } else if (event.type === 'hit') this.shake = 1;
    else if (event.type === 'lost') this.shake = 1.6;
  }

  drawObstacles(sim) {
    for (const o of sim.obstacles) {
      let object = this.drawn.get(o.id);
      if (!object) {
        object = this.models.make(o);
        object.userData.born = this.fresh ? -10 : this.clock;
        this.drawn.set(o.id, object);
        this.scene.add(object);
      }
      object.userData.seen = this.frames;
      object.position.set(o.x, o.y, sim.d - o.d);
      const grow = Math.min(1, (this.clock - object.userData.born) / 0.5);
      if (o.type !== 'tower') object.scale.setScalar(0.05 + 0.95 * grow);
      object.userData.animate?.(sim.time);
    }
    for (const [id, object] of this.drawn) {
      if (object.userData.seen === this.frames) continue;
      this.scene.remove(object);
      this.drawn.delete(id);
    }
    this.fresh = false;
  }

  /**
   * Draw one frame. `mode` is 'menu', 'play', 'won' or 'lost'; `ending` is the number of
   * seconds since the flight finished.
   */
  draw(sim, dt, { mode, ending = 0, calm = false }) {
    this.clock += dt;
    this.frames += 1;
    const { d } = sim;
    const palette = paletteAt(d);
    const portrait = this.camera.aspect < 0.85;

    // Falling in: the ship shrinks away while the hole swallows the view.
    this.fall = mode === 'won' ? smoothstep(ending, 0, 3.2) : 0;

    shared.uDist.value = d;
    shared.uTime.value = this.clock;
    shared.uFog.value.copy(palette.fog);
    shared.uTop.value.copy(palette.top);
    shared.uMid.value.copy(palette.mid);
    shared.uLow.value.copy(palette.low);
    shared.uSunColor.value.copy(palette.sun);
    shared.uFogNear.value = palette.near;
    shared.uFogFar.value = palette.far;
    const high = smoothstep(d, 5000, 11000);
    shared.uSun.value.set(lerp(-0.42, -0.95, high), lerp(0.13, 0.62, high), lerp(-1, -0.7, high)).normalize();
    this.fog.color.copy(palette.fog);
    this.fog.near = palette.near;
    this.fog.far = palette.far;
    this.hemi.color.copy(palette.mid).lerp(new THREE.Color('#ffffff'), 0.45);
    this.hemi.intensity = palette.fill * 1.25;
    this.key.color.copy(palette.key);
    this.key.intensity = palette.keyPower;
    this.rim.color.copy(palette.sun);

    const ship = this.ship.group;
    ship.visible = mode !== 'lost' && (sim.safeFor <= 0 || calm || Math.sin(this.clock * 28) > -0.35);
    const bob = Math.sin(this.clock * 2.2) * 0.12;
    ship.position.set(sim.x, sim.y + bob, -this.fall * 90);
    ship.scale.setScalar(1 - this.fall * 0.85);
    const roll = damp(ship.rotation.z, -sim.vx * 0.0068, 10, dt);
    ship.rotation.set(damp(ship.rotation.x, 0.06 + sim.vy * 0.0036, 10, dt), 0, roll + this.fall * 0.4);
    if (this.fall > 0) ship.rotation.y = this.fall ** 2 * 9;
    this.ship.update(this.clock, dt, sim.boosting, sim.speed / sim.setting.max);
    this.trails.group.visible = ship.visible && this.fall === 0;
    this.trails.update(ship, this.clock, sim.boosting);
    this.sight.visible = mode === 'play' && d < 24500;
    this.sight.position.set(sim.x + sim.vx * 0.05, sim.y + sim.vy * 0.05, 0);

    this.kick = damp(this.kick, sim.boosting && !calm ? 1 : 0, 4, dt);
    this.shake = Math.max(0, this.shake - dt * 1.9);
    const jolt = calm ? 0 : this.shake ** 2 * 1.3 + this.kick * 0.05;
    const back = (portrait ? 19 : 14.5) + this.kick * 2.5;
    const cam = this.camera;
    if (mode === 'menu') {
      // A slow three-quarter view beside the title.
      const angle = calm ? 0.5 : 0.5 + Math.sin(this.clock * 0.16) * 0.16;
      cam.position.set(sim.x + Math.sin(angle) * 13, sim.y + 3.4, Math.cos(angle) * 13);
      cam.lookAt(sim.x + (portrait ? 0 : -9.5), sim.y + (portrait ? -4.6 : 0.6), -9);
      cam.fov = portrait ? 66 : 55;
    } else {
      const wantX = sim.x * 0.9;
      const wantY = lerp(sim.y, CENTRE_Y, 0.08) + (portrait ? 6.6 : 5);
      this.offset.x = this.frames < 3 ? wantX : damp(this.offset.x, wantX, 14, dt);
      this.offset.y = this.frames < 3 ? wantY : damp(this.offset.y, wantY, 14, dt);
      cam.position.set(
        this.offset.x + (Math.random() - 0.5) * jolt,
        this.offset.y + (Math.random() - 0.5) * jolt,
        back,
      );
      cam.lookAt(this.offset.x * 0.97, this.offset.y - (portrait ? 6 : 4.4), -60);
      cam.rotation.z += calm ? 0 : -sim.vx * 0.0005 + this.fall * 0.5;
      cam.fov = (portrait ? 74 : 62) + this.kick * 15 + (calm ? 0 : this.fall * 30);
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    this.sky.update(d, palette, cam, this.fall);
    this.land.update(d);
    this.deck.update(d);
    this.puffs.update(d);
    this.dust.update(d, sim.speed * (1 + this.fall * 4), calm);
    this.scenery.update(d, dt);
    this.drawObstacles(sim);
    this.coins.update(sim.coins, d, this.clock);
    this.bolts.update(sim.bolts, d);
    this.sparks.update(dt, d);

    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Watch real frame times and drop a level when the device cannot keep up. */
  watch(frameTime) {
    if (frameTime > 0.25 || this.frames < 40) return;
    this.slow += frameTime > 1 / 42 ? 1 : -0.8;
    this.slow = Math.max(0, this.slow);
    if (this.slow > 70 && this.detail < DETAIL.length - 1) {
      this.detail += 1;
      this.slow = 0;
      this.resize();
    }
  }
}
