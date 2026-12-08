// Neon Rooftop Five — the page conductor. It owns the canvas, the
// fixed-step loop, the menu choices and the wiring between input,
// world, render and audio. With a shot query in the address it
// instead freezes a staged simulation frame for screenshots.

import { VIEW_W, VIEW_H, DURATIONS, formatClock, PITCH, GOAL_TOP, GOAL_BOTTOM, CENTER_Y } from './config.js';
import { createMatch, startMatch, stepMatch, nextCupStage, isCupChampion } from './world.js';
import { drawScene, menuHit, AGAIN_BTN, screenToWorld } from './render.js';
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
  modeIdx: 0,
  formationIdx: 0,
  cupStage: 0,
  cam: null,
  camSnap: false,
  hover: null,
};

function matchOptions() {
  return {
    duration: DURATIONS[ui.durationIdx],
    difficulty: ui.difficultyIdx,
    mode: ui.modeIdx === 1 ? 'cup' : 'friendly',
    cupStage: ui.cupStage,
    formation: ui.formationIdx,
    seed: 7,
  };
}

let match = createMatch(matchOptions());

function freshMatch() {
  match = createMatch(matchOptions());
  ui.camSnap = true;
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
    statusEl.textContent = `Full time. ${match.teamNames[0]} ${match.score[0]}, ${match.teamNames[1]} ${match.score[1]}. Press Enter to play again.`;
  } else if (match.state === 'shootout') {
    statusEl.textContent = `Penalty shootout. ${match.teamNames[0]} ${match.shootout.score[0]}, ${match.teamNames[1]} ${match.shootout.score[1]}.`;
  } else {
    statusEl.textContent = `${match.teamNames[0]} ${match.score[0]}, ${match.teamNames[1]} ${match.score[1]}, clock ${formatClock(match.timeLeft)}.`;
  }
}

function handleMenuAction(action) {
  if (!action) return;
  if (action.startsWith('mode:')) {
    ui.modeIdx = Number(action.split(':')[1]);
    if (ui.modeIdx === 0) ui.cupStage = 0;
    freshMatch();
    audio.play('click');
  } else if (action.startsWith('formation:')) {
    ui.formationIdx = Number(action.split(':')[1]);
    freshMatch();
    audio.play('click');
  } else if (action.startsWith('duration:')) {
    ui.durationIdx = Number(action.split(':')[1]);
    freshMatch();
    audio.play('click');
  } else if (action.startsWith('difficulty:')) {
    // In Cup Run the round sets the difficulty, so the buttons
    // only report the stage strength there.
    if (ui.modeIdx === 0) ui.difficultyIdx = Number(action.split(':')[1]);
    freshMatch();
    audio.play('click');
  } else if (action === 'start') {
    beginMatch();
  }
}

// The full-time button walks the Cup Run ladder: advance on a
// win, retry the round on a loss, start a fresh run as champions.
function handleFulltimeAgain() {
  if (match.mode === 'cup') {
    const next = nextCupStage(match);
    if (next >= 0) ui.cupStage = next;
    else if (isCupChampion(match)) ui.cupStage = 0;
  }
  beginMatch();
}

function frameStaged(staged) {
  const m = staged.match;
  ui.durationIdx = staged.durationIdx;
  ui.difficultyIdx = staged.difficultyIdx;
  ui.modeIdx = staged.modeIdx ?? 0;
  ui.formationIdx = staged.formationIdx ?? 0;
  ui.cupStage = staged.cupStage ?? 0;
  ui.camSnap = true;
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
        if (click.x >= c.x && click.x <= c.x + c.w && click.y >= c.y && click.y <= c.y + c.h) handleFulltimeAgain();
      }
      if (uiEvents.confirm || uiEvents.restart) handleFulltimeAgain();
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
        // The mouse reports screen pixels; convert the aim point
        // through the broadcast camera into pitch coordinates.
        const worldAim = screenToWorld(ui, inp.aimX, inp.aimY);
        inp.aimX = worldAim.x;
        inp.aimY = worldAim.y;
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
