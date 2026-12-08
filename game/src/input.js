// Neon Rooftop Five — keyboard and mouse, translated into the one
// input shape the world simulation understands. Edge presses (a
// shot release, a pass, a tackle) are queued so a fixed-step loop
// never drops them between frames.

import { VIEW_W, VIEW_H } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    mouseX: VIEW_W / 2 + 200,
    mouseY: VIEW_H / 2,
    mouseDown: false,
    clicks: [],
    edges: { shootReleased: false, pass: false, tackle: false, switchP: false, through: false, chip: false, momentum: false },
    ui: { pause: false, restart: false, mute: false, confirm: false },
  };

  function toLogical(evt) {
    const rect = canvas.getBoundingClientRect();
    const x = ((evt.clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((evt.clientY - rect.top) / rect.height) * VIEW_H;
    return { x, y };
  }

  canvas.addEventListener('mousemove', (evt) => {
    const p = toLogical(evt);
    state.mouseX = p.x;
    state.mouseY = p.y;
  });
  canvas.addEventListener('mousedown', (evt) => {
    const p = toLogical(evt);
    state.mouseX = p.x;
    state.mouseY = p.y;
    if (evt.button === 0) {
      state.mouseDown = true;
      state.clicks.push({ x: p.x, y: p.y, button: 0 });
    } else if (evt.button === 2) {
      state.edges.pass = true;
    }
  });
  window.addEventListener('mouseup', (evt) => {
    if (evt.button === 0 && state.mouseDown) {
      state.mouseDown = false;
      state.edges.shootReleased = true;
    }
  });
  canvas.addEventListener('contextmenu', (evt) => evt.preventDefault());

  window.addEventListener('keydown', (evt) => {
    const k = evt.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) evt.preventDefault();
    if (evt.repeat) return;
    keys.add(k);
    if (k === 'x') state.edges.pass = true;
    if (k === 'z') state.edges.through = true;
    if (k === 'v' || k === 'f') state.edges.chip = true;
    if (k === 'e') state.edges.momentum = true;
    if (k === 'c' || k === 'l') state.edges.tackle = true;
    if (k === 'q' || k === 'tab') {
      evt.preventDefault();
      state.edges.switchP = true;
    }
    if (k === 'p' || k === 'escape') state.ui.pause = true;
    if (k === 'r') state.ui.restart = true;
    if (k === 'm') state.ui.mute = true;
    if (k === 'enter') state.ui.confirm = true;
  });
  window.addEventListener('keyup', (evt) => {
    const k = evt.key.toLowerCase();
    keys.delete(k);
    if (k === ' ') state.edges.shootReleased = true;
  });
  window.addEventListener('blur', () => {
    keys.clear();
    state.mouseDown = false;
  });

  function axis() {
    let mx = 0;
    let my = 0;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    const m = Math.hypot(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    return { mx, my };
  }

  // Build one simulation input and clear the queued edges.
  function poll() {
    const { mx, my } = axis();
    const input = {
      mx,
      my,
      aimX: state.mouseX,
      aimY: state.mouseY,
      shootHeld: state.mouseDown || keys.has(' '),
      shootReleased: state.edges.shootReleased,
      powerOverride: null,
      passPressed: state.edges.pass,
      tacklePressed: state.edges.tackle,
      switchPressed: state.edges.switchP,
      throughPressed: state.edges.through,
      chipPressed: state.edges.chip,
      momentumPressed: state.edges.momentum,
      sprint: keys.has('shift'),
    };
    state.edges.shootReleased = false;
    state.edges.pass = false;
    state.edges.tackle = false;
    state.edges.switchP = false;
    state.edges.through = false;
    state.edges.chip = false;
    state.edges.momentum = false;
    return input;
  }

  function takeUi() {
    const out = { ...state.ui };
    state.ui.pause = false;
    state.ui.restart = false;
    state.ui.mute = false;
    state.ui.confirm = false;
    return out;
  }

  function takeClicks() {
    const out = state.clicks.slice();
    state.clicks.length = 0;
    return out;
  }

  return { poll, takeUi, takeClicks, state };
}
