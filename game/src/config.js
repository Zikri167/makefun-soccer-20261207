// Neon Rooftop Five — shared numbers for the rooftop pitch, the two
// teams and the three difficulty levels. World and render both read
// from here so the simulation and the picture never drift apart.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The playing rectangle inside the rooftop surround.
export const PITCH = {
  left: 96,
  right: 1184,
  top: 168,
  bottom: 636,
};
export const PITCH_W = PITCH.right - PITCH.left;
export const PITCH_H = PITCH.bottom - PITCH.top;
export const CENTER_X = (PITCH.left + PITCH.right) / 2;
export const CENTER_Y = (PITCH.top + PITCH.bottom) / 2;

// Goal mouths sit on the left and right lines, centred vertically.
export const GOAL_HALF = 58;
export const GOAL_TOP = CENTER_Y - GOAL_HALF;
export const GOAL_BOTTOM = CENTER_Y + GOAL_HALF;
export const GOAL_DEPTH = 30;
export const POST_R = 6;

export const BALL_R = 9;
export const PLAYER_R = 13;

// Team 0 (ROOFTOP, teal) defends the left goal and attacks right.
// Team 1 (SKYLINE, coral) defends the right goal and attacks left.
export const TEAMS = [
  {
    name: 'ROOFTOP',
    short: 'ROO',
    shirt: '#17c3b2',
    shirtDark: '#0d8a7e',
    shorts: '#f4fbff',
    socks: '#0d8a7e',
    keeper: '#ffd23f',
    keeperDark: '#d9a400',
    attackDir: 1,
    goalX: PITCH.left,
  },
  {
    name: 'SKYLINE',
    short: 'SKY',
    shirt: '#ff6b5e',
    shirtDark: '#c73e33',
    shorts: '#23233a',
    socks: '#23233a',
    keeper: '#b388ff',
    keeperDark: '#7e57c2',
    attackDir: -1,
    goalX: PITCH.right,
  },
];

// Home formation as fractions of the pitch: keeper, two defenders,
// one midfielder, one striker. Away mirrors x.
export const FORMATION = [
  { role: 'GK', fx: 0.045, fy: 0.5, num: 1 },
  { role: 'DF', fx: 0.2, fy: 0.28, num: 4 },
  { role: 'DF', fx: 0.2, fy: 0.72, num: 5 },
  { role: 'MF', fx: 0.38, fy: 0.5, num: 8 },
  { role: 'ST', fx: 0.46, fy: 0.5, num: 9 },
];

export const DURATIONS = [60, 120, 180];

export const DIFFICULTIES = [
  { name: 'Amateur', aiSpeed: 0.8, aiReact: 0.55, shotError: 46, keeperSpeed: 0.78, press: 0.7 },
  { name: 'Pro', aiSpeed: 0.97, aiReact: 0.8, shotError: 26, keeperSpeed: 0.95, press: 0.9 },
  { name: 'Legend', aiSpeed: 1.1, aiReact: 1.0, shotError: 13, keeperSpeed: 1.08, press: 1.05 },
];

export const PLAYER_SPEED = 215;
export const SPRINT_SPEED = 305;
export const KEEPER_SPEED = 265;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.hypot(dx, dy);
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
