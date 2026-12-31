import { Sound } from './audio.js';
import { COINS_PER_SHIELD, customSpeed, GOAL, MAX_SHIELDS, SPEEDS, ZONES } from './config.js';
import { Input } from './input.js';
import { autopilot, Sim } from './sim.js';
import { View } from './view/view.js';

const $ = (id) => /** @type {any} */ (document.getElementById(id));
const body = document.body;
// ronpicard.com puts its own button over the top right corner of the embedded game.
body.classList.toggle('framed', window.self !== window.top);
const calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const touchQuery = window.matchMedia('(pointer: coarse)');
const metres = new Intl.NumberFormat('en-US');

/** Storage can be blocked in private windows. The game just forgets in that case. */
const memory = {
  read(key) {
    try {
      return JSON.parse(localStorage.getItem(`alien-escape:${key}`) ?? 'null');
    } catch {
      return null;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(`alien-escape:${key}`, JSON.stringify(value));
    } catch {
      // Nothing to do.
    }
  },
};

// Development helpers: ?at=12000 starts higher up, ?pilot=1 flies by itself.
/** Where the saucer comes out: beside the ringed planet. */
const ARRIVAL = 16600;

const params = new URLSearchParams(location.search);
const startAt = Math.min(24000, Math.max(0, Number(params.get('at')) || 0));
const pilot = params.get('pilot') === '1';
const testing = startAt > 0 || pilot;

const clockText = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

let view;
let sim;
let screen = 'loading';
let endedFor = 0;
let resultShown = false;
/** The quiet scene on the far side of the black hole, once a flight is won. */
let arrival = null;
let seed = 1;

const sound = new Sound(memory.read('muted') === true);
const input = new Input($('scene'), { fire: $('fire'), boost: $('boost') });
input.ship = () => ({ x: sim.x, y: sim.y });

const setup = $('setup');

function chosen() {
  const name = setup.elements.namedItem('speed').value;
  const speed =
    name === 'custom' ? customSpeed($('custom-max').value, $('custom-accel').value) : SPEEDS[name];
  return { name, speed, invincible: setup.elements.namedItem('mode').value === 'invincible' };
}

function describeChoices() {
  const { name, speed, invincible } = chosen();
  $('custom').hidden = name !== 'custom';
  const best = memory.read(`best:${name}`);
  $('speed-note').textContent =
    `Top speed ${speed.max} m/s, or ${speed.max * 3} with boost.` +
    (best && name !== 'custom' ? ` Best time ${clockText(best)}.` : '');
  $('mode-note').textContent = invincible
    ? 'Nothing can stop you. Enjoy the view.'
    : `Three shields. Every ${COINS_PER_SHIELD} coins repairs one.`;
}

function demoFlight() {
  seed = Math.floor(Math.random() * 1e9);
  sim = new Sim({ speed: { max: 70, accel: 8 }, invincible: true, seed });
  arrival = null;
  view?.reset();
}

const sheets = { menu: $('menu'), paused: $('paused'), won: $('result'), lost: $('result') };

/** Move between 'menu', 'play', 'paused', 'won' and 'lost'. */
function show(next) {
  screen = next;
  body.dataset.screen = next;
  const playing = next === 'play';
  input.active = playing;
  input.release();
  for (const sheet of new Set(Object.values(sheets))) sheet.hidden = true;
  $('hud').hidden = next === 'menu' || next === 'won';
  $('hud').inert = !playing;
  if (next === 'menu' || next === 'paused') {
    sheets[next].hidden = false;
    // On touch screens a focused radio button would only draw a stray outline.
    if (next === 'paused') $('resume').focus({ preventScroll: true });
  }
  if (playing) $('scene').focus({ preventScroll: true });
}

function startFlight() {
  const { speed, invincible } = chosen();
  sound.start();
  seed = Math.floor(Math.random() * 1e9);
  sim = new Sim({ speed, invincible, seed: Number(params.get('seed')) || seed, startAt });
  endedFor = 0;
  resultShown = false;
  arrival = null;
  view.reset();
  $('flash').className = '';
  show('play');
  drawShields();
  showZone(sim.zone);
  hint(touchQuery.matches ? 'Drag to steer. Follow the coins.' : 'Follow the coins for a safe line.');
}

