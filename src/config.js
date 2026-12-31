// Game rules and tuning. Nothing here touches the DOM or WebGL, so the tests can use it directly.

export const GOAL = 25000;
/** Obstacles stop here, leaving a clear run into the hole. */
export const CLEAR_RUN = 24450;

/**
 * The climb, lowest first. Each zone starts at `from` metres and runs to the next one.
 * The original release checked these in an order that made two of them unreachable.
 */
export const ZONES = [
  { id: 'ground', name: 'Ground Level', from: 0, music: 'ground_music.mp3' },
  { id: 'lower', name: 'Lower Atmosphere', from: 2000, music: 'ground_music.mp3' },
  { id: 'upper', name: 'Upper Atmosphere', from: 5000, music: 'upper_atmosphere_music.mp3' },
  { id: 'orbit', name: 'Low Orbit', from: 8000, music: 'low_orbit_music.mp3' },
  { id: 'near', name: 'Near Space', from: 12000, music: 'near_space_music.mp3' },
  { id: 'mid', name: 'Mid Space', from: 16000, music: 'mid_space_music.mp3' },
  { id: 'deep', name: 'Deep Space', from: 20000, music: 'deep_space_music.mp3' },
  { id: 'hole', name: 'Approaching Singularity', from: 23000, music: 'deep_space_music.mp3' },
];

export function zoneIndexAt(distance) {
  let index = 0;
  for (let i = 1; i < ZONES.length; i++) if (distance >= ZONES[i].from) index = i;
  return index;
}

export const START_SPEED = 25;
export const SPEEDS = {
  slow: { max: 100, accel: 5 },
  medium: { max: 200, accel: 15 },
  fast: { max: 400, accel: 25 },
};
export const CUSTOM_LIMITS = {
  max: { min: 25, max: 2000, fallback: 400 },
  accel: { min: 1, max: 100, fallback: 20 },
};

/** Turn form text into a safe custom speed. Blank, junk and out-of-range values are repaired. */
export function customSpeed(maxText, accelText) {
  const repair = (text, limit) => {
    const value = Number.parseFloat(String(text));
    if (!Number.isFinite(value)) return limit.fallback;
    return Math.min(limit.max, Math.max(limit.min, Math.round(value)));
  };
  return { max: repair(maxText, CUSTOM_LIMITS.max), accel: repair(accelText, CUSTOM_LIMITS.accel) };
}

export const BOOST_SPEED = 3;
export const BOOST_ACCEL = 10;

/** The box the ship can fly in, in metres either side of the flight line. */
export const AREA = { x: 52, minY: 4, maxY: 48 };
export const CENTRE_Y = 26;
export const STRAFE = 80;
export const SHIP = { hx: 2.7, hy: 0.9, hz: 2.4 };

export const MAX_SHIELDS = 3;
export const COINS_PER_SHIELD = 30;
export const SAFE_TIME = 2;
export const FIRE_GAP = 0.2;
export const BOLT_SPEED = 500;
export const BOLT_RANGE = 850;
export const COIN_REACH = 5;

const box = (hx, hy, hz, x = 0, y = 0, z = 0) => ({ hx, hy, hz, x, y, z });

/**
 * Obstacle shapes. Hitboxes follow the solid parts and sit just inside the drawn model,
 * so a wing tip that looks clear is clear. `sway` is how far a type drifts from its lane.
 */
export const TYPES = {
  tower: { boxes: [box(7.2, 1, 7.2)], grounded: true },
  tank: { boxes: [box(3, 1.7, 4.6)], grounded: true },
  helicopter: { boxes: [box(1.7, 2.2, 6.4)], sway: { x: 0, y: 4 } },
  airplane: { boxes: [box(10.5, 0.7, 1.7), box(1.3, 1.6, 7)], sway: { x: 5, y: 0 } },
  parachutist: { boxes: [box(4.4, 1.7, 4.4, 0, 5), box(0.9, 1.7, 0.9, 0, -2.4)], sway: { x: 3, y: 2 } },
  balloon: { boxes: [box(5.2, 6, 5.2, 0, 2), box(1.2, 1.2, 1.2, 0, -7.4)], sway: { x: 0, y: 3 } },
  jet: { boxes: [box(6.4, 0.7, 2.6, 0, 0, 1.5), box(1.2, 1.2, 8)], sway: { x: 7, y: 0 } },
  satellite: { boxes: [box(9.6, 0.6, 1.9), box(1.9, 2, 2.6)], sway: { x: 0, y: 0 } },
  asteroid: { boxes: [box(4, 4, 4)], sway: { x: 0, y: 0 } },
  saucer: { boxes: [box(4.8, 1.2, 4.8)], sway: { x: 9, y: 3 } },
  crystal: { boxes: [box(3.2, 4.6, 3.2)], sway: { x: 0, y: 5 } },
  mine: { boxes: [box(2.9, 2.9, 2.9)], sway: { x: 4, y: 4 } },
};

/** Which obstacles each zone uses, with weights. */
export const SPAWNS = {
  ground: { tower: 5, tank: 2, helicopter: 3, parachutist: 2, balloon: 1 },
  lower: { airplane: 4, helicopter: 3, parachutist: 2, balloon: 3 },
  upper: { jet: 5, airplane: 2, balloon: 2 },
  orbit: { satellite: 6, asteroid: 3 },
  near: { asteroid: 5, satellite: 2, saucer: 2 },
  mid: { saucer: 5, asteroid: 4, mine: 1 },
  deep: { crystal: 4, saucer: 3, mine: 3, asteroid: 2 },
  hole: { asteroid: 4, crystal: 2, mine: 2 },
};
/** Buildings stop before the ground starts to fall away. */
export const LAST_GROUNDED = 1750;
