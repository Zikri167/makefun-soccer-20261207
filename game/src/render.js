// Neon Rooftop Five — every pixel of the rooftop stadium is drawn
// here with plain canvas shapes: aurora sky, lit skyline, a bobbing
// crowd ribbon, the striped pitch, netted goals, animated players,
// the scoreboard and the menu, goal and full-time screens.

import {
  VIEW_W, VIEW_H, PITCH, CENTER_X, CENTER_Y, GOAL_TOP, GOAL_BOTTOM,
  GOAL_DEPTH, POST_R, BALL_R, PLAYER_R, TEAMS, DURATIONS, DIFFICULTIES,
  clamp, formatClock,
} from './config.js';
import { possessionPct, playerOfMatch } from './world.js';

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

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
const CROWD = [];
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
  const crowdColors = ['#ffd23f', '#17c3b2', '#ff6b5e', '#f4fbff', '#b388ff', '#7bf1d3'];
  for (let i = 0; i < 260; i++) {
    CROWD.push({
      x: 52 + r() * (VIEW_W - 104),
      y: 126 + r() * 30,
      c: crowdColors[Math.floor(r() * crowdColors.length)],
      ph: r() * 6.28,
    });
  }
}

export const MENU_LAYOUT = {
  durationBtns: DURATIONS.map((d, i) => ({ x: 430 + i * 150, y: 466, w: 132, h: 44, value: d, index: i })),
  difficultyBtns: DIFFICULTIES.map((d, i) => ({ x: 430 + i * 150, y: 540, w: 132, h: 44, value: d.name, index: i })),
  startBtn: { x: 490, y: 600, w: 300, h: 56 },
};

export const AGAIN_BTN = { x: 490, y: 560, w: 300, h: 54 };

