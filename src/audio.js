const MUSIC_LEVEL = 0.35;
const BOOST_LEVEL = 0.4;

/** Everything you hear. Nothing is loaded or created until the first flight starts. */
export class Sound {
  constructor(muted) {
    this.muted = muted;
    this.context = null;
    this.buffers = new Map();
    this.wanted = null;
    this.music = null;
    this.engine = null;
    this.boosting = false;
  }

  /** Call from a click or key press, because browsers block sound until then. */
  start() {
    if (!this.context) {
      const Context = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
      if (!Context) return;
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.context.destination);
      this.load('explosion.mp3');
      this.load('boost_sound.mp3');
    }
    this.resume();
  }

  resume() {
    this.context?.resume().catch(() => {});
  }

  suspend() {
    this.context?.suspend().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.context) this.master.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.02);
  }

  /** Resolves to null when a file cannot be loaded. The game carries on without it. */
  load(url) {
    if (!this.buffers.has(url)) {
      const loading = fetch(url)
        .then((response) => {
          if (!response.ok) throw new Error(`${url}: ${response.status}`);
          return response.arrayBuffer();
        })
        .then((data) => this.context.decodeAudioData(data))
        .catch((error) => {
          this.buffers.delete(url);
          console.warn('Sound could not be loaded.', error);
          return null;
        });
      this.buffers.set(url, loading);
    }
    return this.buffers.get(url);
  }

  loop(buffer, level, fade) {
    const { context } = this;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(level, context.currentTime + fade);
    source.connect(gain).connect(this.master);
    source.start();
    return {
      stop: (out) => {
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, out / 4);
        source.stop(now + out);
      },
    };
  }

  /** Fade over to a zone's music. `next` is loaded early so the change is not late. */
  async play(url, next) {
    if (!this.context || this.wanted === url) return;
    this.wanted = url;
    this.music?.stop(1.2);
    this.music = null;
    if (!url) return;
    const buffer = await this.load(url);
    if (buffer && this.wanted === url && !this.music) this.music = this.loop(buffer, MUSIC_LEVEL, 0.8);
    if (next) this.load(next);
  }

  async boost(on) {
    this.boosting = on;
    if (!this.context) return;
    if (!on) {
      this.engine?.stop(0.25);
      this.engine = null;
      return;
    }
    const buffer = await this.load('boost_sound.mp3');
    if (buffer && this.boosting && !this.engine) this.engine = this.loop(buffer, BOOST_LEVEL, 0.2);
  }

  async explode(level = 0.4) {
    if (!this.context) return;
    const buffer = await this.load('explosion.mp3');
    if (!buffer) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    gain.gain.value = level;
    source.connect(gain).connect(this.master);
    source.start();
  }

  tone(type, notes, level, at = 0) {
    const { context } = this;
    if (!context) return;
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(notes[0][0], start);
    for (const [frequency, time] of notes.slice(1)) {
      oscillator.frequency.exponentialRampToValueAtTime(frequency, start + time);
    }
    const length = notes[notes.length - 1][1];
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + length);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + length + 0.03);
  }

  laser() {
    this.tone(
      'sawtooth',
      [
        [880, 0],
        [110, 0.16],
      ],
      0.12,
    );
  }

  coin() {
    this.tone(
      'triangle',
      [
        [1500, 0],
        [2200, 0.2],
      ],
      0.2,
    );
  }

  shield() {
    for (const [i, note] of [523, 659, 988].entries())
      this.tone(
        'sine',
        [
          [note, 0],
          [note, 0.3],
        ],
        0.2,
        i * 0.08,
      );
  }

  win() {
    for (const [i, note] of [440, 523, 659, 880, 1047].entries()) {
      this.tone(
        'triangle',
        [
          [note, 0],
          [note, 1.1],
        ],
        0.2,
        i * 0.18,
      );
    }
  }

  lose() {
    this.tone(
      'sawtooth',
      [
        [220, 0],
        [55, 1],
      ],
      0.2,
    );
  }
}
