// Neon Rooftop Five — every pixel of the rooftop stadium is drawn
// here with plain canvas shapes: aurora sky, lit skyline, a bobbing
// crowd ribbon, the striped pitch, netted goals, animated players,
// the scoreboard and the menu, goal and full-time screens.

import {
  VIEW_W, VIEW_H, PITCH, CENTER_X, CENTER_Y, GOAL_TOP, GOAL_BOTTOM,
  GOAL_DEPTH, POST_R, BALL_R, PLAYER_R, TEAMS, DURATIONS, DIFFICULTIES,
  clamp, formatClock,
} from './config.js';
import { possessionPct } from './world.js';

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

function drawGoal(ctx, side) {
  const gx = side === 0 ? PITCH.left : PITCH.right;
  const dir = side === 0 ? -1 : 1;
  const nx = gx + dir * GOAL_DEPTH;
  // Net box behind the line.
  ctx.fillStyle = 'rgba(220,235,255,0.16)';
  ctx.fillRect(Math.min(gx, nx), GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP);
  ctx.strokeStyle = 'rgba(230,242,255,0.5)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const x = gx + dir * (GOAL_DEPTH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(x, GOAL_TOP);
    ctx.lineTo(x, GOAL_BOTTOM);
    ctx.stroke();
  }
  for (let i = 0; i <= 7; i++) {
    const y = GOAL_TOP + ((GOAL_BOTTOM - GOAL_TOP) / 7) * i;
    ctx.beginPath();
    ctx.moveTo(Math.min(gx, nx), y);
    ctx.lineTo(Math.max(gx, nx), y);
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

function drawPlayer(ctx, p, match, now) {
  const team = TEAMS[p.team];
  const shirt = p.role === 'GK' ? team.keeper : team.shirt;
  const shirtDark = p.role === 'GK' ? team.keeperDark : team.shirtDark;
  const speed = Math.hypot(p.vx, p.vy);
  const stride = Math.sin(p.walk * 2.4) * clamp(speed / 220, 0, 1) * 6;
  // Shadow.
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 15, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs swinging with the run cycle.
  ctx.strokeStyle = '#2b2b3d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - 3, p.y + 6);
  ctx.lineTo(p.x - 3 + stride, p.y + 15);
  ctx.moveTo(p.x + 3, p.y + 6);
  ctx.lineTo(p.x + 3 - stride, p.y + 15);
  ctx.stroke();
  // Shorts and shirt.
  ctx.fillStyle = team.shorts;
  roundRect(ctx, p.x - 8, p.y + 1, 16, 8, 3);
  ctx.fill();
  ctx.fillStyle = shirt;
  roundRect(ctx, p.x - 10, p.y - 11, 20, 15, 5);
  ctx.fill();
  ctx.fillStyle = shirtDark;
  ctx.fillRect(p.x - 10, p.y + 1, 20, 3);
  // Arms.
  ctx.strokeStyle = shirt;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(p.x - 10, p.y - 7);
  ctx.lineTo(p.x - 14, p.y + 1 - stride * 0.5);
  ctx.moveTo(p.x + 10, p.y - 7);
  ctx.lineTo(p.x + 14, p.y + 1 + stride * 0.5);
  ctx.stroke();
  // Head.
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(p.x, p.y - 17, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26221f';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 19.5, 6.5, Math.PI, Math.PI * 2);
  ctx.fill();
  // Shirt number.
  ctx.fillStyle = p.role === 'GK' ? '#23233a' : '#ffffff';
  ctx.font = `700 10px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(p.num), p.x, p.y - 1);
  // Controlled marker: pulsing ring and a facing tick.
  if (p.id === match.controlledId && match.state !== 'menu') {
    const pulse = 17 + Math.sin(now * 5) * 2;
    ctx.strokeStyle = '#ffe74c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 4, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffe74c';
    ctx.beginPath();
    ctx.moveTo(p.x + p.faceX * 24, p.y + 4 + p.faceY * 24);
    ctx.lineTo(p.x + p.faceX * 17 - p.faceY * 5, p.y + 4 + p.faceY * 17 + p.faceX * 5);
    ctx.lineTo(p.x + p.faceX * 17 + p.faceY * 5, p.y + 4 + p.faceY * 17 - p.faceX * 5);
    ctx.closePath();
    ctx.fill();
    // Stamina sliver under the ring.
    ctx.fillStyle = 'rgba(10,16,36,0.65)';
    ctx.fillRect(p.x - 16, p.y + 26, 32, 4);
    ctx.fillStyle = p.stamina > 0.3 ? '#7bf1d3' : '#ff6b5e';
    ctx.fillRect(p.x - 16, p.y + 26, 32 * p.stamina, 4);
  }
}

function drawBall(ctx, match) {
  const b = match.ball;
  for (const t of b.trail) {
    ctx.fillStyle = `rgba(255,255,255,${(t.life * 1.4).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, BALL_R * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(6,30,16,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x + 2, b.y + 8, 9, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9fb2cc';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Pentagon patches rotating with the ball.
  ctx.fillStyle = '#23233a';
  for (let i = 0; i < 5; i++) {
    const a = b.angle + (i * Math.PI * 2) / 5;
    const px = b.x + Math.cos(a) * 5.2;
    const py = b.y + Math.sin(a) * 5.2;
    ctx.beginPath();
    ctx.arc(px, py, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawAim(ctx, match, ui) {
  if (match.state !== 'play') return;
  const me = match.players[match.controlledId];
  if (!me || match.ball.owner !== me.id) return;
  const dx = ui.aimX - me.x;
  const dy = ui.aimY - me.y;
  const d = Math.hypot(dx, dy) || 1;
  const len = clamp(d, 30, 120);
  ctx.strokeStyle = 'rgba(255,231,76,0.85)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(me.x + (dx / d) * 20, me.y + (dy / d) * 20);
  ctx.lineTo(me.x + (dx / d) * len, me.y + (dy / d) * len);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(me.x + (dx / d) * len, me.y + (dy / d) * len, 6, 0, Math.PI * 2);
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
  // Shot power meter while charging.
  if (match.charge > 0.01 && match.state === 'play') {
    const mw = 230;
    const mx = CENTER_X - mw / 2;
    ctx.fillStyle = 'rgba(8,12,34,0.8)';
    roundRect(ctx, mx - 8, 646, mw + 16, 34, 8);
    ctx.fill();
    const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    grad.addColorStop(0, '#7bf1d3');
    grad.addColorStop(0.6, '#ffe74c');
    grad.addColorStop(1, '#ff6b5e');
    ctx.fillStyle = grad;
    ctx.fillRect(mx, 658, mw * match.charge, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('SHOT POWER', CENTER_X, 654);
  }
  // Controls hint along the bottom edge.
  ctx.fillStyle = 'rgba(8,12,34,0.72)';
  ctx.fillRect(0, VIEW_H - 30, VIEW_W, 30);
  ctx.fillStyle = 'rgba(244,251,255,0.88)';
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('WASD / Arrows move · Mouse aim · Hold Click or Space, release to shoot · X pass · Shift sprint · C tackle · Q switch · P pause · R restart · M mute', CENTER_X, VIEW_H - 10);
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
  ctx.fillStyle = 'rgba(8,12,34,0.55)';
  ctx.fillRect(0, 262, VIEW_W, 190);
  ctx.textAlign = 'center';
  ctx.shadowColor = team.shirt;
  ctx.shadowBlur = 26;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 96px ${FONT}`;
  ctx.fillText('GOAL!', CENTER_X, 352);
  ctx.shadowBlur = 0;
  ctx.fillStyle = team.shirt;
  ctx.font = `800 30px ${FONT}`;
  ctx.fillText(`${team.name} SCORE`, CENTER_X, 396);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 26px ${FONT}`;
  ctx.fillText(`${TEAMS[0].name} ${match.score[0]} — ${match.score[1]} ${TEAMS[1].name}`, CENTER_X, 432);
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
  // Controls card.
  ctx.fillStyle = 'rgba(8,12,34,0.82)';
  roundRect(ctx, 300, 216, 680, 218, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23,195,178,0.5)';
  roundRect(ctx, 300, 216, 680, 218, 14);
  ctx.stroke();
  ctx.fillStyle = '#ffe74c';
  ctx.font = `800 18px ${FONT}`;
  ctx.fillText('HOW TO PLAY', CENTER_X, 248);
  ctx.fillStyle = '#f4fbff';
  ctx.font = `600 16px ${FONT}`;
  const lines = [
    'Move with WASD or the arrow keys. Aim with the mouse.',
    'Hold Click or Space to charge a shot, release to strike.',
    'X or right-click passes. Shift sprints. C tackles.',
    'Q switches player. P pauses. R restarts. M mutes.',
    'Outscore SKYLINE before the clock runs out!',
  ];
  lines.forEach((line, i) => ctx.fillText(line, CENTER_X, 282 + i * 28));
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
  const pw = 640;
  const px = CENTER_X - pw / 2;
  ctx.fillStyle = 'rgba(8,12,34,0.92)';
  roundRect(ctx, px, 150, pw, 470, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,231,76,0.65)';
  ctx.lineWidth = 2;
  roundRect(ctx, px, 150, pw, 470, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 52px ${FONT}`;
  ctx.fillText('FULL TIME', CENTER_X, 222);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 74px ${FONT}`;
  ctx.fillText(`${match.score[0]} — ${match.score[1]}`, CENTER_X, 300);
  ctx.font = `800 24px ${FONT}`;
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.fillText(TEAMS[0].name, CENTER_X - 190, 300);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillText(TEAMS[1].name, CENTER_X + 190, 300);
  let verdict = 'HONOURS EVEN ON THE ROOFTOP';
  if (match.score[0] > match.score[1]) verdict = 'ROOFTOP WIN THE NIGHT!';
  if (match.score[1] > match.score[0]) verdict = 'SKYLINE TAKE THE ROOFTOP';
  ctx.fillStyle = '#7bf1d3';
  ctx.font = `800 24px ${FONT}`;
  ctx.fillText(verdict, CENTER_X, 352);
  const poss = possessionPct(match);
  ctx.fillStyle = '#f4fbff';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillText(`Shots   ${match.shots[0]} — ${match.shots[1]}`, CENTER_X, 408);
  ctx.fillText(`Possession   ${poss[0]}% — ${poss[1]}%`, CENTER_X, 442);
  ctx.fillText(`Goals   ${match.score[0]} — ${match.score[1]}`, CENTER_X, 476);
  ctx.fillStyle = 'rgba(244,251,255,0.75)';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText('or press Enter / R', CENTER_X, 526);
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
  drawGoal(ctx, 0);
  drawGoal(ctx, 1);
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
