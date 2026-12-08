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

// Three pickable formations for the player's team, chosen on the
// menu before kickoff. BALANCED is the classic 2-1-1, ATTACK trades
// a defender for a second midfielder who plays high (1-2-1), and
// DEFENSIVE parks three defenders in front of the keeper (3-0-1)
// and breaks with a lone striker.
export const FORMATIONS = [
  {
    name: 'BALANCED',
    shape: '2-1-1',
    slots: FORMATION,
  },
  {
    name: 'ATTACK',
    shape: '1-2-1',
    slots: [
      { role: 'GK', fx: 0.045, fy: 0.5, num: 1 },
      { role: 'DF', fx: 0.18, fy: 0.5, num: 4 },
      { role: 'MF', fx: 0.36, fy: 0.24, num: 8 },
      { role: 'MF', fx: 0.38, fy: 0.76, num: 10 },
      { role: 'ST', fx: 0.47, fy: 0.5, num: 9 },
    ],
  },
  {
    name: 'DEFENSIVE',
    shape: '3-0-1',
    slots: [
      { role: 'GK', fx: 0.045, fy: 0.5, num: 1 },
      { role: 'DF', fx: 0.17, fy: 0.2, num: 4 },
      { role: 'DF', fx: 0.15, fy: 0.5, num: 6 },
      { role: 'DF', fx: 0.17, fy: 0.8, num: 5 },
      { role: 'ST', fx: 0.44, fy: 0.5, num: 9 },
    ],
  },
];

// Named squads with a rating per player. Ratings are shown on the
// menu cards and the nameplates, and they nudge pace, shot
// accuracy and keeper reach in the simulation, so the star
// striker really is the one you want on the end of a chance.
// Hair styles: 0 crop, 1 mohawk, 2 long, 3 bald shine.
export const SQUADS = [
  [
    { name: 'KAI', rating: 84, hair: 0, boots: '#ffe74c' },
    { name: 'MARCO', rating: 82, hair: 1, boots: '#f4fbff' },
    { name: 'LEO', rating: 80, hair: 2, boots: '#ff9f43' },
    { name: 'RICO', rating: 86, hair: 0, boots: '#7bf1d3' },
    { name: 'ZAIN', rating: 88, hair: 1, boots: '#ff6b5e' },
  ],
  [
    { name: 'OTTO', rating: 83, hair: 3, boots: '#b388ff' },
    { name: 'HUGO', rating: 81, hair: 2, boots: '#f4fbff' },
    { name: 'IVAN', rating: 82, hair: 0, boots: '#ffd23f' },
    { name: 'PABLO', rating: 85, hair: 2, boots: '#ff9f43' },
    { name: 'DARIO', rating: 87, hair: 0, boots: '#ffe74c' },
  ],
];

// Cup Run mode: three knockout rounds against a stronger CPU
// side each time. A drawn cup tie goes to a penalty shootout.
// The final is played under the floodlights for the trophy.
export const CUP_STAGES = [
  { label: 'QUARTER-FINAL', short: 'QF', oppName: 'SKYLINE', oppShort: 'SKY', difficulty: 0 },
  { label: 'SEMI-FINAL', short: 'SF', oppName: 'NEON CITY', oppShort: 'NEO', difficulty: 1 },
  { label: 'FINAL', short: 'F', oppName: 'AURORA FC', oppShort: 'AUR', difficulty: 2 },
];

export const MODES = [
  { name: 'FRIENDLY', id: 'friendly' },
  { name: 'CUP RUN', id: 'cup' },
];

// How big players are drawn relative to their collision radius.
// The broadcast camera zooms in near the goals, and the kits are
// drawn at this scale so numbers, names and boots stay readable.
export const PLAYER_DRAW_SCALE = 1.38;

// A failed sliding tackle can be whistled as a foul: the referee
// awards a free kick and, on repeat offences, shows a yellow card.
export const FOUL_CHANCE_ON_WHIFF = 0.38;
export const FREE_KICK_WALL_DISTANCE = 92;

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
