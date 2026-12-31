import {
  AREA,
  BOLT_RANGE,
  BOLT_SPEED,
  BOOST_ACCEL,
  BOOST_SPEED,
  CENTRE_Y,
  CLEAR_RUN,
  COIN_REACH,
  COINS_PER_SHIELD,
  FIRE_GAP,
  GOAL,
  LAST_GROUNDED,
  MAX_SHIELDS,
  SAFE_TIME,
  SHIP,
  SPAWNS,
  START_SPEED,
  STRAFE,
  TYPES,
  ZONES,
  zoneIndexAt,
} from './config.js';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const lerp = (a, b, t) => a + (b - a) * t;

/** Small seeded generator, so a flight can be replayed exactly in a test. */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The whole game without any drawing. Distances run forward along `d`;
 * `x` is left/right and `y` is up/down inside the flight area.
 */
export class Sim {
  constructor({ speed, invincible = false, seed = 1, startAt = 0 }) {
    this.setting = speed;
    this.invincible = invincible;
    this.random = makeRandom(seed);
    this.startAt = startAt;
    this.phase = 'flying';
    this.time = 0;
    this.d = startAt;
    this.x = 0;
    this.y = 14;
    this.vx = 0;
    this.vy = 0;
    this.speed = startAt > 0 ? speed.max : START_SPEED;
    this.boosting = false;
    this.shields = MAX_SHIELDS;
    this.coinCount = 0;
    this.hits = 0;
    this.kills = 0;
    this.safeFor = 0;
    this.fireIn = 0;
    this.zone = zoneIndexAt(startAt);
    this.obstacles = [];
    this.coins = [];
    this.bolts = [];
    this.events = [];
    this.nextId = 1;
    // The generator lays a safe line through the obstacles. Coins sit on it, so following
    // the coins is always a way through.
    this.path = [{ d: startAt, x: 0, y: 14 }];
    this.aim = { x: 0, y: 20 };
    this.rows = 0;
    this.fill();
  }

  /** Cruise speed the player will have reached by this point, without boost. */
  cruiseAt(d) {
    if (this.startAt > 0) return this.setting.max;
    return Math.min(this.setting.max, Math.sqrt(START_SPEED ** 2 + 2 * this.setting.accel * d));
  }

  get viewDistance() {
    return clamp(this.speed * 2.6, 1300, 4000);
  }

  emit(type, detail = {}) {
    this.events.push({ type, ...detail });
  }

  /** Hand over everything that happened since the last call. */
  takeEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  fill() {
    while (
      this.path[this.path.length - 1].d < Math.min(this.d + this.viewDistance, CLEAR_RUN) ||
      this.path.length < 2
    ) {
      this.addRow();
    }
  }

  addRow() {
    const { random } = this;
    const from = this.path[this.path.length - 1];
    const cruise = this.cruiseAt(from.d);
    const progress = clamp(from.d / GOAL, 0, 1);
    const spacing = Math.max(48, cruise * lerp(1.2, 0.82, progress));
    const d = from.d + (this.rows === 0 ? Math.max(200, spacing) : spacing);

    // The safe line may only drift as fast as a boosting ship can steer.
    const step = (STRAFE * spacing * 0.8) / (cruise * (BOOST_SPEED + 0.2));
    if (Math.hypot(this.aim.x - from.x, this.aim.y - from.y) < 4) {
      this.aim =
        d > CLEAR_RUN - 1400
          ? { x: 0, y: CENTRE_Y }
          : {
              x: (random() * 2 - 1) * (AREA.x - 10),
              y: lerp(AREA.minY + 6, AREA.maxY - 5, random()),
            };
    }
    const dx = this.aim.x - from.x;
    const dy = this.aim.y - from.y;
    const reach = Math.min(1, step / (Math.hypot(dx, dy) || 1));
    const to = { d, x: from.x + dx * reach, y: from.y + dy * reach };
    this.path.push(to);
    this.rows += 1;

    if (d < CLEAR_RUN) {
      const wanted = 3 + Math.floor(progress * 3 + random() * 1.8);
      for (let i = 0; i < wanted; i++) {
        this.addObstacle(from, to, progress, i === 0 ? 'line' : i === 1 ? 'ship' : 'any');
      }
      this.addObstacle(from, to, progress, 'outside');
    }
    if (this.rows > 1 && this.rows % 2 === 0) this.addCoins(from, to);
  }

