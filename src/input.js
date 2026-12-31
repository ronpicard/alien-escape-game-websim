import { AREA } from './config.js';

const STEER = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
};

/** Turns keys, drags and the on-screen buttons into the simulation's input. */
export class Input {
  constructor(canvas, buttons) {
    this.active = false;
    this.keys = new Set();
    this.held = new Set();
    this.drag = null;
    this.ship = () => ({ x: 0, y: 0 });

    window.addEventListener('keydown', (event) => {
      if (!this.active || event.ctrlKey || event.metaKey || event.altKey) return;
      const known = event.code in STEER || event.code === 'Space' || event.key === 'Shift';
      if (!known) return;
      // Leave Space alone on a focused button, so keyboard users can still press it.
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      this.keys.add(event.key === 'Shift' ? 'Shift' : event.code);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key === 'Shift' ? 'Shift' : event.code);
    });
    window.addEventListener('blur', () => this.release());

    canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || this.drag || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      const { x, y } = this.ship();
      this.drag = { id: event.pointerId, px: event.clientX, py: event.clientY, x, y };
    });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.drag?.id) return;
      const { drag } = this;
      // A comfortable thumb sweep crosses the whole flight area.
      const reach = (AREA.x * 2) / Math.min(window.innerWidth * 0.72, 420);
      drag.x += (event.clientX - drag.px) * reach;
      drag.y -= (event.clientY - drag.py) * reach;
      drag.px = event.clientX;
      drag.py = event.clientY;
      // Stop at the edge, so turning back responds at once.
      drag.x = Math.min(AREA.x, Math.max(-AREA.x, drag.x));
      drag.y = Math.min(AREA.maxY, Math.max(AREA.minY, drag.y));
    });
    const drop = (event) => {
      if (event.pointerId === this.drag?.id) this.drag = null;
    };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener('lostpointercapture', drop);

    for (const [name, button] of Object.entries(buttons)) {
      const set = (on) => {
        if (on) this.held.add(name);
        else this.held.delete(name);
        button.classList.toggle('held', on);
      };
      button.addEventListener('pointerdown', (event) => {
        if (!this.active) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        set(true);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(type, () => set(false));
      }
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    }
    this.buttons = Object.values(buttons);
  }

  release() {
    this.keys.clear();
    this.held.clear();
    this.drag = null;
    for (const button of this.buttons) button.classList.remove('held');
  }

  read() {
    let x = 0;
    let y = 0;
    for (const code of this.keys) {
      if (STEER[code] === 'left') x = Math.max(-1, x - 1);
      if (STEER[code] === 'right') x = Math.min(1, x + 1);
      if (STEER[code] === 'up') y = Math.min(1, y + 1);
      if (STEER[code] === 'down') y = Math.max(-1, y - 1);
    }
    const input = {
      x,
      y,
      fire: this.keys.has('Space') || this.held.has('fire'),
      boost: this.keys.has('Shift') || this.held.has('boost'),
    };
    if (this.drag && x === 0 && y === 0) input.target = { x: this.drag.x, y: this.drag.y };
    return input;
  }
}
