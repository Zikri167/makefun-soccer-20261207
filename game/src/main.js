// Neon Rooftop Five — the page conductor. It owns the canvas, the
// fixed-step loop, the menu choices and the wiring between input,
// world, render and audio. With a shot query in the address it
// instead freezes a staged simulation frame for screenshots.

import { VIEW_W, VIEW_H, DURATIONS, formatClock, PITCH, GOAL_TOP, GOAL_BOTTOM, CENTER_Y } from './config.js';
import { createMatch, startMatch, stepMatch } from './world.js';
import { drawScene, menuHit, AGAIN_BTN } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot, shotFromQuery } from './shots.js';

const canvas = document.getElementById('pitch');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const audio = createAudio();
const input = createInput(canvas);

const ui = {
  now: 0,
  aimX: VIEW_W / 2 + 200,
  aimY: VIEW_H / 2,
  paused: false,
  muted: false,
  durationIdx: 1,
  difficultyIdx: 1,
  hover: null,
};

let match = createMatch({ duration: DURATIONS[ui.durationIdx], difficulty: ui.difficultyIdx, seed: 7 });

function freshMatch() {
  match = createMatch({
    duration: DURATIONS[ui.durationIdx],
    difficulty: ui.difficultyIdx,
    seed: 7,
  });
}

function beginMatch() {
  freshMatch();
  startMatch(match);
  ui.paused = false;
  audio.ensure();
  audio.play('click');
}

function describe() {
  if (!statusEl) return;
  if (match.state === 'menu') {
    statusEl.textContent = 'Neon Rooftop Five menu. Choose a match length and difficulty, then press Enter to start.';
  } else if (match.state === 'fulltime') {
    statusEl.textContent = `Full time. ROOFTOP ${match.score[0]}, SKYLINE ${match.score[1]}. Press Enter to play again.`;
  } else {
    statusEl.textContent = `ROOFTOP ${match.score[0]}, SKYLINE ${match.score[1]}, clock ${formatClock(match.timeLeft)}.`;
  }
}

function handleMenuAction(action) {
  if (!action) return;
  if (action.startsWith('duration:')) {
    ui.durationIdx = Number(action.split(':')[1]);
    freshMatch();
    audio.play('click');
  } else if (action.startsWith('difficulty:')) {
    ui.difficultyIdx = Number(action.split(':')[1]);
    freshMatch();
    audio.play('click');
  } else if (action === 'start') {
    beginMatch();
  }
}

function frameStaged(staged) {
  const m = staged.match;
  ui.durationIdx = staged.durationIdx;
  ui.difficultyIdx = staged.difficultyIdx;
  ui.now = staged.now;
  const me = m.players[m.controlledId];
  const keeper = m.players[5];
  // Aim the staged frame at the far corner of the SKYLINE goal,
  // away from the keeper, exactly where the autopilot shoots.
  ui.aimX = PITCH.right + 6;
  ui.aimY = keeper && keeper.y < CENTER_Y ? GOAL_BOTTOM - 12 : GOAL_TOP + 12;
  void me;
  drawScene(ctx, m, ui);
  describe();
  requestAnimationFrame(() => frameStaged(staged));
}

const stagedQuery = shotFromQuery(window.location.search);
if (stagedQuery) {
  const staged = stageShot(stagedQuery.shot, stagedQuery.seed);
  if (staged) {
    match = staged.match;
    frameStaged(staged);
  }
}

if (!stagedQuery) {
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;

  function frame(nowMs) {
    const dtMs = Math.min(100, nowMs - last);
    last = nowMs;
    ui.now += dtMs / 1000;

    const uiEvents = input.takeUi();
    if (uiEvents.mute) ui.muted = audio.toggleMute();
    if (match.state === 'menu') {
      ui.hover = menuHit(input.state.mouseX, input.state.mouseY);
      for (const click of input.takeClicks()) handleMenuAction(menuHit(click.x, click.y));
      if (uiEvents.confirm) beginMatch();
    } else if (match.state === 'fulltime') {
      const c = AGAIN_BTN;
      const inside = input.state.mouseX >= c.x && input.state.mouseX <= c.x + c.w &&
        input.state.mouseY >= c.y && input.state.mouseY <= c.y + c.h;
      ui.hover = inside ? 'again' : null;
      for (const click of input.takeClicks()) {
        if (click.x >= c.x && click.x <= c.x + c.w && click.y >= c.y && click.y <= c.y + c.h) beginMatch();
      }
      if (uiEvents.confirm || uiEvents.restart) beginMatch();
    } else {
      ui.hover = null;
      input.takeClicks();
      if (uiEvents.pause) ui.paused = !ui.paused;
      if (uiEvents.restart) beginMatch();
    }

    if (!ui.paused) {
      acc += dtMs / 1000;
      let guard = 0;
      while (acc >= STEP && guard < 6) {
        const inp = input.poll();
        ui.aimX = inp.aimX;
        ui.aimY = inp.aimY;
        stepMatch(match, STEP, inp);
        for (const ev of match.events) audio.play(ev);
        acc -= STEP;
        guard += 1;
      }
      if (guard >= 6) acc = 0;
    } else {
      input.poll();
    }

    drawScene(ctx, match, ui);
    describe();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