function pause() {
  if (screen !== 'play') return;
  show('paused');
  sound.boost(false);
  sound.suspend();
}

function resume() {
  sound.resume();
  show('play');
}

function backToMenu() {
  sound.resume();
  sound.play(null);
  $('flash').className = '';
  demoFlight();
  describeChoices();
  show('menu');
  setup.querySelector('input:checked').focus({ preventScroll: true });
}

let hintTimer = 0;
function hint(text) {
  const element = $('hint');
  element.textContent = text;
  element.classList.remove('done');
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => element.classList.add('done'), 5000);
}

function restartAnimation(element, name) {
  element.classList.remove(name);
  void element.offsetWidth;
  element.classList.add(name);
}

function showZone(index) {
  const zone = ZONES[index];
  $('zone').textContent = zone.name;
  const banner = $('banner');
  banner.querySelector('strong').textContent = zone.name;
  banner.querySelector('span').textContent =
    index === 0 ? '25,000 m to the black hole' : `${metres.format(zone.from)} m`;
  restartAnimation(banner, 'show');
  $('news').textContent = zone.name;
  sound.play(zone.music, ZONES[index + 1]?.music);
}

function drawShields() {
  const list = $('shields');
  if (sim.invincible) {
    list.textContent = '∞';
    list.setAttribute('aria-label', 'Invincible');
    return;
  }
  list.setAttribute('aria-label', `${sim.shields} of ${MAX_SHIELDS}`);
  list.innerHTML = Array.from(
    { length: MAX_SHIELDS },
    (_, i) => `<b class="${i < sim.shields ? '' : 'gone'}"></b>`,
  ).join('');
}

function react(event) {
  view.react(event, sim);
  if (event.type === 'fire') sound.laser();
  else if (event.type === 'coin') sound.coin();
  else if (event.type === 'explode') sound.explode();
  else if (event.type === 'boost') sound.boost(event.on);
  else if (event.type === 'zone') showZone(event.zone);
  else if (event.type === 'shield') {
    sound.shield();
    drawShields();
    hint('Shield repaired');
  } else if (event.type === 'hit') {
    restartAnimation($('flash'), 'hit');
    drawShields();
    if (sim.shields === 1) hint('Last shield');
  } else if (event.type === 'lost' || event.type === 'won') {
    drawShields();
    sound.boost(false);
    sound.play(null);
    if (event.type === 'won') sound.win();
    else sound.lose();
    show(event.type);
  }
}

const NAMES = {
  tower: 'a building',
  tank: 'a tank',
  helicopter: 'a helicopter',
  airplane: 'an airplane',
  parachutist: 'a parachutist',
  balloon: 'a hot air balloon',
  jet: 'a jet',
  satellite: 'a satellite',
  asteroid: 'an asteroid',
  saucer: 'another saucer',
  crystal: 'a crystal',
  mine: 'a space mine',
};
let lastCause = 'asteroid';

function showResult() {
  resultShown = true;
  const won = screen === 'won';
  const name = chosen().name;
  $('result-title').textContent = won ? 'You escaped' : 'Flight over';
  let text = won
    ? sim.invincible
      ? 'Through the black hole in Invincible mode. Regular mode is next.'
      : `Through the black hole with ${sim.shields} ${sim.shields === 1 ? 'shield' : 'shields'} left.`
    : `You hit ${NAMES[lastCause]} with ${metres.format(Math.ceil(GOAL - sim.d))} m to go.`;
  if (won && !sim.invincible && !testing && name !== 'custom') {
    const best = memory.read(`best:${name}`);
    if (!best || sim.time < best) {
      memory.write(`best:${name}`, sim.time);
      text += best ? ' That’s a new best time.' : '';
    }
  }
  $('result-text').textContent = text;
  const stats = [
    ['Height', `${metres.format(Math.floor(sim.d))} m`],
    ['Coins', sim.coinCount],
    ['Time', clockText(sim.time)],
  ];
  $('result-stats').replaceChildren(
    ...stats.map(([label, value]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = String(label);
      detail.textContent = String(value);
      row.append(term, detail);
      return row;
    }),
  );
  $('result').hidden = false;
  if (won) {
    arrival = new Sim({ speed: { max: 40, accel: 1 }, invincible: true, seed: 1, startAt: ARRIVAL });
    arrival.obstacles = [];
    arrival.coins = [];
    view.reset();
    $('flash').classList.add('open');
  }
  $('again').focus({ preventScroll: true });
}

