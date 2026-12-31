import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AREA,
  COINS_PER_SHIELD,
  customSpeed,
  GOAL,
  MAX_SHIELDS,
  SPEEDS,
  ZONES,
  zoneIndexAt,
} from '../src/config.js';
import { autopilot, makeRandom, Sim } from '../src/sim.js';

const DT = 1 / 90;

function fly(options, pilot, limit = 900) {
  const sim = new Sim(options);
  const events = [];
  while (sim.phase === 'flying' && sim.time < limit) {
    sim.step(DT, pilot(sim));
    events.push(...sim.takeEvents());
  }
  return { sim, events };
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

for (const [name, speed] of Object.entries(SPEEDS)) {
  test(`${name}: the safe line reaches the black hole without a scratch`, () => {
    for (const seed of SEEDS) {
      const { sim } = fly({ speed, seed }, (s) => autopilot(s));
      assert.equal(sim.phase, 'won', `seed ${seed} stopped at ${sim.d}`);
      assert.equal(sim.hits, 0, `seed ${seed} was hit`);
      assert.ok(sim.coinCount > 50, `seed ${seed} found only ${sim.coinCount} coins`);
    }
  });

  test(`${name}: it can be won while boosting the whole way`, () => {
    for (const seed of SEEDS) {
      const { sim } = fly({ speed, seed }, (s) => ({ ...autopilot(s), boost: true }));
      assert.equal(sim.phase, 'won', `seed ${seed} stopped at ${sim.d}`);
      assert.ok(sim.hits <= 1, `seed ${seed} was hit ${sim.hits} times`);
    }
  });

  test(`${name}: doing nothing loses`, () => {
    for (const seed of SEEDS) {
      assert.equal(fly({ speed, seed }, () => ({})).sim.phase, 'lost', `seed ${seed}`);
    }
  });
}

test('a pilot who reacts late and steers roughly can still win', () => {
  let wins = 0;
  for (const seed of SEEDS) {
    const wobble = makeRandom(seed + 100);
    let aim = { x: 0, y: 14 };
    let next = 0;
    const { sim } = fly({ speed: SPEEDS.medium, seed }, (s) => {
      if (s.time >= next) {
        // Looks up four times a second and misjudges the gap by up to 3 m.
        const safe = s.pathAt(s.d + s.speed * 0.3);
        aim = { x: safe.x + (wobble() - 0.5) * 6, y: safe.y + (wobble() - 0.5) * 6 };
        next = s.time + 0.25;
      }
      return { target: aim };
    });
    if (sim.phase === 'won') wins += 1;
  }
  assert.ok(wins >= 6, `won ${wins} of ${SEEDS.length}`);
});

test('invincible flights always finish, wherever the ship is', () => {
  for (const input of [{}, { x: 1, y: 1 }, { x: -1, y: -1 }]) {
    const { sim } = fly({ speed: SPEEDS.fast, invincible: true }, () => input);
    assert.equal(sim.phase, 'won');
    assert.equal(sim.d, GOAL);
    assert.equal(sim.shields, MAX_SHIELDS);
  }
});

test('every zone is entered once, in order', () => {
  const { events } = fly({ speed: SPEEDS.fast, invincible: true }, () => ({}));
  assert.deepEqual(
    events.filter((e) => e.type === 'zone').map((e) => e.zone),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.equal(zoneIndexAt(0), 0);
  assert.equal(ZONES[zoneIndexAt(6000)].name, 'Upper Atmosphere');
  assert.equal(ZONES[zoneIndexAt(21000)].name, 'Deep Space');
});

test('all six pieces of music are used', () => {
  assert.equal(new Set(ZONES.map((zone) => zone.music)).size, 6);
});

test('the ship stays inside the flight area', () => {
  const sim = new Sim({ speed: SPEEDS.fast, invincible: true });
  for (let i = 0; i < 400; i++) sim.step(DT, { x: 1, y: -1 });
  assert.equal(sim.x, AREA.x);
  assert.equal(sim.y, AREA.minY);
});

test('boost triples the top speed and then lets go', () => {
  const sim = new Sim({ speed: SPEEDS.medium, invincible: true });
  for (let i = 0; i < 900; i++) sim.step(DT, { boost: true });
  assert.equal(sim.speed, 600);
  for (let i = 0; i < 400; i++) sim.step(DT, {});
  assert.equal(sim.speed, 200);
});

function emptySim() {
  const sim = new Sim({ speed: SPEEDS.medium });
  sim.obstacles = [];
  sim.coins = [];
  sim.fill = () => {};
  return sim;
}

const rock = (sim, d) => ({
  id: 999,
  type: 'asteroid',
  d,
  x: sim.x,
  y: sim.y,
  homeX: sim.x,
  homeY: sim.y,
  swayX: 0,
  swayY: 0,
  rate: 1,
  turn: 0,
  size: 1,
  boxes: [{ hx: 4, hy: 4, hz: 0.1, x: 0, y: 0, z: 0 }],
});

test('a hit costs one shield, then gives a moment of safety', () => {
  const sim = emptySim();
  sim.obstacles = [rock(sim, 5), rock(sim, 8)];
  for (let i = 0; i < 60; i++) sim.step(DT, {});
  assert.equal(sim.shields, MAX_SHIELDS - 1);
  assert.equal(sim.phase, 'flying');
});

test('a very fast ship cannot skip through a thin obstacle', () => {
  const sim = emptySim();
  sim.setting = { max: 6000, accel: 100 };
  sim.speed = 6000;
  sim.obstacles = [rock(sim, 100)];
  for (let i = 0; i < 3; i++) sim.step(0.05, {});
  assert.equal(sim.hits, 1);
});

test('holding fire destroys what is ahead at a steady rate', () => {
  const sim = emptySim();
  sim.obstacles = [rock(sim, 200)];
  let shots = 0;
  for (let i = 0; i < 90; i++) {
    sim.step(DT, { fire: true });
    shots += sim.takeEvents().filter((e) => e.type === 'fire').length;
  }
  assert.equal(sim.kills, 1);
  assert.ok(shots >= 4 && shots <= 6, `${shots} shots in a second`);
});

test('collecting enough coins repairs a shield', () => {
  const sim = emptySim();
  sim.shields = 1;
  sim.coinCount = COINS_PER_SHIELD - 1;
  sim.coins = [{ id: 1, d: 3, x: sim.x, y: sim.y }];
  for (let i = 0; i < 20; i++) sim.step(DT, {});
  assert.equal(sim.shields, 2);
});

test('the same seed gives the same flight', () => {
  const run = () => fly({ speed: SPEEDS.fast, seed: 42 }, (s) => autopilot(s)).sim;
  const a = run();
  const b = run();
  assert.equal(a.coinCount, b.coinCount);
  assert.equal(a.time, b.time);
});

test('custom speeds are repaired instead of breaking the game', () => {
  assert.deepEqual(customSpeed('', 'abc'), { max: 400, accel: 20 });
  assert.deepEqual(customSpeed('99999', '-5'), { max: 2000, accel: 1 });
  assert.deepEqual(customSpeed('150.4', '12'), { max: 150, accel: 12 });
});
