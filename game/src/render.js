// Neon Rooftop Five — every pixel of the rooftop stadium is drawn
// here with plain canvas shapes. A broadcast camera follows the
// ball and eases in near the goals while always keeping the
// whole goal mouth, the net and a keeper at full stretch inside
// the picture; a solid header band carries the scoreboard so
// nothing scrolls through it. Tiered stands ripple with a
// Mexican wave, LED boards cycle sponsor messages, and every
// player wears a full kit with a name-and-rating plate that
// stacks neatly instead of overlapping in a crowded box. The
// menu shows both squads, the Cup Run ladder and the formation
// picker on opaque panels; full time shows the trophy verdict,
// with shootout wins announced in their own banner.

import {
  VIEW_W, VIEW_H, PITCH, CENTER_X, CENTER_Y, GOAL_TOP, GOAL_BOTTOM,
  GOAL_DEPTH, POST_R, BALL_R, TEAMS, DURATIONS, DIFFICULTIES,
  FORMATIONS, SQUADS, CUP_STAGES, MODES, PLAYER_DRAW_SCALE,
  clamp, formatClock,
} from './config.js';
import { possessionPct, playerOfMatch, teamName, teamShort, matchWinner, nextCupStage, isCupChampion } from './world.js';

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const CAM_ANCHOR_X = 640;
const CAM_ANCHOR_Y = 398;

// Fixed decoration layouts, built once from a tiny seeded generator
// so every frame (and every screenshot) shows the same city.
function decorRand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

const STARS = [];
const BUILDINGS_FAR = [];
const BUILDINGS_NEAR = [];
const STAND_CROWD = [];
const GRASS_BLADES = [];
{
  const r = decorRand(987654321);
  for (let i = 0; i < 110; i++) {
    STARS.push({ x: r() * VIEW_W, y: r() * 150, s: 0.7 + r() * 1.6, tw: r() * 6.28 });
  }
  let x = -10;
  while (x < VIEW_W + 20) {
    const w = 34 + r() * 54;
    BUILDINGS_FAR.push({ x, w, h: 46 + r() * 74 });
    x += w + 3 + r() * 8;
  }
  x = -6;
  while (x < VIEW_W + 20) {
    const w = 42 + r() * 66;
    const b = { x, w, h: 30 + r() * 58, windows: [] };
    const cols = Math.max(2, Math.floor(w / 11));
    const rows = Math.max(2, Math.floor(b.h / 13));
    for (let c = 0; c < cols; c++) {
      for (let row = 0; row < rows; row++) {
        if (r() < 0.42) b.windows.push({ cx: 5 + c * 11, cy: 6 + row * 13, warm: r() < 0.7 });
      }
    }
    BUILDINGS_NEAR.push(b);
    x += w + 4 + r() * 10;
  }
  // Tiered-stand crowd: four raked rows along the top touchline,
  // one row along the bottom, and columns down both sides. Each
  // fan carries a phase so the Mexican wave can roll through.
  const crowdColors = ['#ffd23f', '#17c3b2', '#ff6b5e', '#f4fbff', '#b388ff', '#7bf1d3', '#ff9f43'];
  const skinColors = ['#f2c79b', '#e0a878', '#c68642', '#8d5524', '#ffdbac'];
  const addFan = (fx, fy) => STAND_CROWD.push({
    x: fx, y: fy,
    c: crowdColors[Math.floor(r() * crowdColors.length)],
    skin: skinColors[Math.floor(r() * skinColors.length)],
    ph: r() * 6.28,
  });
  for (let row = 0; row < 4; row++) {
    for (let fx = 60; fx < VIEW_W - 50; fx += 9.5) addFan(fx + r() * 4, 108 + row * 11 + r() * 2);
  }
  for (let fx = 60; fx < VIEW_W - 50; fx += 9.5) addFan(fx + r() * 4, 676 + r() * 2);
  for (let fy = 190; fy < 640; fy += 11) {
    addFan(44 + r() * 3, fy);
    addFan(VIEW_W - 48 + r() * 3, fy);
  }
  // Grass blades are precomputed once, not re-rolled every frame.
  const pw = PITCH.right - PITCH.left;
  const ph = PITCH.bottom - PITCH.top;
  for (let i = 0; i < 750; i++) {
    GRASS_BLADES.push({
      x: PITCH.left + r() * pw,
      y: PITCH.top + r() * ph,
      lean: (r() - 0.5) * 3,
      h: 3 + r() * 3,
      light: r() < 0.5,
    });
  }
}

export const MENU_LAYOUT = {
  modeBtns: MODES.map((m, i) => ({ x: 250 + i * 160, y: 460, w: 150, h: 38, value: m.name, index: i })),
  durationBtns: DURATIONS.map((d, i) => ({ x: 600 + i * 120, y: 460, w: 110, h: 38, value: d, index: i })),
  formationBtns: FORMATIONS.map((f, i) => ({ x: 250 + i * 160, y: 526, w: 150, h: 38, value: f.name, index: i })),
  difficultyBtns: DIFFICULTIES.map((d, i) => ({ x: 760 + i * 120, y: 526, w: 110, h: 38, value: d.name, index: i })),
  startBtn: { x: 480, y: 582, w: 320, h: 54 },
};

export const AGAIN_BTN = { x: 480, y: 566, w: 320, h: 54 };