const written = new Map();
function write(id, text) {
  if (written.get(id) === text) return;
  written.set(id, text);
  $(id).textContent = text;
}

function drawHud() {
  write('height', metres.format(Math.floor(sim.d)));
  write('coins', String(sim.coinCount));
  write('speed', String(Math.round(sim.speed)));
  write('time', clockText(sim.time));
  $('progress').style.transform = `scaleX(${sim.d / GOAL})`;
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  last = now;
  if (screen === 'paused' || document.hidden) return;
  const dt = Math.min(0.1, Math.max(0, real));
  const calm = calmQuery.matches;

  if (screen === 'play' || (screen === 'menu' && !calm)) {
    const read = screen === 'menu' || pilot ? { ...input.read(), ...autopilot(sim) } : input.read();
    // Short, equal steps keep the handling the same on slow and fast screens.
    const steps = Math.max(1, Math.ceil(dt * 90));
    for (let i = 0; i < steps && sim.phase === 'flying'; i++) sim.step(dt / steps, read);
    for (const event of sim.takeEvents()) {
      if (screen === 'menu') continue;
      if (event.type === 'lost') lastCause = event.cause;
      react(event);
    }
    if (screen === 'menu' && sim.d > 1500) demoFlight();
  } else if (screen === 'won' || screen === 'lost') {
    endedFor += dt;
    if (screen === 'won' && endedFor > 2.5 && !resultShown) $('flash').classList.add('end');
    if (!resultShown && endedFor > (screen === 'won' ? 3.4 : 1.2)) showResult();
  }
  if (screen !== 'menu') drawHud();
  const mode = screen === 'paused' ? 'play' : screen;
  if (arrival) {
    if (!calm && arrival.d < ARRIVAL + 500) arrival.d += dt * 9;
    view.draw(arrival, dt, { mode: 'menu', calm });
  } else view.draw(sim, dt, { mode, ending: endedFor, calm });
  view.watch(real);
}

function setMuted(muted) {
  sound.setMuted(muted);
  memory.write('muted', muted);
  $('mute').setAttribute('aria-pressed', String(muted));
}

function begin() {
  demoFlight();
  try {
    view = new View($('scene'), { compact: touchQuery.matches });
  } catch (error) {
    console.warn('WebGL is not available.', error);
    $('trouble').hidden = false;
    return;
  }
  $('ticks').innerHTML = [...ZONES.slice(1).map((zone) => zone.from), GOAL]
    .map((from) => `<b style="left:${(from / GOAL) * 100}%"></b>`)
    .join('');
  setMuted(sound.muted);

  setup.addEventListener('input', describeChoices);
  // Show the value that will really be used once the field is left.
  for (const [id, key] of [
    ['custom-max', 'max'],
    ['custom-accel', 'accel'],
  ]) {
    $(id).addEventListener('change', () => {
      $(id).value = chosen().speed[key];
      describeChoices();
    });
  }
  // Not a form submit: pages that embed the game in a sandboxed frame block those.
  $('start').addEventListener('click', startFlight);
  setup.addEventListener('submit', (event) => event.preventDefault());
  setup.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    startFlight();
  });
  $('pause').addEventListener('click', pause);
  $('resume').addEventListener('click', resume);
  $('restart').addEventListener('click', startFlight);
  $('again').addEventListener('click', startFlight);
  for (const button of document.querySelectorAll('.to-menu')) button.addEventListener('click', backToMenu);
  $('mute').addEventListener('click', () => {
    setMuted(!sound.muted);
    if (screen === 'play') $('scene').focus({ preventScroll: true });
  });
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'KeyP' || event.code === 'Escape') {
      if (screen === 'play') pause();
      else if (screen === 'paused') resume();
    } else if (event.code === 'KeyM' && screen !== 'menu') setMuted(!sound.muted);
  });
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('resize', () => view.resize());
  $('scene').addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    pause();
  });
  describeChoices();
  show('menu');
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
}

begin();