function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function menuHit(x, y) {
  for (const b of MENU_LAYOUT.durationBtns) if (inRect(x, y, b)) return `duration:${b.index}`;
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

function drawSky(ctx, now) {
  const g = ctx.createLinearGradient(0, 0, 0, 190);
  g.addColorStop(0, '#05081c');
  g.addColorStop(0.55, '#101a3f');
  g.addColorStop(1, '#2a1b4d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Stars with a gentle twinkle.
  for (const s of STARS) {
    const a = 0.45 + 0.4 * Math.sin(now * 1.7 + s.tw);
    ctx.fillStyle = `rgba(230,240,255,${a.toFixed(3)})`;
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
  // Moon with a soft halo, parked clear of the corner HUD text.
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
  // Aurora ribbons drifting over the skyline.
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

// Floodlight towers at the four corners throw visible cones of
// light across the grass, and LED boards ring the pitch with the
// two team names scrolling past.
function drawFloodlightsAndBoards(ctx, now) {
  const towers = [
    [64, 132], [VIEW_W - 64, 132], [64, 652], [VIEW_W - 64, 652],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [tx, ty] of towers) {
    const aimX = tx < CENTER_X ? PITCH.left + 150 : PITCH.right - 150;
    const aimY = ty < CENTER_Y ? PITCH.top + 90 : PITCH.bottom - 90;
    const cone = ctx.createRadialGradient(tx, ty, 4, aimX, aimY, 330);
    cone.addColorStop(0, 'rgba(255,252,215,0.20)');
    cone.addColorStop(1, 'rgba(255,252,215,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(aimX - 130, aimY + (ty < CENTER_Y ? 120 : -120));
    ctx.lineTo(aimX + 130, aimY + (ty < CENTER_Y ? 120 : -120));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  for (const [tx, ty] of towers) {
    ctx.strokeStyle = '#39406e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tx, ty + 16);
    ctx.lineTo(tx, ty - 8);
    ctx.stroke();
    ctx.fillStyle = '#fffbe8';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(tx + i * 9, ty - 12, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const glow = ctx.createRadialGradient(tx, ty - 12, 2, tx, ty - 12, 30);
    glow.addColorStop(0, 'rgba(255,250,200,0.5)');
    glow.addColorStop(1, 'rgba(255,250,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(tx - 30, ty - 42, 60, 60);
  }
  // LED boards along both touchlines and behind the goals.
  const scroll = Math.floor(now * 30) % 360;
  const boardText = 'ROOFTOP  •  NEON ROOFTOP FIVE  •  SKYLINE  •  ';
  ctx.font = `900 15px ${FONT}`;
  for (const by of [PITCH.top - 26, PITCH.bottom + 8]) {
    ctx.fillStyle = '#0a1030';
    ctx.fillRect(PITCH.left - 8, by, PITCH.right - PITCH.left + 16, 20);
    ctx.strokeStyle = 'rgba(123,241,211,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(PITCH.left - 8, by, PITCH.right - PITCH.left + 16, 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(PITCH.left - 8, by, PITCH.right - PITCH.left + 16, 20);
    ctx.clip();
    ctx.textAlign = 'left';
    for (let x = PITCH.left - scroll; x < PITCH.right; x += 360) {
      ctx.fillStyle = '#17c3b2';
      ctx.fillText(boardText, x, by + 15);
      ctx.fillStyle = 'rgba(255,107,94,0.35)';
      ctx.fillText(boardText, x + 1.5, by + 15);
    }
    ctx.restore();
  }
  for (const gx of [PITCH.left - 62, PITCH.right + 30]) {
    ctx.fillStyle = '#0a1030';
    ctx.fillRect(gx, CENTER_Y - 70, 32, 140);
    ctx.strokeStyle = 'rgba(255,231,76,0.45)';
    ctx.strokeRect(gx, CENTER_Y - 70, 32, 140);
    ctx.save();
    ctx.translate(gx + 21, CENTER_Y);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#ffe74c';
    ctx.font = `900 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(gx < CENTER_X ? 'ROOFTOP' : 'SKYLINE', 0, 0);
    ctx.restore();
  }
}

function drawRooftop(ctx, now) {
  // The deck the pitch sits on, with a neon trim around its edge.
  const deck = ctx.createLinearGradient(0, 112, 0, VIEW_H);
  deck.addColorStop(0, '#232946');
  deck.addColorStop(1, '#141830');
  ctx.fillStyle = deck;
  roundRect(ctx, 36, 112, VIEW_W - 72, 572, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, 36, 112, VIEW_W - 72, 572, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,107,94,0.35)';
  roundRect(ctx, 42, 118, VIEW_W - 84, 560, 14);
  ctx.stroke();
  // Crowd ribbon: hundreds of bobbing dots along the far touchline.
  for (const c of CROWD) {
    const bob = Math.sin(now * 3.1 + c.ph) * 1.8;
    ctx.fillStyle = c.c;
    ctx.beginPath();
    ctx.arc(c.x, c.y + bob, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(244,251,255,0.75)';
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('ROOFTOP FANS', CENTER_X, 122);
}

function drawPitch(ctx) {
  const w = PITCH.right - PITCH.left;
  const h = PITCH.bottom - PITCH.top;
  // Mow stripes in two greens.
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#37b35c';
    ctx.fillRect(PITCH.left + (w / stripes) * i, PITCH.top, w / stripes + 1, h);
  }
  // Grass texture: thousands of tiny deterministic blades and a
  // worn patch at the centre spot keep the turf from looking flat.
  const bladeRand = decorRand(424242);
  for (let i = 0; i < 900; i++) {
    const bx = PITCH.left + bladeRand() * w;
    const by = PITCH.top + bladeRand() * h;
    ctx.strokeStyle = bladeRand() < 0.5 ? 'rgba(20,90,40,0.35)' : 'rgba(140,230,160,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + (bladeRand() - 0.5) * 3, by - 3 - bladeRand() * 3);
    ctx.stroke();
  }
  const worn = ctx.createRadialGradient(CENTER_X, CENTER_Y, 4, CENTER_X, CENTER_Y, 70);
  worn.addColorStop(0, 'rgba(150,130,70,0.20)');
  worn.addColorStop(1, 'rgba(150,130,70,0)');
  ctx.fillStyle = worn;
  ctx.fillRect(CENTER_X - 70, CENTER_Y - 70, 140, 140);
  // A diagonal sheen from the floodlights sweeps the stripes.
  const sheen = ctx.createLinearGradient(PITCH.left, PITCH.top, PITCH.right, PITCH.bottom);
  sheen.addColorStop(0, 'rgba(255,255,230,0.07)');
  sheen.addColorStop(0.5, 'rgba(255,255,230,0)');
  sheen.addColorStop(1, 'rgba(0,40,20,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(PITCH.left, PITCH.top, w, h);
  // Floodlight pools in the corners.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pools = [
    [PITCH.left + 60, PITCH.top + 50], [PITCH.right - 60, PITCH.top + 50],
    [PITCH.left + 60, PITCH.bottom - 50], [PITCH.right - 60, PITCH.bottom - 50],
  ];
  for (const [px, py] of pools) {
    const rg = ctx.createRadialGradient(px, py, 8, px, py, 240);
    rg.addColorStop(0, 'rgba(255,250,210,0.16)');
    rg.addColorStop(1, 'rgba(255,250,210,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(px - 240, py - 240, 480, 480);
  }
  ctx.restore();
  // Line markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.left, PITCH.top, w, h);
  ctx.beginPath();
  ctx.moveTo(CENTER_X, PITCH.top);
  ctx.lineTo(CENTER_X, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTER_X, CENTER_Y, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(CENTER_X, CENTER_Y, 4, 0, Math.PI * 2);
  ctx.fill();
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
    ctx.arc(gx + dir * 108, CENTER_Y, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty arc outside the box.
    ctx.beginPath();
    ctx.arc(gx + dir * 108, CENTER_Y, 52, side === 0 ? -0.95 : Math.PI - 0.95, side === 0 ? 0.95 : Math.PI + 0.95);
    ctx.stroke();
  }
  // Corner arcs.
  const corners = [
    [PITCH.left, PITCH.top, 0], [PITCH.right, PITCH.top, Math.PI / 2],
    [PITCH.right, PITCH.bottom, Math.PI], [PITCH.left, PITCH.bottom, -Math.PI / 2],
  ];
  for (const [cx, cy, start] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 15, start, start + Math.PI / 2);
    ctx.stroke();
  }
}

function drawGoal(ctx, side, match) {
  const gx = side === 0 ? PITCH.left : PITCH.right;
  const dir = side === 0 ? -1 : 1;
  const nx = gx + dir * GOAL_DEPTH;
  // After a goal the net bulges and ripples for a second or two.
  const shake = match ? match.netShake[side] : 0;
  const bulge = shake * 7;
  // Net box behind the line.
  ctx.fillStyle = 'rgba(220,235,255,0.16)';
  ctx.fillRect(Math.min(gx, nx), GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP);
  ctx.strokeStyle = 'rgba(230,242,255,0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const x = gx + dir * (GOAL_DEPTH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(x, GOAL_TOP);
    ctx.quadraticCurveTo(x + dir * bulge * (i / 4), CENTER_Y, x, GOAL_BOTTOM);
    ctx.stroke();
  }
  for (let i = 0; i <= 7; i++) {
    const y = GOAL_TOP + ((GOAL_BOTTOM - GOAL_TOP) / 7) * i;
    const wobble = Math.sin(i * 1.7 + shake * 9) * bulge * 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.min(gx, nx), y);
    ctx.quadraticCurveTo((gx + nx) / 2 + dir * bulge, y + wobble, Math.max(gx, nx), y);
    ctx.stroke();
  }
  // Frame and posts.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(nx, GOAL_TOP);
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

// Every player carries a small stamina bar under the boots:
// green with plenty in the tank, red when the legs are gone.
function drawStaminaBar(ctx, p) {
  ctx.fillStyle = 'rgba(8,16,10,0.55)';
  ctx.fillRect(p.x - 13, p.y + 24, 26, 3.5);
  ctx.fillStyle = p.stamina > 0.45 ? '#7bf1d3' : p.stamina > 0.25 ? '#ffe74c' : '#ff6b5e';
  ctx.fillRect(p.x - 13, p.y + 24, 26 * clamp(p.stamina, 0, 1), 3.5);
}

// A keeper mid-dive: body stretched sideways, gloves reaching
// toward the ball, legs trailing behind.
function drawDivingKeeper(ctx, p, team) {
  const dirY = p.diveDirY || 1;
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 14, 20, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(dirY * 1.25);
  ctx.fillStyle = team.keeper;
  roundRect(ctx, -9, -16, 18, 30, 6);
  ctx.fill();
  ctx.fillStyle = team.keeperDark;
  ctx.fillRect(-9, 8, 18, 5);
  ctx.strokeStyle = team.keeper;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -14);
  ctx.lineTo(-10, -30);
  ctx.moveTo(6, -14);
  ctx.lineTo(10, -30);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-10, -32, 4.5, 0, Math.PI * 2);
  ctx.arc(10, -32, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2b2b3d';
  ctx.beginPath();
  ctx.moveTo(-4, 14);
  ctx.lineTo(-7, 28);
  ctx.moveTo(4, 14);
  ctx.lineTo(8, 27);
  ctx.stroke();
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(0, -21, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// A sliding tackler: low to the turf, one leg stretched toward
// the ball, arms bracing behind.
function drawSlidingPlayer(ctx, p, team) {
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 13, 19, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y + 4);
  ctx.rotate(Math.atan2(p.slideDirY, p.slideDirX) * 0.35 + (p.slideDirX < 0 ? -0.5 : 0.5));
  ctx.fillStyle = team.shirt;
  roundRect(ctx, -16, -9, 26, 15, 6);
  ctx.fill();
  ctx.fillStyle = team.shorts;
  roundRect(ctx, 8, -7, 12, 12, 4);
  ctx.fill();
  ctx.strokeStyle = team.socks;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, -3);
  ctx.lineTo(34, -1);
  ctx.moveTo(18, 4);
  ctx.lineTo(29, 9);
  ctx.stroke();
  ctx.strokeStyle = team.shirt;
  ctx.beginPath();
  ctx.moveTo(-14, 4);
  ctx.lineTo(-24, 11);
  ctx.stroke();
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(-19, -8, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, p, match, now) {
  const team = TEAMS[p.team];
  if (p.role === 'GK' && p.diveT > 0.05) {
    drawDivingKeeper(ctx, p, team);
    drawStaminaBar(ctx, p);
    return;
  }
  if (p.slideT > 0.05) {
    drawSlidingPlayer(ctx, p, team);
    drawStaminaBar(ctx, p);
    return;
  }
  const shirt = p.role === 'GK' ? team.keeper : team.shirt;
  const shirtDark = p.role === 'GK' ? team.keeperDark : team.shirtDark;
  const speed = Math.hypot(p.vx, p.vy);
  const stride = Math.sin(p.walk * 2.4) * clamp(speed / 220, 0, 1) * 8;
  const bob = Math.abs(Math.sin(p.walk * 2.4)) * clamp(speed / 220, 0, 1) * 2.2;
  const lean = clamp(p.faceX, -1, 1) * 2.5;
  const celebrating = p.celebrateT > 0;
  // Shadow.
  ctx.fillStyle = 'rgba(6,30,16,0.38)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 19, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs with coloured socks, swinging with the run cycle.
  ctx.strokeStyle = '#2b2b3d';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - 4, p.y + 8);
  ctx.lineTo(p.x - 4 + stride * 0.6, p.y + 14);
  ctx.moveTo(p.x + 4, p.y + 8);
  ctx.lineTo(p.x + 4 - stride * 0.6, p.y + 14);
  ctx.stroke();
  ctx.strokeStyle = team.socks;
  ctx.beginPath();
  ctx.moveTo(p.x - 4 + stride * 0.6, p.y + 14);
  ctx.lineTo(p.x - 4 + stride, p.y + 20);
  ctx.moveTo(p.x + 4 - stride * 0.6, p.y + 14);
  ctx.lineTo(p.x + 4 - stride, p.y + 20);
  ctx.stroke();
  // Shorts and a bigger, readable shirt with a chest stripe.
  ctx.fillStyle = team.shorts;
  roundRect(ctx, p.x - 10 + lean, p.y + 2 - bob, 20, 10, 3);
  ctx.fill();
  ctx.fillStyle = shirt;
  roundRect(ctx, p.x - 13 + lean, p.y - 15 - bob, 26, 20, 6);
  ctx.fill();
  ctx.fillStyle = shirtDark;
  ctx.fillRect(p.x - 13 + lean, p.y + 1 - bob, 26, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(p.x - 13 + lean, p.y - 15 - bob, 26, 3);
  // Arms: pumping while running, thrown skyward in celebration.
  ctx.strokeStyle = shirt;
  ctx.lineWidth = 5;
  ctx.beginPath();
  if (celebrating) {
    ctx.moveTo(p.x - 12 + lean, p.y - 11 - bob);
    ctx.lineTo(p.x - 22, p.y - 32 - bob);
    ctx.moveTo(p.x + 12 + lean, p.y - 11 - bob);
    ctx.lineTo(p.x + 22, p.y - 32 - bob);
  } else {
    ctx.moveTo(p.x - 12 + lean, p.y - 10 - bob);
    ctx.lineTo(p.x - 17, p.y - 1 - stride * 0.5 - bob);
    ctx.moveTo(p.x + 12 + lean, p.y - 10 - bob);
    ctx.lineTo(p.x + 17, p.y - 1 + stride * 0.5 - bob);
  }
  ctx.stroke();
  // Head with hair, offset toward the facing direction.
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(p.x + lean * 1.4, p.y - 22 - bob, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26221f';
  ctx.beginPath();
  ctx.arc(p.x + lean * 1.4, p.y - 25 - bob, 8, Math.PI, Math.PI * 2);
  ctx.fill();
  // Shirt number.
  ctx.fillStyle = p.role === 'GK' ? '#23233a' : '#ffffff';
  ctx.font = `800 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(p.num), p.x + lean, p.y - 2 - bob);
  drawStaminaBar(ctx, p);
  // Controlled marker: pulsing ring and a facing tick.
  if (p.id === match.controlledId && match.state !== 'menu') {
    const pulse = 21 + Math.sin(now * 5) * 2;
    ctx.strokeStyle = '#ffe74c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 5, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffe74c';
    ctx.beginPath();
    ctx.moveTo(p.x + p.faceX * 29, p.y + 5 + p.faceY * 29);
    ctx.lineTo(p.x + p.faceX * 21 - p.faceY * 6, p.y + 5 + p.faceY * 21 + p.faceX * 6);
    ctx.lineTo(p.x + p.faceX * 21 + p.faceY * 6, p.y + 5 + p.faceY * 21 - p.faceX * 6);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBall(ctx, match) {
  const b = match.ball;
  // A chipped ball rides above its shadow and grows slightly at
  // the top of the arc, so the lob reads at a glance.
  const lift = clamp(b.height, 0, 90) * 0.32;
  const ballR = BALL_R * (1 + clamp(b.height, 0, 90) / 260);
  const drawY = b.y - lift;
  for (const t of b.trail) {
    ctx.fillStyle = `rgba(255,255,255,${(t.life * 1.5).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - lift * 0.6, BALL_R * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x + 2 + lift * 0.2, b.y + 8, 9, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (b.chipFlight) {
    ctx.strokeStyle = 'rgba(255,231,76,0.6)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + 6);
    ctx.lineTo(b.x, drawY + ballR);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, drawY, ballR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9fb2cc';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Pentagon patches rotating with the ball.
  ctx.fillStyle = '#23233a';
  for (let i = 0; i < 5; i++) {
    const a = b.angle + (i * Math.PI * 2) / 5;
    const px = b.x + Math.cos(a) * 5.2;
    const py = drawY + Math.sin(a) * 5.2;
    ctx.beginPath();
    ctx.arc(px, py, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(b.x, drawY, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawAim(ctx, match, ui) {
  if (match.state !== 'play') return;
  const me = match.players[match.controlledId];
  if (!me || match.ball.owner !== me.id) return;
  const dx = ui.aimX - me.x;
  const dy = ui.aimY - me.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  // The aim arrow runs all the way to the target point, with an
  // arrowhead and a pulsing target ring where the shot will go.
  const len = clamp(d, 40, 420);
  const charging = match.charge > 0.02;
  ctx.strokeStyle = charging ? 'rgba(255,107,94,0.95)' : 'rgba(255,231,76,0.85)';
  ctx.lineWidth = charging ? 3.5 : 2.5;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(me.x + ux * 24, me.y + uy * 24);
  ctx.lineTo(me.x + ux * len, me.y + uy * len);
  ctx.stroke();
  ctx.setLineDash([]);
  const tipX = me.x + ux * len;
  const tipY = me.y + uy * len;
  ctx.fillStyle = charging ? '#ff6b5e' : '#ffe74c';
  ctx.beginPath();
  ctx.moveTo(tipX + ux * 10, tipY + uy * 10);
  ctx.lineTo(tipX - uy * 6, tipY + ux * 6);
  ctx.lineTo(tipX + uy * 6, tipY - ux * 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = charging ? 'rgba(255,107,94,0.9)' : 'rgba(255,231,76,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 9 + Math.sin(ui.now * 6) * 1.5, 0, Math.PI * 2);
  ctx.stroke();
  // While charging, a power arc wraps the shooter.
  if (charging) {
    ctx.strokeStyle = match.charge > 0.8 ? '#ff6b5e' : '#ffe74c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(me.x, me.y + 4, 27, -Math.PI / 2, -Math.PI / 2 + match.charge * Math.PI * 2);
    ctx.stroke();
  }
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

function statusLabel(match) {
  if (match.state === 'play') return 'LIVE';
  if (match.state === 'countdown') return 'KICK OFF';
  if (match.state === 'goal') return 'GOAL';
  if (match.state === 'restart') {
    if (match.restartKind === 'throwin') return 'THROW-IN';
    if (match.restartKind === 'corner') return 'CORNER';
    return 'GOAL KICK';
  }
  if (match.state === 'fulltime') return 'FULL TIME';
  return 'MENU';
}

function drawHud(ctx, match, ui) {
  // Scoreboard panel across the top.
  const bw = 520;
  const bx = CENTER_X - bw / 2;
  ctx.fillStyle = 'rgba(8,12,34,0.82)';
  roundRect(ctx, bx, 14, bw, 74, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.6)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, bx, 14, bw, 74, 12);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.font = `800 21px ${FONT}`;
  ctx.fillText(TEAMS[0].name, bx + 105, 48);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillText(TEAMS[1].name, bx + bw - 105, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText(`${match.score[0]} - ${match.score[1]}`, CENTER_X, 54);
  ctx.font = `700 17px ${FONT}`;
  ctx.fillStyle = match.timeLeft <= 10 && match.state === 'play' ? '#ff6b5e' : '#ffe74c';
  ctx.fillText(formatClock(match.timeLeft), CENTER_X, 79);
  ctx.fillStyle = 'rgba(244,251,255,0.85)';
  ctx.font = `700 12px ${FONT}`;
  ctx.fillText(statusLabel(match), bx + 105, 79);
  ctx.fillText(DIFFICULTIES[match.difficulty].name.toUpperCase(), bx + bw - 105, 79);
  // Title and sound state in the corners.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4fbff';
  ctx.font = `900 19px ${FONT}`;
  ctx.fillText('NEON ROOFTOP FIVE', 26, 40);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(244,251,255,0.7)';
  ctx.fillText('five-a-side above the city', 26, 60);
  ctx.textAlign = 'right';
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = 'rgba(244,251,255,0.85)';
  ctx.fillText(ui.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', VIEW_W - 26, 40);
  ctx.fillText(ui.paused ? 'PAUSED' : 'P PAUSE · R RESTART', VIEW_W - 26, 60);
  // Momentum meters under the scoreboard: fill from shots,
  // tackles and saves, then press E for a surge of pace and power.
  if (match.state !== 'menu') {
    const mw2 = 196;
    for (let t = 0; t < 2; t++) {
      const mx2 = t === 0 ? bx + 8 : bx + bw - mw2 - 8;
      const surging = match.momentumSurge[t] > 0;
      ctx.fillStyle = 'rgba(8,12,34,0.8)';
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
  // Commentary line reacting to the last big moment.
  if (match.state !== 'menu' && match.commentaryT > 0) {
    ctx.fillStyle = 'rgba(8,12,34,0.78)';
    roundRect(ctx, CENTER_X - 330, VIEW_H - 66, 660, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe74c';
    ctx.font = `700 14.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(match.commentary, CENTER_X, VIEW_H - 46);
  }
  // Shot power meter while charging.
  if (match.charge > 0.01 && match.state === 'play') {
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
  // Controls hint along the bottom edge.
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
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 54px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(match.stateT > 0.45 ? 'GET READY' : 'PLAY!', CENTER_X, 368);
}

function drawGoalOverlay(ctx, match) {
  if (match.state !== 'goal') return;
  const team = TEAMS[match.lastGoalTeam];
  // A banner across the top third, so the scorer's celebration,
  // the beaten keeper and the ball in the net stay visible.
  ctx.fillStyle = 'rgba(8,12,34,0.72)';
  roundRect(ctx, CENTER_X - 320, 124, 640, 118, 16);
  ctx.fill();
  ctx.strokeStyle = team.shirt;
  ctx.lineWidth = 2;
  roundRect(ctx, CENTER_X - 320, 124, 640, 118, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.shadowColor = team.shirt;
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 62px ${FONT}`;
  ctx.fillText('GOAL!', CENTER_X, 184);
  ctx.shadowBlur = 0;
  const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
  ctx.fillStyle = team.shirt;
  ctx.font = `800 21px ${FONT}`;
  ctx.fillText(scorer ? `Number ${scorer.num} scores for ${team.name}!` : `${team.name} SCORE`, CENTER_X, 212);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText(`${TEAMS[0].name} ${match.score[0]} — ${match.score[1]} ${TEAMS[1].name}`, CENTER_X, 234);
}

function drawButton(ctx, r, label, selected, hover) {
  ctx.fillStyle = selected ? '#17c3b2' : hover ? 'rgba(60,80,150,0.9)' : 'rgba(16,24,58,0.9)';
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.fill();
  ctx.strokeStyle = selected ? '#7bf1d3' : 'rgba(160,190,255,0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.stroke();
  ctx.fillStyle = selected ? '#06231f' : '#f4fbff';
  ctx.font = `800 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 6);
}

function drawMenu(ctx, match, ui) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, 'rgba(5,8,28,0.62)');
  g.addColorStop(0.5, 'rgba(5,8,28,0.42)');
  g.addColorStop(1, 'rgba(5,8,28,0.78)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.shadowColor = '#17c3b2';
  ctx.shadowBlur = 30;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 72px ${FONT}`;
  ctx.fillText('NEON ROOFTOP FIVE', CENTER_X, 150);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#7bf1d3';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('Five-a-side soccer on a rooftop pitch, high above the city lights', CENTER_X, 188);
  // Team badges flanking the card: shield, stripes, initials.
  for (let t = 0; t < 2; t++) {
    const bx2 = t === 0 ? 118 : VIEW_W - 118;
    const team = TEAMS[t];
    ctx.fillStyle = 'rgba(8,12,34,0.85)';
    roundRect(ctx, bx2 - 62, 216, 124, 218, 14);
    ctx.fill();
    ctx.strokeStyle = team.shirt;
    ctx.lineWidth = 2;
    roundRect(ctx, bx2 - 62, 216, 124, 218, 14);
    ctx.stroke();
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.moveTo(bx2 - 34, 248);
    ctx.lineTo(bx2 + 34, 248);
    ctx.lineTo(bx2 + 34, 292);
    ctx.quadraticCurveTo(bx2 + 34, 322, bx2, 336);
    ctx.quadraticCurveTo(bx2 - 34, 322, bx2 - 34, 292);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = team.shirtDark;
    ctx.fillRect(bx2 - 34, 272, 68, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 22px ${FONT}`;
    ctx.fillText(team.short, bx2, 268);
    ctx.fillStyle = team.shirt;
    ctx.font = `900 17px ${FONT}`;
    ctx.fillText(team.name, bx2, 366);
    ctx.fillStyle = 'rgba(244,251,255,0.8)';
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText(t === 0 ? 'You · attacks right' : 'CPU · attacks left', bx2, 388);
    ctx.fillText('5 players · GK + 4', bx2, 406);
  }
  // Controls and features card.
  ctx.fillStyle = 'rgba(8,12,34,0.82)';
  roundRect(ctx, 300, 216, 680, 218, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.5)';
  roundRect(ctx, 300, 216, 680, 218, 14);
  ctx.stroke();
  ctx.fillStyle = '#ffe74c';
  ctx.font = `800 18px ${FONT}`;
  ctx.fillText('HOW TO PLAY', CENTER_X, 246);
  ctx.fillStyle = '#f4fbff';
  ctx.font = `600 15.5px ${FONT}`;
  const lines = [
    'Move with WASD or arrows. Aim with the mouse.',
    'Hold Click or Space to charge a shot, release to strike.',
    'X passes · Z plays a through ball · V chips the keeper.',
    'Fill the MOMENTUM meter, then E unleashes a surge.',
    'Shift sprints · C slide-tackles · Q switches · P pause.',
    'Diving keepers, post drama, corners — beat SKYLINE!',
  ];
  lines.forEach((line, i) => ctx.fillText(line, CENTER_X, 276 + i * 26));
  // Match options, each label sitting clear above its buttons.
  ctx.fillStyle = '#f4fbff';
  ctx.font = `800 15px ${FONT}`;
  ctx.fillText('MATCH LENGTH', CENTER_X, 456);
  MENU_LAYOUT.durationBtns.forEach((b, i) => {
    drawButton(ctx, b, `${b.value} SEC`, ui.durationIdx === i, ui.hover === `duration:${i}`);
  });
  ctx.fillText('DIFFICULTY', CENTER_X, 530);
  MENU_LAYOUT.difficultyBtns.forEach((b, i) => {
    drawButton(ctx, b, b.value.toUpperCase(), ui.difficultyIdx === i, ui.hover === `difficulty:${i}`);
  });
  const s = MENU_LAYOUT.startBtn;
  ctx.fillStyle = ui.hover === 'start' ? '#2ee6c8' : '#17c3b2';
  roundRect(ctx, s.x, s.y, s.w, s.h, 12);
  ctx.fill();
  ctx.fillStyle = '#06231f';
  ctx.font = `900 24px ${FONT}`;
  ctx.fillText('START MATCH', s.x + s.w / 2, s.y + 37);
  ctx.fillStyle = 'rgba(244,251,255,0.75)';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText('or press Enter', CENTER_X, 676);
  void match;
}

function drawFulltime(ctx, match, ui) {
  ctx.fillStyle = 'rgba(5,8,28,0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const pw = 760;
  const px = CENTER_X - pw / 2;
  ctx.fillStyle = 'rgba(8,12,34,0.92)';
  roundRect(ctx, px, 118, pw, 424, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,231,76,0.65)';
  ctx.lineWidth = 2;
  roundRect(ctx, px, 118, pw, 424, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 46px ${FONT}`;
  ctx.fillText('FULL TIME', CENTER_X, 178);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText(`${match.score[0]} — ${match.score[1]}`, CENTER_X, 242);
  ctx.font = `800 22px ${FONT}`;
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.fillText(TEAMS[0].name, CENTER_X - 210, 242);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillText(TEAMS[1].name, CENTER_X + 210, 242);
  let verdict = 'HONOURS EVEN ON THE ROOFTOP';
  if (match.score[0] > match.score[1]) verdict = 'ROOFTOP WIN THE NIGHT!';
  if (match.score[1] > match.score[0]) verdict = 'SKYLINE TAKE THE ROOFTOP';
  ctx.fillStyle = '#7bf1d3';
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText(verdict, CENTER_X, 282);
  // Goalscorer timeline, in the order the goals went in.
  ctx.font = `700 14px ${FONT}`;
  if (match.scorers.length > 0) {
    const timeline = match.scorers
      .map((s) => `${TEAMS[s.team].short} #${s.num} ${Math.floor(s.clock / 60)}:${String(s.clock % 60).padStart(2, '0')}`)
      .join('   ·   ');
    ctx.fillStyle = 'rgba(244,251,255,0.9)';
    ctx.fillText(timeline, CENTER_X, 310);
  } else {
    ctx.fillStyle = 'rgba(244,251,255,0.6)';
    ctx.fillText('No goals — the keepers owned the night', CENTER_X, 310);
  }
  // Full stat sheet as two columns around the labels.
  const poss = possessionPct(match);
  const rows = [
    ['Shots', match.shots[0], match.shots[1]],
    ['On target', match.shotsOnTarget[0], match.shotsOnTarget[1]],
    ['Possession', `${poss[0]}%`, `${poss[1]}%`],
    ['Keeper saves', match.saves[0], match.saves[1]],
    ['Tackles won', match.tacklesWon[0], match.tacklesWon[1]],
    ['Corners', match.corners[0], match.corners[1]],
  ];
  ctx.font = `700 16.5px ${FONT}`;
  rows.forEach((row, i) => {
    const ry = 344 + i * 27;
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillText(String(row[1]), CENTER_X - 150, ry);
    ctx.fillStyle = '#f4fbff';
    ctx.fillText(row[0], CENTER_X, ry);
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillText(String(row[2]), CENTER_X + 150, ry);
  });
  const pom = playerOfMatch(match);
  if (pom) {
    ctx.fillStyle = '#ffe74c';
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(`★ Player of the match: ${TEAMS[pom.team].name} #${pom.num} (${pom.goals} goals · ${pom.savesMade} saves · ${pom.tacklesWon} tackles)`, CENTER_X, 520);
  }
  ctx.fillStyle = 'rgba(244,251,255,0.75)';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText('or press Enter / R', CENTER_X, 538);
  ctx.fillStyle = ui.hover === 'again' ? '#2ee6c8' : '#17c3b2';
  roundRect(ctx, AGAIN_BTN.x, AGAIN_BTN.y, AGAIN_BTN.w, AGAIN_BTN.h, 12);
  ctx.fill();
  ctx.fillStyle = '#06231f';
  ctx.font = `900 22px ${FONT}`;
  ctx.fillText('PLAY AGAIN', AGAIN_BTN.x + AGAIN_BTN.w / 2, AGAIN_BTN.y + 35);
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
  drawRooftop(ctx, ui.now);
  drawPitch(ctx);
  drawFloodlightsAndBoards(ctx, ui.now);
  drawGoal(ctx, 0, match);
  drawGoal(ctx, 1, match);
  drawAim(ctx, match, ui);
  const sorted = match.players.slice().sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, p, match, ui.now);
  drawBall(ctx, match);
  drawConfetti(ctx, match);
  drawHud(ctx, match, ui);
  drawCountdown(ctx, match);
  drawGoalOverlay(ctx, match);
  if (match.state === 'menu') drawMenu(ctx, match, ui);
  if (match.state === 'fulltime') drawFulltime(ctx, match, ui);
  if (ui.paused && match.state !== 'menu') drawPause(ctx);
}