function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function menuHit(x, y) {
  for (const b of MENU_LAYOUT.modeBtns) if (inRect(x, y, b)) return `mode:${b.index}`;
  for (const b of MENU_LAYOUT.durationBtns) if (inRect(x, y, b)) return `duration:${b.index}`;
  for (const b of MENU_LAYOUT.formationBtns) if (inRect(x, y, b)) return `formation:${b.index}`;
  for (const b of MENU_LAYOUT.difficultyBtns) if (inRect(x, y, b)) return `difficulty:${b.index}`;
  if (inRect(x, y, MENU_LAYOUT.startBtn)) return 'start';
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// ------------------------------------------------------------------
// Broadcast camera: follows the ball, zooms toward the action in
// the final third, and sits tight on the penalty spot during a
// shootout. The view is clamped so a goal and its net always stay
// in frame when the ball is near them.
// ------------------------------------------------------------------
function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

export function computeBroadcastCamera(match, ui) {
  let cx = CENTER_X;
  let cy = CENTER_Y;
  let zoom = 1;
  const b = match.ball;
  // The zoom stays gentle on purpose: the whole goal mouth, the
  // net and a keeper at full stretch must always fit inside the
  // frame with room to spare, never clipped by the picture edge.
  if (match.state === 'shootout') {
    zoom = 1.42;
    cx = PITCH.right - 230;
    cy = CENTER_Y;
  } else if (match.state === 'goal') {
    zoom = 1.3;
    const gx = match.lastGoalTeam === 0 ? PITCH.right : PITCH.left;
    const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
    cx = scorer ? scorer.x * 0.5 + gx * 0.5 : gx;
    cy = (scorer ? scorer.y * 0.4 + CENTER_Y * 0.6 : CENTER_Y) - 18;
  } else if (match.state === 'play' || match.state === 'restart' || match.state === 'countdown') {
    const dGoal = Math.min(Math.abs(b.x - PITCH.left), Math.abs(b.x - PITCH.right));
    const t = smoothstep((540 - dGoal) / 410);
    zoom = 1 + 0.46 * t;
    const goalX = Math.abs(b.x - PITCH.left) < Math.abs(b.x - PITCH.right) ? PITCH.left : PITCH.right;
    const leadX = b.x + b.vx * 0.08;
    const blend = t * 0.34;
    cx = leadX * (1 - blend) + goalX * blend;
    cy = (b.y + b.vy * 0.05) * 0.42 + CENTER_Y * 0.58 - 30 * t;
    if (match.state === 'countdown') zoom = Math.min(zoom, 1.14);
  }
  const viewW = VIEW_W / zoom;
  const viewH = VIEW_H / zoom;
  // Keep a safety margin beyond each goal line so the net box
  // and the diving keeper are never sliced by the frame edge.
  const loX = PITCH.left - 92 + viewW / 2;
  const hiX = PITCH.right + 92 - viewW / 2;
  cx = loX <= hiX ? clamp(cx, loX, hiX) : CENTER_X;
  const loY = PITCH.top - 92 + viewH / 2;
  const hiY = PITCH.bottom + 92 - viewH / 2;
  cy = loY <= hiY ? clamp(cy, loY, hiY) : CENTER_Y;
  // Smooth the live camera; staged screenshot frames snap so the
  // captured frame is exactly the composed one.
  if (!ui.cam || ui.camSnap) {
    ui.cam = { cx, cy, zoom };
  } else {
    ui.cam.cx += (cx - ui.cam.cx) * 0.07;
    ui.cam.cy += (cy - ui.cam.cy) * 0.07;
    ui.cam.zoom += (zoom - ui.cam.zoom) * 0.055;
  }
  return ui.cam;
}

// Mouse aim arrives in screen pixels; the simulation wants world
// coordinates, so the page conductor converts through the camera.
export function screenToWorld(ui, x, y) {
  const cam = ui.cam || { cx: CENTER_X, cy: CENTER_Y, zoom: 1 };
  return {
    x: (x - CAM_ANCHOR_X) / cam.zoom + cam.cx,
    y: (y - CAM_ANCHOR_Y) / cam.zoom + cam.cy,
  };
}

function applyCameraTransform(ctx, match, ui) {
  const cam = computeBroadcastCamera(match, ui);
  let shakeX = 0;
  let shakeY = 0;
  if (match.shakeT > 0) {
    // A short camera shudder as the net bulges on a goal.
    const amp = match.shakeT * 11;
    shakeX = Math.sin(ui.now * 71) * amp;
    shakeY = Math.cos(ui.now * 83) * amp * 0.7;
  }
  ctx.translate(CAM_ANCHOR_X + shakeX, CAM_ANCHOR_Y + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.cx, -cam.cy);
  return cam;
}

function drawSky(ctx, now) {
  const g = ctx.createLinearGradient(0, 0, 0, 190);
  g.addColorStop(0, '#05081c');
  g.addColorStop(0.55, '#101a3f');
  g.addColorStop(1, '#2a1b4d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (const s of STARS) {
    const a = 0.45 + 0.4 * Math.sin(now * 1.7 + s.tw);
    ctx.fillStyle = `rgba(230,240,255,${a.toFixed(3)})`;
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
  const moon = ctx.createRadialGradient(1006, 40, 5, 1006, 40, 58);
  moon.addColorStop(0, 'rgba(240,246,255,0.85)');
  moon.addColorStop(0.35, 'rgba(200,215,255,0.28)');
  moon.addColorStop(1, 'rgba(200,215,255,0)');
  ctx.fillStyle = moon;
  ctx.fillRect(936, 0, 150, 110);
  ctx.fillStyle = '#eef3ff';
  ctx.beginPath();
  ctx.arc(1006, 40, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d7e1f5';
  ctx.beginPath();
  ctx.arc(1001, 36, 3.4, 0, Math.PI * 2);
  ctx.arc(1012, 45, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const bands = [
    { y: 34, amp: 13, color: 'rgba(64,255,196,0.16)', sp: 0.35 },
    { y: 58, amp: 17, color: 'rgba(120,140,255,0.13)', sp: 0.24 },
    { y: 20, amp: 10, color: 'rgba(255,110,199,0.10)', sp: 0.44 },
  ];
  for (const band of bands) {
    ctx.fillStyle = band.color;
    ctx.beginPath();
    ctx.moveTo(0, band.y + Math.sin(now * band.sp) * band.amp);
    for (let x = 0; x <= VIEW_W; x += 32) {
      ctx.lineTo(x, band.y + Math.sin(x * 0.008 + now * band.sp) * band.amp);
    }
    for (let x = VIEW_W; x >= 0; x -= 32) {
      ctx.lineTo(x, band.y + 26 + Math.sin(x * 0.008 + now * band.sp + 0.7) * band.amp);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSkyline(ctx) {
  const base = 168;
  ctx.fillStyle = '#1b2450';
  for (const b of BUILDINGS_FAR) ctx.fillRect(b.x, base - b.h, b.w, b.h);
  ctx.fillStyle = '#0c1230';
  for (const b of BUILDINGS_NEAR) {
    ctx.fillRect(b.x, base - b.h, b.w, b.h);
    for (const w of b.windows) {
      ctx.fillStyle = w.warm ? 'rgba(255,205,110,0.9)' : 'rgba(150,220,255,0.85)';
      ctx.fillRect(b.x + w.cx, base - b.h + w.cy, 4, 6);
    }
    ctx.fillStyle = '#0c1230';
  }
}

// Tiered stands with a Mexican wave rolling through the crowd,
// team banners on the stand front and waving corner flags.
function drawTieredStandsWithMexicanWave(ctx, match, now) {
  // Stand structure behind the top touchline.
  const standGrad = ctx.createLinearGradient(0, 98, 0, 152);
  standGrad.addColorStop(0, '#1a2150');
  standGrad.addColorStop(1, '#10163a');
  ctx.fillStyle = standGrad;
  ctx.fillRect(40, 98, VIEW_W - 80, 54);
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = row % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(40, 104 + row * 11, VIEW_W - 80, 11);
  }
  ctx.fillStyle = '#0d1332';
  ctx.fillRect(40, 668, VIEW_W - 80, 20);
  ctx.fillRect(32, 180, 26, 470);
  ctx.fillRect(VIEW_W - 58, 180, 26, 470);
  // Fans: body dot + head, jumping as the wave crest passes.
  for (const c of STAND_CROWD) {
    const wave = Math.sin(now * 2.7 - c.x * 0.011 + c.ph * 0.15);
    const jump = wave > 0.72 ? (wave - 0.72) * 9 : 0;
    const bob = Math.sin(now * 3.1 + c.ph) * 1.1 - jump;
    ctx.fillStyle = c.c;
    ctx.fillRect(c.x - 2.1, c.y + 1.6 + bob, 4.2, 3.6);
    ctx.fillStyle = c.skin;
    ctx.beginPath();
    ctx.arc(c.x, c.y + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Banners stretched across the stand front.
  const banners = [
    { x: 150, w: 250, text: teamName(match, 0), bg: '#0d8a7e', fg: '#eafffb' },
    { x: 515, w: 250, text: match.mode === 'cup' ? `CUP ${CUP_STAGES[match.cupStage].label}` : 'NEON ROOFTOP FIVE', bg: '#23233a', fg: '#ffe74c' },
    { x: 880, w: 250, text: teamName(match, 1), bg: '#c73e33', fg: '#fff1ee' },
  ];
  ctx.font = `900 14px ${FONT}`;
  ctx.textAlign = 'center';
  for (const bn of banners) {
    ctx.fillStyle = bn.bg;
    roundRect(ctx, bn.x, 128, bn.w, 20, 4);
    ctx.fill();
    ctx.fillStyle = bn.fg;
    ctx.fillText(bn.text, bn.x + bn.w / 2, 143);
  }
  drawWavingCornerFlags(ctx, match, now);
}

function drawWavingCornerFlags(ctx, match, now) {
  const flags = [
    { x: 52, y: 100, color: TEAMS[0].shirt, flip: 1 },
    { x: VIEW_W - 52, y: 100, color: TEAMS[1].shirt, flip: -1 },
    { x: 52, y: 664, color: '#ffe74c', flip: 1 },
    { x: VIEW_W - 52, y: 664, color: '#b388ff', flip: -1 },
  ];
  for (const f of flags) {
    ctx.strokeStyle = '#aebadd';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y + 34);
    ctx.lineTo(f.x, f.y);
    ctx.stroke();
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    for (let i = 1; i <= 4; i++) {
      const wx = f.x + f.flip * i * 8;
      const wy = f.y + 3 + Math.sin(now * 5 + i * 1.1) * 2.4;
      ctx.lineTo(wx, wy);
    }
    for (let i = 4; i >= 1; i--) {
      const wx = f.x + f.flip * i * 8;
      const wy = f.y + 13 + Math.sin(now * 5 + i * 1.1 + 0.6) * 2.4;
      ctx.lineTo(wx, wy);
    }
    ctx.closePath();
    ctx.fill();
  }
  void match;
}

// Segmented LED hoardings: each panel cycles its own sponsor
// message in its own colours, scrolling at its own pace.
function drawVariedLedAdBoards(ctx, match, now) {
  const panels = [
    { text: 'NEON ROOFTOP FIVE', bg: '#0a1030', fg: '#17c3b2' },
    { text: 'CUP RUN', bg: '#2a1052', fg: '#ffe74c' },
    { text: teamName(match, 0), bg: '#063f39', fg: '#7bf1d3' },
    { text: 'FLOODLIT FINAL', bg: '#10163a', fg: '#f4fbff' },
    { text: teamName(match, 1), bg: '#4d130d', fg: '#ffb3ab' },
    { text: 'PENALTY DRAMA', bg: '#0a1030', fg: '#b388ff' },
  ];
  const boardW = PITCH.right - PITCH.left + 16;
  const panelW = boardW / panels.length;
  ctx.font = `900 13px ${FONT}`;
  for (const by of [PITCH.top - 19, PITCH.bottom + 8]) {
    panels.forEach((panel, i) => {
      const px = PITCH.left - 8 + i * panelW;
      ctx.fillStyle = panel.bg;
      ctx.fillRect(px, by, panelW, 19);
      ctx.strokeStyle = 'rgba(244,251,255,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, by, panelW, 19);
      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 2, by, panelW - 4, 19);
      ctx.clip();
      ctx.textAlign = 'left';
      const scroll = Math.floor(now * (18 + i * 4)) % 220;
      ctx.fillStyle = panel.fg;
      for (let tx = px - scroll; tx < px + panelW; tx += 220) {
        ctx.fillText(`${panel.text}  •  `, tx, by + 14);
      }
      ctx.restore();
    });
  }
  // Behind-goal name boards sit clear of the goal mouth: one
  // short panel above the bar and one below it, so a keeper
  // diving across the line is never visually sliced by a board.
  for (const gx of [PITCH.left - 66, PITCH.right + 34]) {
    const label = gx < CENTER_X ? teamName(match, 0) : teamName(match, 1);
    for (const segY of [GOAL_TOP - 118, GOAL_BOTTOM + 22]) {
      ctx.fillStyle = '#0a1030';
      ctx.fillRect(gx, segY, 32, 96);
      ctx.strokeStyle = 'rgba(255,231,76,0.5)';
      ctx.strokeRect(gx, segY, 32, 96);
      ctx.save();
      ctx.translate(gx + 21, segY + 48);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#ffe74c';
      ctx.font = `900 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }
}

// Floodlight towers with visible cones and glow pools.
function drawFloodlightTowersAndCones(ctx) {
  const towers = [
    [64, 138], [VIEW_W - 64, 138], [64, 656], [VIEW_W - 64, 656],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [tx, ty] of towers) {
    const aimX = tx < CENTER_X ? PITCH.left + 170 : PITCH.right - 170;
    const aimY = ty < CENTER_Y ? PITCH.top + 100 : PITCH.bottom - 100;
    const cone = ctx.createRadialGradient(tx, ty, 4, aimX, aimY, 350);
    cone.addColorStop(0, 'rgba(255,252,215,0.17)');
    cone.addColorStop(1, 'rgba(255,252,215,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(aimX - 140, aimY + (ty < CENTER_Y ? 130 : -130));
    ctx.lineTo(aimX + 140, aimY + (ty < CENTER_Y ? 130 : -130));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  for (const [tx, ty] of towers) {
    ctx.strokeStyle = '#39406e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tx, ty + 18);
    ctx.lineTo(tx, ty - 8);
    ctx.stroke();
    ctx.fillStyle = '#fffbe8';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(tx + i * 9, ty - 12, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
    const glow = ctx.createRadialGradient(tx, ty - 12, 2, tx, ty - 12, 34);
    glow.addColorStop(0, 'rgba(255,250,200,0.55)');
    glow.addColorStop(1, 'rgba(255,250,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(tx - 34, ty - 46, 68, 68);
  }
}

function drawStadiumDeck(ctx, match, now) {
  const deck = ctx.createLinearGradient(0, 96, 0, VIEW_H);
  deck.addColorStop(0, '#232946');
  deck.addColorStop(1, '#12162e');
  ctx.fillStyle = deck;
  roundRect(ctx, 28, 96, VIEW_W - 56, 596, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, 28, 96, VIEW_W - 56, 596, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,107,94,0.3)';
  roundRect(ctx, 34, 102, VIEW_W - 68, 584, 14);
  ctx.stroke();
  drawTieredStandsWithMexicanWave(ctx, match, now);
}

function drawPitch(ctx) {
  const w = PITCH.right - PITCH.left;
  const h = PITCH.bottom - PITCH.top;
  // Checker mow: vertical stripes crossed by horizontal bands.
  const stripes = 12;
  const bands = 6;
  for (let i = 0; i < stripes; i++) {
    for (let j = 0; j < bands; j++) {
      ctx.fillStyle = (i + j) % 2 === 0 ? '#2e9c4e' : '#38b45d';
      ctx.fillRect(PITCH.left + (w / stripes) * i, PITCH.top + (h / bands) * j, w / stripes + 1, h / bands + 1);
    }
  }
  for (const bl of GRASS_BLADES) {
    ctx.strokeStyle = bl.light ? 'rgba(140,230,160,0.26)' : 'rgba(20,90,40,0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bl.x, bl.y);
    ctx.lineTo(bl.x + bl.lean, bl.y - bl.h);
    ctx.stroke();
  }
  // Worn patches at the centre and penalty spots.
  for (const [wx, wy] of [[CENTER_X, CENTER_Y], [PITCH.left + 108, CENTER_Y], [PITCH.right - 108, CENTER_Y]]) {
    const worn = ctx.createRadialGradient(wx, wy, 3, wx, wy, 46);
    worn.addColorStop(0, 'rgba(150,130,70,0.22)');
    worn.addColorStop(1, 'rgba(150,130,70,0)');
    ctx.fillStyle = worn;
    ctx.fillRect(wx - 46, wy - 46, 92, 92);
  }
  const sheen = ctx.createLinearGradient(PITCH.left, PITCH.top, PITCH.right, PITCH.bottom);
  sheen.addColorStop(0, 'rgba(255,255,230,0.07)');
  sheen.addColorStop(0.5, 'rgba(255,255,230,0)');
  sheen.addColorStop(1, 'rgba(0,40,20,0.09)');
  ctx.fillStyle = sheen;
  ctx.fillRect(PITCH.left, PITCH.top, w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pools = [
    [PITCH.left + 70, PITCH.top + 56], [PITCH.right - 70, PITCH.top + 56],
    [PITCH.left + 70, PITCH.bottom - 56], [PITCH.right - 70, PITCH.bottom - 56],
  ];
  for (const [px, py] of pools) {
    const rg = ctx.createRadialGradient(px, py, 8, px, py, 250);
    rg.addColorStop(0, 'rgba(255,250,210,0.15)');
    rg.addColorStop(1, 'rgba(255,250,210,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(px - 250, py - 250, 500, 500);
  }
  ctx.restore();
  // Line markings with a soft floodlit glow under the paint.
  const drawLines = (style, width) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.strokeRect(PITCH.left, PITCH.top, w, h);
    ctx.beginPath();
    ctx.moveTo(CENTER_X, PITCH.top);
    ctx.lineTo(CENTER_X, PITCH.bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 64, 0, Math.PI * 2);
    ctx.stroke();
    const boxW = 152;
    const boxH = 264;
    const smallW = 62;
    const smallH = 152;
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.left : PITCH.right;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(side === 0 ? gx : gx - boxW, CENTER_Y - boxH / 2, boxW, boxH);
      ctx.strokeRect(side === 0 ? gx : gx - smallW, CENTER_Y - smallH / 2, smallW, smallH);
      ctx.beginPath();
      ctx.arc(gx + dir * 108, CENTER_Y, 52, side === 0 ? -0.95 : Math.PI - 0.95, side === 0 ? 0.95 : Math.PI + 0.95);
      ctx.stroke();
    }
    const corners = [
      [PITCH.left, PITCH.top, 0], [PITCH.right, PITCH.top, Math.PI / 2],
      [PITCH.right, PITCH.bottom, Math.PI], [PITCH.left, PITCH.bottom, -Math.PI / 2],
    ];
    for (const [cx, cy, start] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 15, start, start + Math.PI / 2);
      ctx.stroke();
    }
  };
  drawLines('rgba(255,255,255,0.16)', 7);
  drawLines('rgba(255,255,255,0.95)', 3);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(CENTER_X, CENTER_Y, 4, 0, Math.PI * 2);
  ctx.arc(PITCH.left + 108, CENTER_Y, 4, 0, Math.PI * 2);
  ctx.arc(PITCH.right - 108, CENTER_Y, 4, 0, Math.PI * 2);
  ctx.fill();
}

// A goal with a real net box: side nets, a back frame and a mesh
// that bulges and ripples when a shot beats the keeper.
function drawGoalWithRipplingNet(ctx, side, match) {
  const gx = side === 0 ? PITCH.left : PITCH.right;
  const dir = side === 0 ? -1 : 1;
  const nx = gx + dir * GOAL_DEPTH;
  const shake = match ? match.netShake[side] : 0;
  const bulge = shake * 10;
  ctx.fillStyle = `rgba(220,235,255,${0.14 + shake * 0.22})`;
  ctx.fillRect(Math.min(gx, nx), GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP);
  ctx.strokeStyle = 'rgba(230,242,255,0.6)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 5; i++) {
    const x = gx + dir * (GOAL_DEPTH / 5) * i;
    ctx.beginPath();
    ctx.moveTo(x, GOAL_TOP);
    ctx.quadraticCurveTo(x + dir * bulge * (i / 5), CENTER_Y, x, GOAL_BOTTOM);
    ctx.stroke();
  }
  for (let i = 0; i <= 9; i++) {
    const y = GOAL_TOP + ((GOAL_BOTTOM - GOAL_TOP) / 9) * i;
    const wobble = Math.sin(i * 1.7 + shake * 11) * bulge * 0.55;
    ctx.beginPath();
    ctx.moveTo(Math.min(gx, nx), y);
    ctx.quadraticCurveTo((gx + nx) / 2 + dir * bulge, y + wobble, Math.max(gx, nx), y);
    ctx.stroke();
  }
  // Diagonal mesh across the back of the net.
  ctx.strokeStyle = 'rgba(230,242,255,0.35)';
  for (let i = -3; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(nx, GOAL_TOP + i * 22);
    ctx.lineTo(nx - dir * 12, GOAL_TOP + i * 22 + 26);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(nx, GOAL_TOP);
  ctx.lineTo(nx, GOAL_BOTTOM);
  ctx.moveTo(gx, GOAL_TOP);
  ctx.lineTo(nx, GOAL_TOP);
  ctx.moveTo(gx, GOAL_BOTTOM);
  ctx.lineTo(nx, GOAL_BOTTOM);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const py of [GOAL_TOP, GOAL_BOTTOM]) {
    ctx.beginPath();
    ctx.arc(gx, py, POST_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9d4e8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// ------------------------------------------------------------------
// Players: full kits at broadcast scale — striped socks, coloured
// boots, sleeved jerseys with a big number, four hair styles, a
// name-and-rating plate overhead and a stamina bar at the boots.
// ------------------------------------------------------------------
function drawStaminaBar(ctx, p) {
  const w = 36;
  ctx.fillStyle = 'rgba(8,16,10,0.6)';
  ctx.fillRect(p.x - w / 2, p.y + 30, w, 4.5);
  ctx.fillStyle = p.stamina > 0.45 ? '#7bf1d3' : p.stamina > 0.25 ? '#ffe74c' : '#ff6b5e';
  ctx.fillRect(p.x - w / 2, p.y + 30, w * clamp(p.stamina, 0, 1), 4.5);
}

// Nameplates are laid out as a group before any of them is
// painted. Each plate starts above its player's head; whenever
// two plates would overlap, the upper one steps up a rung so
// crowded penalty-box scrambles read as a neat vertical stack
// instead of three labels hiding each other. A thin leader
// line keeps a lifted plate tied to its player.
function layoutNameplates(ctx, match) {
  ctx.font = `800 10px ${FONT}`;
  const rects = new Map();
  for (const p of match.players) {
    const label = `${p.num} ${p.name}`;
    const w = ctx.measureText(label).width + 29;
    // Keep plates inside the touchlines so a keeper's label
    // never slides across the behind-goal boards.
    const x = clamp(p.x - w / 2, PITCH.left - 10, PITCH.right + 10 - w);
    rects.set(p.id, { x, y: p.y - 52, w, h: 15, homeY: p.y - 52 });
  }
  const list = [...rects.values()];
  for (let pass = 0; pass < 48; pass++) {
    let moved = false;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const xOverlap = a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3;
        const yOverlap = a.y < b.y + b.h + 3 && b.y < a.y + a.h + 3;
        if (!xOverlap || !yOverlap) continue;
        const upper = a.y <= b.y ? a : b;
        const lower = upper === a ? b : a;
        upper.y = lower.y - upper.h - 3;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return rects;
}

function drawPlayerNameplateAndRating(ctx, p, match, rect) {
  const label = `${p.num} ${p.name}`;
  const rating = String(p.rating);
  const w = rect.w;
  const x = rect.x;
  const y = rect.y;
  if (rect.homeY - y > 13) {
    ctx.strokeStyle = 'rgba(244,251,255,0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(clamp(p.x, x + 8, x + w - 8), y + 15);
    ctx.lineTo(p.x, p.y - 34);
    ctx.stroke();
  }
  ctx.font = `800 10px ${FONT}`;
  const isControlled = p.id === match.controlledId && match.state !== 'menu';
  ctx.fillStyle = isControlled ? 'rgba(58,48,4,0.88)' : 'rgba(8,12,34,0.78)';
  roundRect(ctx, x, y, w, 15, 4);
  ctx.fill();
  ctx.strokeStyle = isControlled ? '#ffe74c' : TEAMS[p.team].shirt;
  ctx.lineWidth = 1.2;
  roundRect(ctx, x, y, w, 15, 4);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 5, y + 11.5);
  ctx.fillStyle = TEAMS[p.team].shirt;
  ctx.fillRect(x + w - 21, y + 2.5, 18, 10);
  ctx.fillStyle = '#0a1030';
  ctx.font = `900 9px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(rating, x + w - 12, y + 11);
  if (p.yellow) {
    ctx.fillStyle = '#ffe74c';
    ctx.fillRect(x + w + 3, y + 1, 8, 12);
    ctx.strokeStyle = '#8a6d00';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x + w + 3, y + 1, 8, 12);
  }
}

// Paint every plate after the bodies and the ball, so no
// player's torso can cover a neighbour's name. The controlled
// player's chevron rides above their own plate, wherever the
// stacking layout placed it.
function drawAllNameplates(ctx, match, now) {
  const rects = layoutNameplates(ctx, match);
  for (const p of match.players) {
    drawPlayerNameplateAndRating(ctx, p, match, rects.get(p.id));
  }
  const me = match.players[match.controlledId];
  if (me && match.state !== 'menu') {
    const r = rects.get(me.id);
    // When the stacking layout lifted this plate, the leader
    // line already ties it to the player; a chevron on top
    // would only collide with the rung above, so it rests.
    if (r.homeY - r.y > 13) return;
    ctx.fillStyle = '#ffe74c';
    const chevY = r.y - 13 + Math.sin(now * 4.4) * 2.2;
    ctx.beginPath();
    ctx.moveTo(me.x - 8, chevY);
    ctx.lineTo(me.x + 8, chevY);
    ctx.lineTo(me.x, chevY + 9);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHair(ctx, p, hx, hy, r) {
  if (p.hair === 1) {
    // Mohawk strip.
    ctx.fillStyle = '#1c1712';
    ctx.fillRect(hx - 2.2, hy - r - 3.4, 4.4, 7);
    ctx.beginPath();
    ctx.arc(hx, hy - r * 0.45, r * 0.72, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (p.hair === 2) {
    // Long hair falling past the ears.
    ctx.fillStyle = '#3a2415';
    ctx.beginPath();
    ctx.arc(hx, hy - r * 0.3, r * 1.02, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    ctx.fillRect(hx - r - 1, hy - r * 0.4, 4, r * 1.5);
    ctx.fillRect(hx + r - 3, hy - r * 0.4, 4, r * 1.5);
  } else if (p.hair === 3) {
    // Bald shine.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(hx - 2.4, hy - r * 0.55, 3, 1.7, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#26221f';
    ctx.beginPath();
    ctx.arc(hx, hy - r * 0.35, r, Math.PI, Math.PI * 2);
    ctx.fill();
  }
}

// A keeper at full stretch: gloves reaching for the top corner,
// body horizontal, legs trailing — drawn big enough that the
// dive reads across the whole frame.
function drawDivingKeeperFullStretch(ctx, p, team) {
  const dirY = p.diveDirY || 1;
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 22, 32, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(PLAYER_DRAW_SCALE, PLAYER_DRAW_SCALE);
  ctx.rotate(dirY * 1.22);
  ctx.fillStyle = team.keeper;
  roundRect(ctx, -9, -17, 18, 31, 6);
  ctx.fill();
  ctx.fillStyle = team.keeperDark;
  ctx.fillRect(-9, 6, 18, 4);
  ctx.fillRect(-9, -6, 18, 3);
  ctx.fillStyle = '#23233a';
  ctx.font = `900 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(p.num), 0, 4);
  ctx.strokeStyle = team.keeper;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -14);
  ctx.lineTo(-11, -31);
  ctx.moveTo(6, -14);
  ctx.lineTo(11, -31);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-11, -34, 5.2, 0, Math.PI * 2);
  ctx.arc(11, -34, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9fb2cc';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = '#2b2b3d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-4, 14);
  ctx.lineTo(-8, 29);
  ctx.moveTo(4, 14);
  ctx.lineTo(9, 28);
  ctx.stroke();
  ctx.fillStyle = p.boots;
  ctx.beginPath();
  ctx.ellipse(-9, 31, 4.4, 2.6, 0.4, 0, Math.PI * 2);
  ctx.ellipse(10, 30, 4.4, 2.6, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(0, -22, 7.2, 0, Math.PI * 2);
  ctx.fill();
  drawHair(ctx, p, 0, -22, 7.2);
  ctx.restore();
}

// A sliding tackler at full length: leading leg stretched toward
// the ball, trailing leg bent, one arm braced on the turf.
function drawSlidingTacklerFullLength(ctx, p, team) {
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 20, 30, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y + 6);
  ctx.scale(PLAYER_DRAW_SCALE, PLAYER_DRAW_SCALE);
  // Feet first: the body axis points along the slide direction.
  ctx.rotate(Math.atan2(p.slideDirY, p.slideDirX));
  ctx.fillStyle = team.shirt;
  roundRect(ctx, -17, -9, 27, 15, 6);
  ctx.fill();
  ctx.fillStyle = team.shirtDark;
  ctx.fillRect(-17, 2, 27, 3.4);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 10px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(p.num), -4, 2);
  ctx.fillStyle = team.shorts;
  roundRect(ctx, 8, -7, 12, 12, 4);
  ctx.fill();
  ctx.strokeStyle = team.socks;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, -3);
  ctx.lineTo(35, -1);
  ctx.moveTo(18, 4);
  ctx.lineTo(30, 10);
  ctx.stroke();
  ctx.fillStyle = p.boots;
  ctx.beginPath();
  ctx.ellipse(37, -1, 4.6, 2.6, 0, 0, Math.PI * 2);
  ctx.ellipse(31, 11, 4.2, 2.4, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = p.skin;
  ctx.beginPath();
  ctx.moveTo(-14, 4);
  ctx.lineTo(-25, 12);
  ctx.stroke();
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(-20, -8, 7.2, 0, Math.PI * 2);
  ctx.fill();
  drawHair(ctx, p, -20, -8, 7.2);
  ctx.restore();
}

function drawDetailedPlayerKit(ctx, p, match, now) {
  const team = TEAMS[p.team];
  if (p.role === 'GK' && p.diveT > 0.05) {
    drawDivingKeeperFullStretch(ctx, p, team);
    drawStaminaBar(ctx, p);
    return;
  }
  if (p.slideT > 0.05) {
    drawSlidingTacklerFullLength(ctx, p, team);
    drawStaminaBar(ctx, p);
    return;
  }
  const shirt = p.role === 'GK' ? team.keeper : team.shirt;
  const shirtDark = p.role === 'GK' ? team.keeperDark : team.shirtDark;
  const speed = Math.hypot(p.vx, p.vy);
  const runAmount = clamp(speed / 230, 0, 1);
  const stride = Math.sin(p.walk * 2.6) * runAmount * 9;
  const bob = Math.abs(Math.sin(p.walk * 2.6)) * runAmount * 2.4;
  const lean = clamp(p.faceX, -1, 1) * 2.6;
  const celebrating = p.celebrateT > 0;
  const keeperReady = p.role === 'GK' && match.ball.owner !== p.id && Math.abs(match.ball.x - team.goalX) < 360;
  ctx.fillStyle = 'rgba(6,30,16,0.38)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 30, 24, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(PLAYER_DRAW_SCALE, PLAYER_DRAW_SCALE);
  // Legs: thigh, striped sock, coloured boot — two segments so
  // the run cycle bends at the knee.
  const legSwing = celebrating ? 2 : stride;
  for (const sideSign of [-1, 1]) {
    const hipX = sideSign * 4.4;
    const kneeX = hipX + sideSign * legSwing * 0.45;
    const footX = hipX + sideSign * legSwing;
    ctx.strokeStyle = p.skin;
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hipX, 7 - bob);
    ctx.lineTo(kneeX, 14 - bob);
    ctx.stroke();
    ctx.strokeStyle = team.socks;
    ctx.beginPath();
    ctx.moveTo(kneeX, 14 - bob);
    ctx.lineTo(footX, 21 - bob);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(kneeX + (footX - kneeX) * 0.35, 16.5 - bob);
    ctx.lineTo(kneeX + (footX - kneeX) * 0.5, 17.8 - bob);
    ctx.stroke();
    ctx.fillStyle = p.boots;
    ctx.beginPath();
    ctx.ellipse(footX + 1.6, 22.6 - bob, 4.4, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shorts with a side stripe.
  ctx.fillStyle = team.shorts;
  roundRect(ctx, -10.5 + lean * 0.4, 1 - bob, 21, 9.5, 3);
  ctx.fill();
  ctx.fillStyle = shirt;
  ctx.fillRect(-10.5 + lean * 0.4, 3 - bob, 3, 6);
  ctx.fillRect(7.5 + lean * 0.4, 3 - bob, 3, 6);
  // Jersey: sleeved torso, chest band, collar and a big number.
  ctx.fillStyle = shirt;
  roundRect(ctx, -13.5 + lean, -16 - bob, 27, 19, 6);
  ctx.fill();
  ctx.fillStyle = shirtDark;
  ctx.fillRect(-13.5 + lean, -3.4 - bob, 27, 4.6);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillRect(-13.5 + lean, -16 - bob, 27, 3);
  ctx.fillStyle = shirtDark;
  ctx.beginPath();
  ctx.moveTo(-4 + lean, -16 - bob);
  ctx.lineTo(4 + lean, -16 - bob);
  ctx.lineTo(lean, -11.5 - bob);
  ctx.closePath();
  ctx.fill();
  if (p.role === 'GK') {
    ctx.strokeStyle = 'rgba(35,35,58,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-13 + lean, -13 - bob);
    ctx.lineTo(13 + lean, -6 - bob);
    ctx.stroke();
  }
  ctx.fillStyle = p.role === 'GK' ? '#23233a' : '#ffffff';
  ctx.font = `900 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(p.num), lean, -4.6 - bob);
  // Arms: sleeved upper arm, skin forearm, keeper gloves when in
  // goal; thrown skyward in celebration, spread wide when a
  // keeper sets for a shot.
  const armSwing = celebrating ? 0 : stride * 0.55;
  for (const sideSign of [-1, 1]) {
    const shoulderX = sideSign * 12.5 + lean;
    let handX;
    let handY;
    if (celebrating) {
      handX = sideSign * 21;
      handY = -33 - bob;
    } else if (keeperReady) {
      handX = sideSign * 20;
      handY = -8 - bob;
    } else {
      handX = sideSign * 16.5;
      handY = -1 - sideSign * armSwing - bob;
    }
    ctx.strokeStyle = shirt;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulderX, -12 - bob);
    ctx.lineTo((shoulderX + handX) / 2, (-12 + handY) / 2 - bob * 0.4);
    ctx.stroke();
    ctx.strokeStyle = p.skin;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo((shoulderX + handX) / 2, (-12 + handY) / 2 - bob * 0.4);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    if (p.role === 'GK') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(handX, handY, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9fb2cc';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  // Head with hair style and eyes tracking the facing direction.
  const headX = lean * 1.5;
  const headY = -23.5 - bob;
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(headX, headY, 7.8, 0, Math.PI * 2);
  ctx.fill();
  drawHair(ctx, p, headX, headY, 7.8);
  ctx.fillStyle = '#23233a';
  const eyeShift = clamp(p.faceX, -1, 1) * 2.2;
  ctx.beginPath();
  ctx.arc(headX - 2.6 + eyeShift, headY + 0.6, 1.05, 0, Math.PI * 2);
  ctx.arc(headX + 2.6 + eyeShift, headY + 0.6, 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawStaminaBar(ctx, p);
  // Controlled marker: a pulsing ring at the boots. The
  // chevron lives with the nameplates so it always sits clear
  // above the stacked labels.
  if (p.id === match.controlledId && match.state !== 'menu') {
    const pulse = 30 + Math.sin(now * 5) * 2.6;
    ctx.strokeStyle = '#ffe74c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 26, pulse, pulse * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  void now;
}

// The ball with pentagon patches, a fading trail and white speed
// streaks on hard shots; a chipped ball rides above its shadow.
function drawBallWithSpeedStreaks(ctx, match) {
  const b = match.ball;
  const lift = clamp(b.height, 0, 90) * 0.34;
  const ballR = BALL_R * 1.12 * (1 + clamp(b.height, 0, 90) / 240);
  const drawY = b.y - lift;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 420 && b.owner < 0) {
    const ux = b.vx / speed;
    const uy = b.vy / speed;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.lineWidth = i === 0 ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.moveTo(b.x - ux * 12 - uy * i * 5, drawY - uy * 12 + ux * i * 5);
      ctx.lineTo(b.x - ux * (12 + speed * 0.055) - uy * i * 5, drawY - uy * (12 + speed * 0.055) + ux * i * 5);
      ctx.stroke();
    }
  }
  for (const t of b.trail) {
    ctx.fillStyle = `rgba(255,255,255,${(t.life * 1.4).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - lift * 0.6, BALL_R * 0.78, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x + 2 + lift * 0.2, b.y + 9, 10, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  if (b.chipFlight) {
    ctx.strokeStyle = 'rgba(255,231,76,0.65)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + 7);
    ctx.lineTo(b.x, drawY + ballR);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, drawY, ballR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9fb2cc';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = '#23233a';
  for (let i = 0; i < 5; i++) {
    const a = b.angle + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * ballR * 0.52, drawY + Math.sin(a) * ballR * 0.52, ballR * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(b.x, drawY, ballR * 0.27, 0, Math.PI * 2);
  ctx.fill();
}

// A starburst at the gloves the moment a keeper makes a save.
function drawSaveSparkleBurst(ctx, match) {
  const f = match.saveFlash;
  if (!f) return;
  const progress = 1 - f.t / 0.55;
  const radius = 12 + progress * 30;
  ctx.save();
  ctx.globalAlpha = clamp(1 - progress, 0, 1);
  ctx.strokeStyle = '#ffe74c';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + progress * 0.7;
    ctx.beginPath();
    ctx.moveTo(f.x + Math.cos(a) * radius * 0.45, f.y + Math.sin(a) * radius * 0.45);
    ctx.lineTo(f.x + Math.cos(a) * radius, f.y + Math.sin(a) * radius);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(f.x, f.y, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawAim(ctx, match, ui) {
  if (match.state === 'shootout') {
    drawPenaltyAim(ctx, match, ui);
    return;
  }
  if (match.state !== 'play') return;
  const me = match.players[match.controlledId];
  if (!me || match.ball.owner !== me.id) return;
  const dx = ui.aimX - me.x;
  const dy = ui.aimY - me.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const len = clamp(d, 44, 460);
  const charging = match.charge > 0.02;
  ctx.strokeStyle = charging ? 'rgba(255,107,94,0.95)' : 'rgba(255,231,76,0.85)';
  ctx.lineWidth = charging ? 3.6 : 2.6;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(me.x + ux * 30, me.y + uy * 30);
  ctx.lineTo(me.x + ux * len, me.y + uy * len);
  ctx.stroke();
  ctx.setLineDash([]);
  const tipX = me.x + ux * len;
  const tipY = me.y + uy * len;
  ctx.fillStyle = charging ? '#ff6b5e' : '#ffe74c';
  ctx.beginPath();
  ctx.moveTo(tipX + ux * 11, tipY + uy * 11);
  ctx.lineTo(tipX - uy * 6.5, tipY + ux * 6.5);
  ctx.lineTo(tipX + uy * 6.5, tipY - ux * 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = charging ? 'rgba(255,107,94,0.9)' : 'rgba(255,231,76,0.8)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 10 + Math.sin(ui.now * 6) * 1.6, 0, Math.PI * 2);
  ctx.stroke();
  if (charging) {
    ctx.strokeStyle = match.charge > 0.8 ? '#ff6b5e' : '#ffe74c';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.arc(me.x, me.y + 6, 36, -Math.PI / 2, -Math.PI / 2 + match.charge * Math.PI * 2);
    ctx.stroke();
  }
}

// During a shootout the taker's target corner is ringed on the
// goal mouth so the mind-game with the keeper reads clearly.
function drawPenaltyAim(ctx, match, ui) {
  const s = match.shootout;
  if (!s || s.phase !== 'aim' || s.turn !== 0) return;
  const b = match.ball;
  const targetY = clamp(ui.aimY, GOAL_TOP + 4, GOAL_BOTTOM - 4);
  ctx.strokeStyle = 'rgba(255,231,76,0.9)';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(b.x + 14, b.y);
  ctx.lineTo(PITCH.right + 6, targetY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ff6b5e';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(PITCH.right + 4, targetY, 12 + Math.sin(ui.now * 6) * 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(PITCH.right - 6, targetY);
  ctx.lineTo(PITCH.right + 14, targetY);
  ctx.moveTo(PITCH.right + 4, targetY - 10);
  ctx.lineTo(PITCH.right + 4, targetY + 10);
  ctx.stroke();
}

function drawConfetti(ctx, match) {
  for (const c of match.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
}

// ------------------------------------------------------------------
// Screen-space HUD: scoreboard with cup stage, penalty dots,
// momentum meters, the controlled player's card and the live
// commentary line.
// ------------------------------------------------------------------
function statusLabel(match) {
  if (match.state === 'play') return 'LIVE';
  if (match.state === 'countdown') return 'KICK OFF';
  if (match.state === 'goal') return 'GOAL';
  if (match.state === 'shootout') return 'PENALTIES';
  if (match.state === 'restart') {
    if (match.restartKind === 'throwin') return 'THROW-IN';
    if (match.restartKind === 'corner') return 'CORNER';
    if (match.restartKind === 'freekick') return 'FREE KICK';
    return 'GOAL KICK';
  }
  if (match.state === 'fulltime') return 'FULL TIME';
  return 'MENU';
}

function drawPenaltyDots(ctx, match, cx, cy) {
  const s = match.shootout;
  if (!s) return;
  ctx.font = `800 11px ${FONT}`;
  ctx.textAlign = 'center';
  for (let team = 0; team < 2; team++) {
    const startX = team === 0 ? cx - 118 : cx + 30;
    ctx.fillStyle = TEAMS[team].shirt;
    ctx.fillText(teamShort(match, team), startX - 22, cy + 4);
    for (let i = 0; i < 5; i++) {
      const dx = startX + i * 17;
      const result = s.kicks[team][i];
      ctx.beginPath();
      ctx.arc(dx, cy, 6.5, 0, Math.PI * 2);
      if (result === 'goal') {
        ctx.fillStyle = '#3ddc84';
        ctx.fill();
      } else if (result) {
        ctx.fillStyle = '#ff6b5e';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(dx - 3.4, cy - 3.4);
        ctx.lineTo(dx + 3.4, cy + 3.4);
        ctx.moveTo(dx + 3.4, cy - 3.4);
        ctx.lineTo(dx - 3.4, cy + 3.4);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(244,251,255,0.6)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
  }
}

function drawHud(ctx, match, ui) {
  // A solid broadcast header band across the top of the
  // picture. The camera can push LED boards and stand banners
  // up behind the scoreboard; this opaque band keeps every
  // HUD word on clean ground, with nothing scrolling through
  // the title or the score.
  const headerGrad = ctx.createLinearGradient(0, 0, 0, 124);
  headerGrad.addColorStop(0, '#070d2b');
  headerGrad.addColorStop(1, '#0d173f');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, VIEW_W, 124);
  ctx.fillStyle = '#17c3b2';
  ctx.fillRect(0, 122, VIEW_W, 2);
  const bw = 560;
  const bx = CENTER_X - bw / 2;
  ctx.fillStyle = '#0a1233';
  roundRect(ctx, bx, 12, bw, 76, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.6)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, bx, 12, bw, 76, 12);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText(teamName(match, 0), bx + 108, 46);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillText(teamName(match, 1), bx + bw - 108, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText(`${match.score[0]} - ${match.score[1]}`, CENTER_X, 52);
  ctx.font = `700 17px ${FONT}`;
  ctx.fillStyle = match.timeLeft <= 10 && match.state === 'play' ? '#ff6b5e' : '#ffe74c';
  ctx.fillText(match.state === 'shootout' ? `PENS ${match.shootout.score[0]}-${match.shootout.score[1]}` : formatClock(match.timeLeft), CENTER_X, 78);
  ctx.fillStyle = 'rgba(244,251,255,0.85)';
  ctx.font = `700 12px ${FONT}`;
  ctx.fillText(statusLabel(match), bx + 108, 78);
  const stageText = match.mode === 'cup'
    ? `CUP ${CUP_STAGES[match.cupStage].label}`
    : DIFFICULTIES[match.difficulty].name.toUpperCase();
  ctx.fillText(stageText, bx + bw - 108, 78);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4fbff';
  ctx.font = `900 19px ${FONT}`;
  ctx.fillText('NEON ROOFTOP FIVE', 26, 38);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(244,251,255,0.72)';
  ctx.fillText('five-a-side above the city', 26, 58);
  const formation = FORMATIONS[match.formationIdx];
  ctx.fillStyle = '#7bf1d3';
  ctx.font = `700 12px ${FONT}`;
  ctx.fillText(`${match.mode === 'cup' ? 'CUP RUN' : 'FRIENDLY'} · ${formation.name} ${formation.shape}`, 26, 76);
  ctx.textAlign = 'right';
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = 'rgba(244,251,255,0.85)';
  ctx.fillText(ui.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', VIEW_W - 26, 38);
  ctx.fillText(ui.paused ? 'PAUSED' : 'P PAUSE · R RESTART', VIEW_W - 26, 58);
  if (match.state === 'shootout') {
    ctx.fillStyle = '#0a1233';
    roundRect(ctx, CENTER_X - 190, 92, 380, 26, 7);
    ctx.fill();
    drawPenaltyDots(ctx, match, CENTER_X, 105);
  } else if (match.state === 'play' || match.state === 'restart' || match.state === 'countdown' || match.state === 'goal') {
    const mw2 = 196;
    for (let t = 0; t < 2; t++) {
      const mx2 = t === 0 ? bx + 8 : bx + bw - mw2 - 8;
      const surging = match.momentumSurge[t] > 0;
      ctx.fillStyle = '#0a1233';
      roundRect(ctx, mx2 - 4, 92, mw2 + 8, 22, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(mx2, 104, mw2, 6);
      const fillW = surging ? mw2 : mw2 * clamp(match.momentum[t], 0, 1);
      ctx.fillStyle = surging ? '#ffe74c' : TEAMS[t].shirt;
      ctx.fillRect(mx2, 104, fillW, 6);
      ctx.fillStyle = surging ? '#ffe74c' : 'rgba(244,251,255,0.85)';
      ctx.font = `800 9.5px ${FONT}`;
      ctx.textAlign = t === 0 ? 'left' : 'right';
      const label = surging ? 'MOMENTUM SURGE!' : match.momentum[t] >= 0.99 ? 'MOMENTUM READY — E' : 'MOMENTUM';
      ctx.fillText(label, t === 0 ? mx2 : mx2 + mw2, 101);
    }
  }
  // Controlled player's card: who you are, their rating and how
  // much sprint is left in the legs.
  if (match.state === 'play' || match.state === 'restart' || match.state === 'countdown' || match.state === 'shootout') {
    const me = match.players[match.controlledId];
    if (me) {
      ctx.fillStyle = 'rgba(8,12,34,0.84)';
      roundRect(ctx, 16, VIEW_H - 122, 238, 66, 10);
      ctx.fill();
      ctx.strokeStyle = '#ffe74c';
      ctx.lineWidth = 1.4;
      roundRect(ctx, 16, VIEW_H - 122, 238, 66, 10);
      ctx.stroke();
      ctx.fillStyle = TEAMS[me.team].shirt;
      ctx.beginPath();
      ctx.arc(44, VIEW_H - 89, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0a1030';
      ctx.font = `900 17px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(me.num), 44, VIEW_H - 83);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 16px ${FONT}`;
      ctx.fillText(me.name, 70, VIEW_H - 96);
      ctx.fillStyle = 'rgba(244,251,255,0.8)';
      ctx.font = `700 11.5px ${FONT}`;
      ctx.fillText(`${me.role} · RATING ${me.rating}${me.yellow ? ' · YELLOW CARD' : ''}`, 70, VIEW_H - 80);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(70, VIEW_H - 72, 168, 7);
      ctx.fillStyle = me.stamina > 0.45 ? '#7bf1d3' : me.stamina > 0.25 ? '#ffe74c' : '#ff6b5e';
      ctx.fillRect(70, VIEW_H - 72, 168 * clamp(me.stamina, 0, 1), 7);
      ctx.fillStyle = 'rgba(244,251,255,0.75)';
      ctx.font = `700 9.5px ${FONT}`;
      ctx.fillText('STAMINA', 70, VIEW_H - 60);
    }
  }
  if (match.state !== 'menu' && match.state !== 'fulltime' && match.commentaryT > 0) {
    ctx.fillStyle = 'rgba(8,12,34,0.78)';
    roundRect(ctx, CENTER_X - 330, VIEW_H - 66, 660, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe74c';
    ctx.font = `700 14.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(match.commentary, CENTER_X, VIEW_H - 46);
  }
  if (match.charge > 0.01 && (match.state === 'play' || match.state === 'shootout')) {
    const mw = 300;
    const mx = CENTER_X - mw / 2;
    ctx.fillStyle = 'rgba(8,12,34,0.85)';
    roundRect(ctx, mx - 10, 596, mw + 20, 40, 9);
    ctx.fill();
    const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    grad.addColorStop(0, '#7bf1d3');
    grad.addColorStop(0.6, '#ffe74c');
    grad.addColorStop(1, '#ff6b5e');
    ctx.fillStyle = grad;
    ctx.fillRect(mx, 612, mw * match.charge, 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx, 612, mw, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`SHOT POWER ${Math.round(match.charge * 100)}%`, CENTER_X, 608);
  }
  ctx.fillStyle = 'rgba(8,12,34,0.72)';
  ctx.fillRect(0, VIEW_H - 30, VIEW_W, 30);
  ctx.fillStyle = 'rgba(244,251,255,0.88)';
  ctx.font = `600 12.5px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('WASD move · Mouse aim · Hold Click/Space shoot · X pass · Z through ball · V chip · E momentum · Shift sprint · C slide tackle · Q switch · P pause · R restart · M mute', CENTER_X, VIEW_H - 10);
}

function drawCountdown(ctx, match) {
  if (match.state !== 'countdown') return;
  ctx.fillStyle = 'rgba(8,12,34,0.45)';
  ctx.fillRect(0, 300, VIEW_W, 120);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 54px ${FONT}`;
  ctx.fillText(match.stateT > 0.45 ? 'GET READY' : 'PLAY!', CENTER_X, 362);
  if (match.mode === 'cup') {
    ctx.fillStyle = '#f4fbff';
    ctx.font = `800 19px ${FONT}`;
    ctx.fillText(`CUP ${CUP_STAGES[match.cupStage].label} — ROOFTOP vs ${teamName(match, 1)}`, CENTER_X, 394);
  }
}

function drawGoalOverlay(ctx, match) {
  if (match.state !== 'goal') return;
  const team = TEAMS[match.lastGoalTeam];
  ctx.fillStyle = '#08122e';
  roundRect(ctx, CENTER_X - 320, 140, 640, 118, 16);
  ctx.fill();
  ctx.strokeStyle = team.shirt;
  ctx.lineWidth = 2;
  roundRect(ctx, CENTER_X - 320, 140, 640, 118, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.shadowColor = team.shirt;
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 62px ${FONT}`;
  ctx.fillText('GOAL!', CENTER_X, 200);
  ctx.shadowBlur = 0;
  const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
  ctx.fillStyle = team.shirt;
  ctx.font = `800 21px ${FONT}`;
  ctx.fillText(scorer ? `${scorer.name} scores for ${teamName(match, match.lastGoalTeam)}!` : `${teamName(match, match.lastGoalTeam)} SCORE`, CENTER_X, 228);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText(`${teamName(match, 0)} ${match.score[0]} — ${match.score[1]} ${teamName(match, 1)}`, CENTER_X, 250);
}

function drawShootoutOverlay(ctx, match) {
  if (match.state !== 'shootout' || !match.shootout) return;
  const s = match.shootout;
  ctx.fillStyle = 'rgba(8,12,34,0.9)';
  roundRect(ctx, CENTER_X - 330, 140, 660, 86, 14);
  ctx.fill();
  ctx.strokeStyle = '#ffe74c';
  ctx.lineWidth = 1.6;
  roundRect(ctx, CENTER_X - 330, 140, 660, 86, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 30px ${FONT}`;
  const suddenDeath = s.kicks[0].length >= 5 && s.kicks[1].length >= 5;
  ctx.fillText(suddenDeath ? 'SUDDEN DEATH PENALTIES' : 'PENALTY SHOOTOUT', CENTER_X, 174);
  ctx.fillStyle = '#ffe74c';
  ctx.font = `800 16px ${FONT}`;
  let line = '';
  if (s.phase === 'aim' && s.turn === 0) line = 'Aim with the mouse, hold to charge, release to strike!';
  else if (s.phase === 'aim') line = 'You are in goal — press W/S to pick your dive side!';
  else if (s.lastResult === 'goal') line = 'Scored!';
  else if (s.lastResult === 'saved') line = 'Saved!';
  else if (s.lastResult === 'miss') line = 'Missed!';
  ctx.fillText(line, CENTER_X, 202);
}

// ------------------------------------------------------------------
// Menu: both squads with ratings, the Cup Run ladder, formation
// picker, match length and difficulty.
// ------------------------------------------------------------------
function drawButton(ctx, r, label, selected, hover) {
  ctx.fillStyle = selected ? '#17c3b2' : hover ? '#3c5096' : '#10183a';
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.fill();
  ctx.strokeStyle = selected ? '#7bf1d3' : 'rgba(160,190,255,0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.stroke();
  ctx.fillStyle = selected ? '#06231f' : '#f4fbff';
  ctx.font = `800 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 5.5);
}

function drawSquadRatingsCard(ctx, team, displayName, displayShort, subLabel, x, formationIdx = 0) {
  const t = TEAMS[team];
  ctx.fillStyle = '#0a1233';
  roundRect(ctx, x, 156, 300, 198, 14);
  ctx.fill();
  ctx.strokeStyle = t.shirt;
  ctx.lineWidth = 2;
  roundRect(ctx, x, 156, 300, 198, 14);
  ctx.stroke();
  // Shield badge.
  const bx = x + 42;
  ctx.fillStyle = t.shirt;
  ctx.beginPath();
  ctx.moveTo(bx - 22, 172);
  ctx.lineTo(bx + 22, 172);
  ctx.lineTo(bx + 22, 198);
  ctx.quadraticCurveTo(bx + 22, 216, bx, 224);
  ctx.quadraticCurveTo(bx - 22, 216, bx - 22, 198);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = t.shirtDark;
  ctx.fillRect(bx - 22, 188, 44, 7);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(displayShort, bx, 186);
  ctx.textAlign = 'left';
  ctx.fillStyle = t.shirt;
  ctx.font = `900 21px ${FONT}`;
  ctx.fillText(displayName, x + 78, 192);
  ctx.fillStyle = 'rgba(244,251,255,0.78)';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText(subLabel, x + 78, 212);
  // Five squad rows: number chip, name, rating bar and value.
  SQUADS[team].forEach((s, i) => {
    const ry = 238 + i * 22;
    ctx.fillStyle = t.shirt;
    roundRect(ctx, x + 16, ry - 11, 26, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#0a1030';
    ctx.font = `900 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(FORMATIONS[formationIdx].slots[i].num), x + 29, ry + 1.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4fbff';
    ctx.font = `800 13.5px ${FONT}`;
    ctx.fillText(s.name, x + 52, ry + 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(x + 140, ry - 5, 92, 7);
    ctx.fillStyle = t.shirt;
    ctx.fillRect(x + 140, ry - 5, 92 * ((s.rating - 70) / 25), 7);
    ctx.fillStyle = '#ffe74c';
    ctx.font = `900 13.5px ${FONT}`;
    ctx.fillText(String(s.rating), x + 242, ry + 1.5);
    ctx.fillStyle = 'rgba(244,251,255,0.65)';
    ctx.font = `700 10.5px ${FONT}`;
    ctx.fillText(FORMATIONS[formationIdx].slots[i].role, x + 268, ry + 1.5);
  });
}

// The Cup Run ladder: quarter-final, semi-final and the final
// against AURORA FC, with the current round lit up.
function drawCupLadder(ctx, ui) {
  const y = 368;
  ctx.fillStyle = '#0a1233';
  roundRect(ctx, CENTER_X - 380, y, 760, 56, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,231,76,0.5)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, CENTER_X - 380, y, 760, 56, 12);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `800 11px ${FONT}`;
  ctx.fillText('CUP RUN LADDER — WIN TO ADVANCE · DRAWS GO TO PENALTIES', CENTER_X, y + 16);
  CUP_STAGES.forEach((stage, i) => {
    const bx = CENTER_X - 330 + i * 230;
    const current = ui.modeIdx === 1 && ui.cupStage === i;
    const done = ui.modeIdx === 1 && ui.cupStage > i;
    ctx.fillStyle = current ? '#ffe74c' : done ? '#1d5c4d' : 'rgba(255,255,255,0.1)';
    roundRect(ctx, bx, y + 22, 200, 26, 7);
    ctx.fill();
    ctx.fillStyle = current ? '#3a2f04' : '#f4fbff';
    ctx.font = `900 12.5px ${FONT}`;
    ctx.fillText(`${done ? '✓ ' : ''}${stage.label} · ${stage.oppName}`, bx + 100, y + 39.5);
    if (i < 2) {
      ctx.fillStyle = '#7bf1d3';
      ctx.font = `900 17px ${FONT}`;
      ctx.fillText('›', bx + 215, y + 41);
    }
  });
}

function drawMenu(ctx, match, ui) {
  // The live pitch behind the menu is dimmed hard and every
  // menu surface is opaque, so no banner, LED word or player
  // label from the backdrop can bleed through the panels.
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, 'rgba(4,7,24,0.9)');
  g.addColorStop(0.5, 'rgba(4,7,24,0.84)');
  g.addColorStop(1, 'rgba(4,7,24,0.94)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Title band: a clean opaque strip carrying the game name
  // and its tagline, clear of the stadium art behind it.
  const titleGrad = ctx.createLinearGradient(0, 34, 0, 150);
  titleGrad.addColorStop(0, '#0a1233');
  titleGrad.addColorStop(1, '#0d1a45');
  ctx.fillStyle = titleGrad;
  roundRect(ctx, CENTER_X - 460, 34, 920, 112, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, CENTER_X - 460, 34, 920, 112, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.shadowColor = '#17c3b2';
  ctx.shadowBlur = 28;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 56px ${FONT}`;
  ctx.fillText('NEON ROOFTOP FIVE', CENTER_X, 104);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#7bf1d3';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillText('Five-a-side soccer on a rooftop pitch — chase the cup under the floodlights', CENTER_X, 134);
  const oppStage = CUP_STAGES[ui.cupStage];
  drawSquadRatingsCard(ctx, 0, TEAMS[0].name, TEAMS[0].short, `You · ${FORMATIONS[ui.formationIdx].name} ${FORMATIONS[ui.formationIdx].shape}`, 56, ui.formationIdx);
  drawSquadRatingsCard(
    ctx, 1,
    ui.modeIdx === 1 ? oppStage.oppName : TEAMS[1].name,
    ui.modeIdx === 1 ? oppStage.oppShort : TEAMS[1].short,
    ui.modeIdx === 1 ? `CPU · Cup ${oppStage.label}` : 'CPU · attacks left',
    VIEW_W - 356,
  );
  // Centre card: controls and the feature list.
  ctx.fillStyle = '#0a1233';
  roundRect(ctx, 376, 156, 528, 198, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.5)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, 376, 156, 528, 198, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `800 17px ${FONT}`;
  ctx.fillText('HOW TO PLAY', CENTER_X, 182);
  ctx.fillStyle = '#f4fbff';
  ctx.font = `600 14.5px ${FONT}`;
  const lines = [
    'Move with WASD or arrows. Aim with the mouse.',
    'Hold Click or Space to charge a shot, release to strike.',
    'X passes · Z through ball · V chips the keeper.',
    'Fill MOMENTUM, then E unleashes a surge of pace.',
    'Shift sprints · C slide-tackles (mind the fouls!) · Q switches.',
    'Cup Run: QF → SF → Final. Draws go to penalties!',
    'Pick a formation, then beat the CPU under the lights.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, CENTER_X, 208 + i * 21));
  drawCupLadder(ctx, ui);
  // Option rows.
  ctx.fillStyle = '#f4fbff';
  ctx.font = `800 13px ${FONT}`;
  ctx.fillText('MODE', 405, 452);
  ctx.fillText('MATCH LENGTH', 775, 452);
  MENU_LAYOUT.modeBtns.forEach((b, i) => drawButton(ctx, b, b.value, ui.modeIdx === i, ui.hover === `mode:${i}`));
  MENU_LAYOUT.durationBtns.forEach((b, i) => drawButton(ctx, b, `${b.value} SEC`, ui.durationIdx === i, ui.hover === `duration:${i}`));
  ctx.fillText('FORMATION', 485, 518);
  ctx.fillText('DIFFICULTY', 935, 518);
  MENU_LAYOUT.formationBtns.forEach((b, i) => {
    drawButton(ctx, b, `${b.value} ${FORMATIONS[i].shape}`, ui.formationIdx === i, ui.hover === `formation:${i}`);
  });
  MENU_LAYOUT.difficultyBtns.forEach((b, i) => {
    // In Cup Run the round sets the strength, so the lit button
    // follows the stage instead of the player's pick.
    const selected = ui.modeIdx === 1 ? i === CUP_STAGES[ui.cupStage].difficulty : ui.difficultyIdx === i;
    drawButton(ctx, b, b.value.toUpperCase(), selected, ui.hover === `difficulty:${i}`);
  });
  const s = MENU_LAYOUT.startBtn;
  ctx.fillStyle = ui.hover === 'start' ? '#2ee6c8' : '#17c3b2';
  roundRect(ctx, s.x, s.y, s.w, s.h, 12);
  ctx.fill();
  ctx.fillStyle = '#06231f';
  ctx.font = `900 23px ${FONT}`;
  ctx.fillText(ui.modeIdx === 1 ? `START ${CUP_STAGES[ui.cupStage].label}` : 'START MATCH', s.x + s.w / 2, s.y + 36);
  ctx.fillStyle = 'rgba(244,251,255,0.78)';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText('or press Enter', CENTER_X, 656);
  ctx.fillStyle = 'rgba(8,12,34,0.72)';
  ctx.fillRect(0, VIEW_H - 30, VIEW_W, 30);
  ctx.fillStyle = 'rgba(244,251,255,0.88)';
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillText('WASD move · Mouse aim · Hold Click/Space shoot · X pass · Z through ball · V chip · E momentum · Shift sprint · C slide tackle · Q switch · P pause · R restart · M mute', CENTER_X, VIEW_H - 10);
  void match;
}

// A little gold trophy for the champions' screen.
function drawTrophy(ctx, cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(-20, -22);
  ctx.lineTo(20, -22);
  ctx.lineTo(16, 2);
  ctx.quadraticCurveTo(14, 14, 0, 15);
  ctx.quadraticCurveTo(-14, 14, -16, 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d9a400';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-22, -12, 8, Math.PI * 0.4, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(22, -12, 8, -Math.PI * 0.5, Math.PI * 0.6);
  ctx.stroke();
  ctx.fillStyle = '#d9a400';
  ctx.fillRect(-3, 15, 6, 9);
  ctx.fillRect(-12, 24, 24, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(-14, -19, 6, 24);
  ctx.restore();
}

function fulltimeVerdict(match) {
  const winner = matchWinner(match);
  if (match.mode === 'cup') {
    if (isCupChampion(match)) return 'CUP CHAMPIONS — THE TROPHY IS YOURS!';
    if (winner === 0) return `ROOFTOP ADVANCE TO THE ${CUP_STAGES[match.cupStage + 1].label}!`;
    return `THE CUP RUN ENDS IN THE ${CUP_STAGES[match.cupStage].label}`;
  }
  if (winner === 0) return 'ROOFTOP WIN THE NIGHT!';
  if (winner === 1) return `${teamName(match, 1)} TAKE THE ROOFTOP`;
  return 'HONOURS EVEN ON THE ROOFTOP';
}

function fulltimeButtonLabel(match) {
  if (match.mode === 'cup') {
    if (isCupChampion(match)) return 'NEW CUP RUN';
    if (nextCupStage(match) >= 0) return `NEXT: ${CUP_STAGES[match.cupStage + 1].label} ▸`;
    return `RETRY ${CUP_STAGES[match.cupStage].label}`;
  }
  return 'PLAY AGAIN';
}

function drawFulltime(ctx, match, ui) {
  ctx.fillStyle = 'rgba(4,7,24,0.86)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const pw = 820;
  const px = CENTER_X - pw / 2;
  ctx.fillStyle = '#0a1233';
  roundRect(ctx, px, 104, pw, 442, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,231,76,0.65)';
  ctx.lineWidth = 2;
  roundRect(ctx, px, 104, pw, 442, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 42px ${FONT}`;
  ctx.fillText(isCupChampion(match) ? 'CUP CHAMPIONS!' : 'FULL TIME', CENTER_X, 160);
  if (isCupChampion(match)) {
    drawTrophy(ctx, CENTER_X - 250, 140, 1.15);
    drawTrophy(ctx, CENTER_X + 250, 140, 1.15);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 60px ${FONT}`;
  ctx.fillText(`${match.score[0]} — ${match.score[1]}`, CENTER_X, 222);
  ctx.font = `800 21px ${FONT}`;
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.fillText(teamName(match, 0), CENTER_X - 225, 222);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillText(teamName(match, 1), CENTER_X + 225, 222);
  ctx.fillStyle = '#7bf1d3';
  ctx.font = `800 21px ${FONT}`;
  ctx.fillText(fulltimeVerdict(match), CENTER_X, 258);
  let y = 284;
  if (match.shootout) {
    // A final settled from the spot says so in a gold banner,
    // so a level scoreline still reads as a decisive win.
    const pensWinner = match.shootout.score[0] > match.shootout.score[1] ? 0 : 1;
    ctx.fillStyle = '#3a2f04';
    roundRect(ctx, CENTER_X - 300, y - 18, 600, 40, 10);
    ctx.fill();
    ctx.strokeStyle = '#ffe74c';
    ctx.lineWidth = 1.4;
    roundRect(ctx, CENTER_X - 300, y - 18, 600, 40, 10);
    ctx.stroke();
    ctx.fillStyle = '#ffe74c';
    ctx.font = `900 19px ${FONT}`;
    ctx.fillText(`${teamName(match, pensWinner)} WIN THE SHOOTOUT ${match.shootout.score[pensWinner]} — ${match.shootout.score[1 - pensWinner]} ON PENALTIES`, CENTER_X, y + 8);
    drawPenaltyDots(ctx, match, CENTER_X, y + 38);
    y += 58;
  }
  ctx.font = `700 14px ${FONT}`;
  if (match.scorers.length > 0) {
    const timeline = match.scorers
      .map((s) => `${teamShort(match, s.team)} ${s.name || `#${s.num}`} ${Math.floor(s.clock / 60)}:${String(s.clock % 60).padStart(2, '0')}`)
      .join('   ·   ');
    ctx.fillStyle = 'rgba(244,251,255,0.92)';
    ctx.fillText(timeline, CENTER_X, y);
  } else {
    ctx.fillStyle = 'rgba(244,251,255,0.6)';
    ctx.fillText('No goals — the keepers owned the night', CENTER_X, y);
  }
  const poss = possessionPct(match);
  const rows = [
    ['Shots', match.shots[0], match.shots[1]],
    ['On target', match.shotsOnTarget[0], match.shotsOnTarget[1]],
    ['Possession', `${poss[0]}%`, `${poss[1]}%`],
    ['Keeper saves', match.saves[0], match.saves[1]],
    ['Tackles won', match.tacklesWon[0], match.tacklesWon[1]],
    ['Fouls', match.fouls[0], match.fouls[1]],
    ['Corners', match.corners[0], match.corners[1]],
  ];
  ctx.font = `700 16px ${FONT}`;
  rows.forEach((row, i) => {
    const ry = y + 28 + i * 22;
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillText(String(row[1]), CENTER_X - 160, ry);
    ctx.fillStyle = '#f4fbff';
    ctx.fillText(row[0], CENTER_X, ry);
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillText(String(row[2]), CENTER_X + 160, ry);
  });
  const pom = playerOfMatch(match);
  if (pom) {
    ctx.fillStyle = '#ffe74c';
    ctx.font = `800 16.5px ${FONT}`;
    ctx.fillText(`★ Player of the match: ${pom.name} (${teamName(match, pom.team)} #${pom.num} · rating ${pom.rating}) — ${pom.goals} goals · ${pom.savesMade} saves · ${pom.tacklesWon} tackles`, CENTER_X, y + 28 + rows.length * 22 + 6);
  }
  ctx.fillStyle = ui.hover === 'again' ? '#2ee6c8' : '#17c3b2';
  roundRect(ctx, AGAIN_BTN.x, AGAIN_BTN.y, AGAIN_BTN.w, AGAIN_BTN.h, 12);
  ctx.fill();
  ctx.fillStyle = '#06231f';
  ctx.font = `900 21px ${FONT}`;
  ctx.fillText(fulltimeButtonLabel(match), AGAIN_BTN.x + AGAIN_BTN.w / 2, AGAIN_BTN.y + 35);
  ctx.fillStyle = 'rgba(244,251,255,0.7)';
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillText('or press Enter / R', CENTER_X, AGAIN_BTN.y + AGAIN_BTN.h + 22);
  ctx.fillStyle = '#070d2b';
  ctx.fillRect(0, VIEW_H - 30, VIEW_W, 30);
  ctx.fillStyle = 'rgba(244,251,255,0.88)';
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillText('WASD move · Mouse aim · Hold Click/Space shoot · X pass · Z through ball · V chip · E momentum · Shift sprint · C slide tackle · Q switch · P pause · R restart · M mute', CENTER_X, VIEW_H - 10);
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(5,8,28,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 56px ${FONT}`;
  ctx.fillText('PAUSED', CENTER_X, 340);
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = '#7bf1d3';
  ctx.fillText('Press P or Escape to resume · R to restart', CENTER_X, 384);
}

export function drawScene(ctx, match, ui) {
  drawSky(ctx, ui.now);
  drawSkyline(ctx);
  ctx.save();
  applyCameraTransform(ctx, match, ui);
  drawStadiumDeck(ctx, match, ui.now);
  drawPitch(ctx);
  drawVariedLedAdBoards(ctx, match, ui.now);
  drawFloodlightTowersAndCones(ctx);
  drawGoalWithRipplingNet(ctx, 0, match);
  drawGoalWithRipplingNet(ctx, 1, match);
  drawAim(ctx, match, ui);
  const sorted = match.players.slice().sort((a, b) => a.y - b.y);
  for (const p of sorted) drawDetailedPlayerKit(ctx, p, match, ui.now);
  drawBallWithSpeedStreaks(ctx, match);
  drawAllNameplates(ctx, match, ui.now);
  drawSaveSparkleBurst(ctx, match);
  drawConfetti(ctx, match);
  ctx.restore();
  // The menu and the full-time panel each carry their own
  // title, score and controls line, so the match HUD stays
  // out of their way instead of ghosting behind them.
  if (match.state !== 'menu' && match.state !== 'fulltime') drawHud(ctx, match, ui);
  drawCountdown(ctx, match);
  drawGoalOverlay(ctx, match);
  drawShootoutOverlay(ctx, match);
  if (match.state === 'menu') drawMenu(ctx, match, ui);
  if (match.state === 'fulltime') drawFulltime(ctx, match, ui);
  if (ui.paused && match.state !== 'menu') drawPause(ctx);
}