  pathAt(d) {
    const { path } = this;
    for (let i = path.length - 1; i > 0; i--) {
      if (path[i - 1].d <= d) {
        const a = path[i - 1];
        const b = path[i];
        const t = clamp((d - a.d) / (b.d - a.d), 0, 1);
        return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
      }
    }
    return { x: path[0].x, y: path[0].y };
  }

  pickType(d) {
    const weights = Object.entries(SPAWNS[ZONES[zoneIndexAt(d)].id]).filter(
      ([type]) => !TYPES[type].grounded || d < LAST_GROUNDED,
    );
    let roll = this.random() * weights.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [type, weight] of weights) {
      roll -= weight;
      if (roll <= 0) return type;
    }
    return weights[0][0];
  }

  addObstacle(from, to, progress, place) {
    const { random } = this;
    const outside = place === 'outside';
    for (let attempt = 0; attempt < 14; attempt++) {
      const d = lerp(from.d, to.d, 0.35 + random() * 0.6);
      if (d - this.startAt < 150) continue;
      const type = this.pickType(d);
      const spec = TYPES[type];
      const size = type === 'asteroid' ? 0.8 + random() * 1.1 : 1;
      let boxes = spec.boxes;
      if (size !== 1) {
        boxes = boxes.map((b) => ({ ...b, hx: b.hx * size, hy: b.hy * size, hz: b.hz * size }));
      }
      const safe = this.pathAt(d);
      let x = (random() * 2 - 1) * AREA.x;
      let y = lerp(AREA.minY + 2, AREA.maxY, random());
      if (outside) x = Math.sign(x || 1) * (AREA.x + 22 + random() * 60);
      else if (place === 'ship' && attempt < 6) {
        // Aim one at wherever the ship is now, so that sitting still is never safe for long.
        x = this.x + (random() - 0.5) * 6;
        y = clamp(this.y + (random() - 0.5) * 6, AREA.minY + 1, AREA.maxY);
      } else if (place === 'line' && attempt < 9) {
        // Crowd the safe line, so following it takes some steering.
        const angle = random() * Math.PI * 2;
        const gap = 9 + random() * 9;
        x = clamp(safe.x + Math.cos(angle) * gap, -AREA.x, AREA.x);
        y = clamp(safe.y + Math.sin(angle) * gap, AREA.minY + 1, AREA.maxY);
      }
      let height = 0;
      if (type === 'tower') {
        height = 16 + random() * (outside ? 40 : 26);
        boxes = [{ ...boxes[0], hy: height / 2 }];
        y = height / 2;
      } else if (type === 'tank') y = 1.7;
      const sway = spec.sway ?? { x: 0, y: 0 };
      const obstacle = {
        id: this.nextId++,
        type,
        d,
        x,
        y,
        homeX: x,
        homeY: y,
        swayX: sway.x * (0.4 + random() * 0.6),
        swayY: sway.y * (0.4 + random() * 0.6),
        rate: 0.6 + random() * 0.7,
        turn: random() * Math.PI * 2,
        size,
        height,
        look: random(),
        boxes,
        outside,
      };
      if (outside || this.leavesGap(obstacle, lerp(4.6, 3.2, progress))) {
        this.obstacles.push(obstacle);
        return;
      }
    }
  }

  /** True when the ship can pass along the safe line with `margin` metres to spare. */
  leavesGap(obstacle, margin) {
    return obstacle.boxes.every((b) => {
      const depth = b.hz + SHIP.hz + 2;
      return [-depth, 0, depth].every((offset) => {
        const safe = this.pathAt(obstacle.d + b.z + offset);
        const gapX = Math.abs(obstacle.homeX + b.x - safe.x) - b.hx - obstacle.swayX - SHIP.hx;
        const gapY = Math.abs(obstacle.homeY + b.y - safe.y) - b.hy - obstacle.swayY - SHIP.hy;
        return Math.max(gapX, gapY) >= margin;
      });
    });
  }

  addCoins(from, to) {
    const count = 5;
    for (let i = 0; i < count; i++) {
      const d = lerp(from.d, to.d, (i + 0.5) / count);
      const { x, y } = this.pathAt(d);
      this.coins.push({ id: this.nextId++, d, x, y });
    }
  }

  /**
   * Advance the game. `input` is either a direction (`x`, `y` from -1 to 1) or a point to
   * steer towards (`target`), plus `fire` and `boost`.
   */
  step(dt, input) {
    if (this.phase !== 'flying') return;
    this.time += dt;
    this.safeFor = Math.max(0, this.safeFor - dt);
    this.updateSpeed(dt, Boolean(input.boost));
    this.steer(dt, input);

    const before = this.d;
    this.d += this.speed * dt;
    this.fill();
    for (const o of this.obstacles) {
      o.x = o.homeX + Math.sin(this.time * o.rate + o.turn) * o.swayX;
      o.y = o.homeY + Math.cos(this.time * o.rate * 1.3 + o.turn) * o.swayY;
    }
    this.fireIn = Math.max(0, this.fireIn - dt);
    if (input.fire && this.fireIn === 0) this.fire();
    this.moveBolts(dt);
    this.collect(before);
    this.collide(before);

    this.obstacles = this.obstacles.filter((o) => !o.gone && o.d > this.d - 40);
    this.coins = this.coins.filter((c) => !c.gone && c.d > this.d - 20);
    while (this.path.length > 3 && this.path[1].d < this.d - 60) this.path.shift();

    const zone = zoneIndexAt(this.d);
    if (zone !== this.zone) {
      this.zone = zone;
      this.emit('zone', { zone });
    }
    if (this.phase === 'flying' && this.d >= GOAL) {
      this.d = GOAL;
      this.phase = 'won';
      this.boosting = false;
      this.emit('won');
    }
  }

  updateSpeed(dt, boost) {
    if (boost !== this.boosting) {
      this.boosting = boost;
      this.emit('boost', { on: boost });
    }
    const top = this.setting.max * (boost ? BOOST_SPEED : 1);
    const quick = this.setting.accel * BOOST_ACCEL;
    if (this.speed < top) {
      this.speed = Math.min(top, this.speed + (boost ? quick : this.setting.accel) * dt);
    } else this.speed = Math.max(top, this.speed - quick * dt);
  }

  steer(dt, input) {
    let wantX = 0;
    let wantY = 0;
    if (input.target) {
      wantX = clamp((input.target.x - this.x) * 9, -STRAFE, STRAFE);
      wantY = clamp((input.target.y - this.y) * 9, -STRAFE, STRAFE);
    } else {
      const length = Math.max(1, Math.hypot(input.x ?? 0, input.y ?? 0));
      wantX = ((input.x ?? 0) / length) * STRAFE;
      wantY = ((input.y ?? 0) / length) * STRAFE;
    }
    // Close to the hole, its gravity draws the ship towards the centre.
    const pull = clamp((this.d - 23000) / 1500, 0, 1) * 0.5;
    wantX += (0 - this.x) * pull;
    wantY += (CENTRE_Y - this.y) * pull;

    const ease = 1 - Math.exp(-dt * 11);
    this.vx += (wantX - this.vx) * ease;
    this.vy += (wantY - this.vy) * ease;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (Math.abs(this.x) > AREA.x) {
      this.x = clamp(this.x, -AREA.x, AREA.x);
      this.vx = 0;
    }
    if (this.y < AREA.minY || this.y > AREA.maxY) {
      this.y = clamp(this.y, AREA.minY, AREA.maxY);
      this.vy = 0;
    }
  }

  fire() {
    this.fireIn = FIRE_GAP;
    this.bolts.push({ id: this.nextId++, d: this.d + 4, x: this.x, y: this.y, from: this.d });
    this.emit('fire');
  }

  moveBolts(dt) {
    for (const bolt of this.bolts) {
      const before = bolt.d;
      bolt.d += (BOLT_SPEED + this.speed) * dt;
      let target = null;
      for (const o of this.obstacles) {
        if (o.gone || o.d < before - 8) continue;
        // Bolts bend slightly towards anything they would nearly hit.
        const off = Math.hypot(o.x - bolt.x, (o.y - bolt.y) * 0.8);
        const near = o.type === 'tower' ? Math.abs(o.x - bolt.x) : off;
        if (near < 9 && o.d - bolt.d < 260 && (!target || o.d < target.d)) target = o;
        const struck = o.boxes.some(
          (b) =>
            Math.abs(o.x + b.x - bolt.x) < b.hx + 1.6 &&
            Math.abs(o.y + b.y - bolt.y) < b.hy + 1.6 &&
            o.d + b.z + b.hz > before &&
            o.d + b.z - b.hz < bolt.d,
        );
        if (struck) {
          o.gone = true;
          bolt.gone = true;
          this.kills += 1;
          this.emit('explode', { x: o.x, y: o.y, d: o.d, kind: o.type });
          break;
        }
      }
      if (target && !bolt.gone) {
        const ease = 1 - Math.exp(-dt * 9);
        bolt.x += (target.x - bolt.x) * ease;
        if (target.type !== 'tower') bolt.y += (target.y - bolt.y) * ease;
      }
      if (bolt.d - bolt.from > BOLT_RANGE + (this.d - bolt.from)) bolt.gone = true;
    }
    this.bolts = this.bolts.filter((bolt) => !bolt.gone);
  }

  collect(before) {
    for (const coin of this.coins) {
      if (coin.d > this.d + COIN_REACH || coin.d < before - COIN_REACH) continue;
      if (Math.hypot(coin.x - this.x, coin.y - this.y) > COIN_REACH) continue;
      coin.gone = true;
      this.coinCount += 1;
      this.emit('coin', { x: coin.x, y: coin.y, d: coin.d });
      if (this.coinCount % COINS_PER_SHIELD === 0 && this.shields < MAX_SHIELDS) {
        this.shields += 1;
        this.emit('shield');
      }
    }
  }

  /** Swept along the flight line, so a fast ship cannot skip through a thin wing. */
  collide(before) {
    if (this.invincible || this.safeFor > 0) return;
    for (const o of this.obstacles) {
      if (o.gone || o.outside) continue;
      const touching = o.boxes.some(
        (b) =>
          Math.abs(o.x + b.x - this.x) < b.hx + SHIP.hx &&
          Math.abs(o.y + b.y - this.y) < b.hy + SHIP.hy &&
          o.d + b.z + b.hz > before - SHIP.hz &&
          o.d + b.z - b.hz < this.d + SHIP.hz,
      );
      if (!touching) continue;
      o.gone = true;
      this.hits += 1;
      this.shields -= 1;
      this.safeFor = SAFE_TIME;
      this.emit('explode', { x: o.x, y: o.y, d: o.d, kind: o.type });
      if (this.shields <= 0) {
        this.phase = 'lost';
        this.boosting = false;
        this.emit('lost', { cause: o.type });
      } else this.emit('hit', { cause: o.type });
      return;
    }
  }
}

/** Steer along the safe line. Used behind the menu and to prove that every flight can be won. */
export function autopilot(sim, look = 0.13) {
  return { target: sim.pathAt(sim.d + sim.speed * look) };
}
