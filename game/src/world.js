// Neon Rooftop Five — the match simulation. This module is pure:
// no window, no document, no timers, so Node can import it and play
// whole matches headlessly. Everything random flows through one
// seeded generator, which keeps staged screenshots reproducible.

import {
  PITCH, CENTER_X, CENTER_Y, GOAL_TOP, GOAL_BOTTOM, GOAL_DEPTH, POST_R,
  BALL_R, PLAYER_R, TEAMS, FORMATION, FORMATIONS, SQUADS, CUP_STAGES, DIFFICULTIES,
  PLAYER_SPEED, SPRINT_SPEED, KEEPER_SPEED, clamp, dist,
  FOUL_CHANCE_ON_WHIFF, FREE_KICK_WALL_DISTANCE,
} from './config.js';

const SKIN_TONES = ['#f2c79b', '#e0a878', '#c68642', '#8d5524', '#ffdbac'];
const STEP = 1 / 60;

// Small deterministic generator (mulberry32) so a seed always
// replays the same match.
function makeRand(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The player's team lines up in the formation picked on the menu;
// the CPU always plays the balanced 2-1-1.
function formationSlots(match, team) {
  if (team === 0 && match && FORMATIONS[match.formationIdx]) {
    return FORMATIONS[match.formationIdx].slots;
  }
  return FORMATION;
}

function formationSpot(match, team, slot) {
  const f = formationSlots(match, team)[slot];
  const fx = team === 0 ? f.fx : 1 - f.fx;
  return {
    x: PITCH.left + fx * (PITCH.right - PITCH.left),
    y: PITCH.top + f.fy * (PITCH.bottom - PITCH.top),
  };
}

function makePlayer(id, team, slot, rand, match) {
  const spot = formationSpot(match, team, slot);
  const slotDef = formationSlots(match, team)[slot];
  const squad = SQUADS[team][slot];
  return {
    id,
    team,
    slot,
    role: slotDef.role,
    num: slotDef.num,
    name: squad.name,
    rating: squad.rating,
    hair: squad.hair,
    boots: squad.boots,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    homeX: spot.x,
    homeY: spot.y,
    faceX: TEAMS[team].attackDir,
    faceY: 0,
    walk: rand() * 6,
    stamina: 1,
    tackleCd: 0,
    stumble: 0,
    holdT: 0,
    diveT: 0,
    diveDirY: 0,
    slideT: 0,
    slideDirX: 0,
    slideDirY: 0,
    celebrateT: 0,
    goals: 0,
    savesMade: 0,
    tacklesWon: 0,
    foulsCommitted: 0,
    yellow: false,
    skin: SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)],
  };
}

// Ratings bend the physics a little: a higher-rated player runs
// a touch faster, shoots straighter and, in goal, reaches wider.
function ratingSpeedFactor(p) {
  return 1 + (p.rating - 82) * 0.006;
}

function ratingShotError(p, baseError) {
  return baseError * clamp(1 - (p.rating - 82) * 0.05, 0.55, 1.3);
}

// Display name of a team in this match: in Cup Run the CPU side
// changes identity each round (SKYLINE, then NEON CITY, then
// AURORA FC in the final).
export function teamName(match, team) {
  return match.teamNames[team];
}

export function teamShort(match, team) {
  return match.teamShorts[team];
}

export function createMatch(options = {}) {
  const duration = options.duration || 120;
  const mode = options.mode === 'cup' ? 'cup' : 'friendly';
  const cupStage = clamp(options.cupStage ?? 0, 0, CUP_STAGES.length - 1);
  // In Cup Run the round sets the difficulty: the quarter-final
  // is gentle, the final is a Legend-strength AURORA FC.
  const difficulty = mode === 'cup'
    ? CUP_STAGES[cupStage].difficulty
    : clamp(options.difficulty ?? 1, 0, DIFFICULTIES.length - 1);
  const formationIdx = clamp(options.formation ?? 0, 0, FORMATIONS.length - 1);
  const seed = options.seed ?? 1;
  const rand = makeRand(seed * 2654435761);
  const match = {
    rand,
    seed,
    duration,
    mode,
    cupStage,
    formationIdx,
    teamNames: [TEAMS[0].name, mode === 'cup' ? CUP_STAGES[cupStage].oppName : TEAMS[1].name],
    teamShorts: [TEAMS[0].short, mode === 'cup' ? CUP_STAGES[cupStage].oppShort : TEAMS[1].short],
    difficulty,
    diff: DIFFICULTIES[difficulty],
    state: 'menu',
    stateT: 0,
    timeLeft: duration,
    elapsed: 0,
    score: [0, 0],
    shots: [0, 0],
    shotsOnTarget: [0, 0],
    saves: [0, 0],
    tacklesWon: [0, 0],
    corners: [0, 0],
    possession: [0, 0],
    fouls: [0, 0],
    momentum: [0.25, 0.25],
    momentumSurge: [0, 0],
    scorers: [],
    lastScorerId: -1,
    commentary: 'The rooftop crowd is ready. Kick off when you are.',
    commentaryT: 4,
    netShake: [0, 0],
    shakeT: 0,
    saveFlash: null,
    shootout: null,
    shootoutWinner: -1,
    players: [],
    ball: { x: CENTER_X, y: CENTER_Y, vx: 0, vy: 0, owner: -1, angle: 0, lastTouch: -1, trail: [], height: 0, vHeight: 0, chipFlight: false },
    controlledId: 4,
    charge: 0,
    lastGoalTeam: -1,
    kickoffTeam: 0,
    restartKind: '',
    restartTeam: 0,
    restartX: CENTER_X,
    restartY: CENTER_Y,
    takerId: -1,
    passTarget: -1,
    confetti: [],
    events: [],
    menuT: 0,
  };
  for (let team = 0; team < 2; team++) {
    for (let slot = 0; slot < 5; slot++) {
      match.players.push(makePlayer(team * 5 + slot, team, slot, rand, match));
    }
  }
  lineUp(match, 0);
  return match;
}

// Who won the match, counting a penalty shootout when one was
// needed: 0, 1, or -1 for a friendly draw.
export function matchWinner(match) {
  if (match.shootoutWinner >= 0) return match.shootoutWinner;
  if (match.score[0] > match.score[1]) return 0;
  if (match.score[1] > match.score[0]) return 1;
  return -1;
}

// Cup Run progression: winning advances to the next round, and
// winning the final lifts the trophy. Returns the next stage
// index, or -1 when the run is over (lost, or champions).
export function nextCupStage(match) {
  if (match.mode !== 'cup') return -1;
  if (matchWinner(match) !== 0) return -1;
  if (match.cupStage >= CUP_STAGES.length - 1) return -1;
  return match.cupStage + 1;
}

export function isCupChampion(match) {
  return match.mode === 'cup' && match.cupStage === CUP_STAGES.length - 1 && matchWinner(match) === 0;
}

// Both teams to their formation spots; the kickoff team's striker
// stands over the ball at the centre spot.
export function lineUp(match, kickoffTeam) {
  for (const p of match.players) {
    const spot = formationSpot(match, p.team, p.slot);
    p.x = spot.x;
    p.y = spot.y;
    p.homeX = spot.x;
    p.homeY = spot.y;
    p.vx = 0;
    p.vy = 0;
    p.faceX = TEAMS[p.team].attackDir;
    p.faceY = 0;
    p.stumble = 0;
    p.tackleCd = 0;
    p.holdT = 0;
  }
  match.ball.x = CENTER_X;
  match.ball.y = CENTER_Y;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.trail.length = 0;
  match.ball.lastTouch = kickoffTeam;
  match.passTarget = -1;
  const striker = match.players[kickoffTeam * 5 + 4];
  striker.x = CENTER_X - TEAMS[kickoffTeam].attackDir * 18;
  striker.y = CENTER_Y;
  match.ball.owner = striker.id;
  match.kickoffTeam = kickoffTeam;
  if (kickoffTeam === 0) match.controlledId = striker.id;
}

export function startMatch(match) {
  match.score = [0, 0];
  match.shots = [0, 0];
  match.shotsOnTarget = [0, 0];
  match.saves = [0, 0];
  match.tacklesWon = [0, 0];
  match.corners = [0, 0];
  match.possession = [0, 0];
  match.fouls = [0, 0];
  match.momentum = [0.25, 0.25];
  match.momentumSurge = [0, 0];
  match.scorers = [];
  match.lastScorerId = -1;
  match.netShake = [0, 0];
  match.shakeT = 0;
  match.saveFlash = null;
  match.shootout = null;
  match.shootoutWinner = -1;
  for (const p of match.players) {
    p.goals = 0;
    p.savesMade = 0;
    p.tacklesWon = 0;
    p.foulsCommitted = 0;
    p.yellow = false;
    p.stamina = 1;
    p.diveT = 0;
    p.slideT = 0;
    p.celebrateT = 0;
  }
  if (match.mode === 'cup') {
    setCommentary(match, `Cup ${CUP_STAGES[match.cupStage].label}: ROOFTOP vs ${teamName(match, 1)}. Winner advances!`);
  } else {
    setCommentary(match, 'Kick off on the rooftop. First to strike sets the tempo.');
  }
  match.timeLeft = match.duration;
  match.elapsed = 0;
  match.charge = 0;
  match.confetti.length = 0;
  lineUp(match, 0);
  match.state = 'countdown';
  match.stateT = 1.1;
  match.events.push('whistle');
}

function goalMouthX(team) {
  // The goal a team attacks.
  return team === 0 ? PITCH.right : PITCH.left;
}

// The HUD commentary line reacts to the last big moment: goals,
// saves, posts, tackles and corners all get a call.
export function setCommentary(match, text) {
  match.commentary = text;
  match.commentaryT = 4.5;
}

// Momentum is a team meter that fills from shots, tackles, saves
// and goals. A full meter can be spent on a short surge of pace
// and shot power.
export function chargeMomentum(match, team, amount) {
  match.momentum[team] = clamp(match.momentum[team] + amount, 0, 1);
}

export function activateMomentumSurge(match, team) {
  if (match.momentum[team] < 0.99 || match.momentumSurge[team] > 0) return false;
  match.momentum[team] = 0;
  match.momentumSurge[team] = 4.5;
  match.events.push('momentum');
  setCommentary(match, `${teamName(match, team)} unleash their momentum surge!`);
  return true;
}

function momentumSpeedFactor(match, team) {
  return match.momentumSurge[team] > 0 ? 1.18 : 1;
}

function momentumShotFactor(match, team) {
  return match.momentumSurge[team] > 0 ? 1.16 : 1;
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 3) {
    p.vx *= 0.7;
    p.vy *= 0.7;
    return d;
  }
  const sp = Math.min(speed, (d / Math.max(dt, 0.001)) * 0.9 + 40);
  p.vx = (dx / d) * sp;
  p.vy = (dy / d) * sp;
  p.faceX = dx / d;
  p.faceY = dy / d;
  return d;
}

function integratePlayer(match, p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, PITCH.left - 26, PITCH.right + 26);
  p.y = clamp(p.y, PITCH.top - 10, PITCH.bottom + 10);
  const sp = Math.hypot(p.vx, p.vy);
  p.walk += sp * dt * 0.09;
  if (p.tackleCd > 0) p.tackleCd -= dt;
  if (p.stumble > 0) p.stumble -= dt;
  if (p.diveT > 0) p.diveT -= dt;
  if (p.slideT > 0) p.slideT -= dt;
  if (p.celebrateT > 0) p.celebrateT -= dt;
  // Every player tires at full sprint and recovers at a jog; the
  // little bar under each shirt shows what is left in the legs.
  if (sp > 255) p.stamina = clamp(p.stamina - dt * 0.14, 0.15, 1);
  else p.stamina = clamp(p.stamina + dt * 0.09, 0, 1);
}

function kickBall(match, p, tx, ty, speed, kind, lobHeight = 0) {
  const b = match.ball;
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const boost = kind === 'shot' ? momentumShotFactor(match, p.team) : 1;
  b.vx = (dx / d) * speed * boost;
  b.vy = (dy / d) * speed * boost;
  b.owner = -1;
  b.lastTouch = p.team;
  match.lastKickerId = p.id;
  b.height = 0;
  b.vHeight = lobHeight;
  b.chipFlight = lobHeight > 0;
  b.isShot = kind === 'shot';
  p.faceX = dx / d;
  p.faceY = dy / d;
  if (kind === 'shot') {
    match.shots[p.team] += 1;
    chargeMomentum(match, p.team, 0.16);
    void ty;
  }
  match.events.push(kind === 'shot' ? 'kick' : kind === 'through' ? 'through' : 'pass');
}

// A through ball is played into the empty grass ahead of the most
// advanced teammate, so the receiver runs onto it in stride.
export function playThroughBallIntoSpace(match, p) {
  const dir = TEAMS[p.team].attackDir;
  let runner = null;
  let bestAdvance = -Infinity;
  for (const q of match.players) {
    if (q.team !== p.team || q.id === p.id || q.role === 'GK') continue;
    const advance = (q.x - p.x) * dir - Math.abs(q.y - p.y) * 0.25;
    if (advance > bestAdvance) {
      bestAdvance = advance;
      runner = q;
    }
  }
  if (!runner) return false;
  const tx = clamp(runner.x + dir * 110 + runner.vx * 0.3, PITCH.left + 24, PITCH.right - 24);
  const ty = clamp(runner.y + runner.vy * 0.3, PITCH.top + 24, PITCH.bottom - 24);
  match.passTarget = runner.id;
  kickBall(match, p, tx, ty, 540, 'through');
  setCommentary(match, `${p.name} slices a through ball into space for ${teamName(match, p.team)}!`);
  return true;
}

// A chip lifts the ball over a keeper who has stepped off the
// line: slower, arcing, and impossible to catch at full height.
export function chipShotOverKeeper(match, p, aimX, aimY) {
  kickBall(match, p, aimX, aimY, 430, 'shot', 330);
  match.events.push('chip');
  setCommentary(match, `${p.name} lifts a cheeky chip over the keeper!`);
}

function bestPassTarget(match, p, aimX, aimY) {
  let best = null;
  let bestScore = -Infinity;
  const ax = aimX - p.x;
  const ay = aimY - p.y;
  const al = Math.hypot(ax, ay) || 1;
  for (const q of match.players) {
    if (q.team !== p.team || q.id === p.id || q.role === 'GK') continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const align = (dx / d) * (ax / al) + (dy / d) * (ay / al);
    const forward = (q.x - p.x) * TEAMS[p.team].attackDir * 0.002;
    const score = align * 2 - d * 0.0012 + forward;
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  return best;
}

function tryTackle(match, p) {
  const b = match.ball;
  if (b.owner < 0 || p.tackleCd > 0 || p.stumble > 0) return;
  const carrier = match.players[b.owner];
  if (carrier.team === p.team) return;
  const d = dist(p.x, p.y, carrier.x, carrier.y);
  if (d > 46) return;
  p.tackleCd = 0.9;
  // The challenge is a visible sliding lunge toward the carrier,
  // whether it wins the ball or slides past into empty grass.
  p.slideT = 0.42;
  p.slideDirX = (carrier.x - p.x) / (d || 1);
  p.slideDirY = (carrier.y - p.y) / (d || 1);
  p.vx = p.slideDirX * 300;
  p.vy = p.slideDirY * 300;
  const chance = clamp(1.2 - d / 55, 0.15, 0.92);
  if (match.rand() < chance) {
    b.owner = p.id;
    b.lastTouch = p.team;
    b.vx = 0;
    b.vy = 0;
    b.height = 0;
    b.chipFlight = false;
    carrier.stumble = 0.45;
    match.passTarget = -1;
    p.tacklesWon += 1;
    match.tacklesWon[p.team] += 1;
    chargeMomentum(match, p.team, 0.14);
    setCommentary(match, `Crunching tackle! ${p.name} wins it back for ${teamName(match, p.team)}.`);
    match.events.push('tackle');
    if (p.team === 0) match.controlledId = p.id;
  } else {
    p.stumble = 0.55;
    match.events.push('whiff');
    // A mistimed slide that takes the player instead of the
    // ball is a foul: free kick to the fouled team where the
    // carrier went down, and a yellow card on repeat offences.
    if (match.rand() < FOUL_CHANCE_ON_WHIFF) {
      awardFreeKickForFoul(match, p, carrier);
    }
  }
}

// The referee stops play for a foul: the fouled team restarts
// with a free kick at the spot, opponents must retreat behind
// the wall distance, and a repeat offender goes in the book.
export function awardFreeKickForFoul(match, tackler, carrier) {
  match.fouls[tackler.team] += 1;
  tackler.foulsCommitted += 1;
  carrier.stumble = 0.7;
  match.events.push('whistle', 'foul');
  if (tackler.foulsCommitted >= 2 && !tackler.yellow) {
    tackler.yellow = true;
    setCommentary(match, `Foul by ${tackler.name} — and the referee shows a yellow card! Free kick to ${teamName(match, carrier.team)}.`);
  } else {
    setCommentary(match, `Foul! ${tackler.name} mistimes the slide. Free kick to ${teamName(match, carrier.team)}.`);
  }
  setupRestart(match, 'freekick', carrier.team, carrier.x, carrier.y);
}

function keeperLogic(match, p, dt) {
  const b = match.ball;
  const ownGoalX = TEAMS[p.team].goalX;
  const dir = TEAMS[p.team].attackDir;
  const lineX = ownGoalX + dir * 17;
  const ballThreat = Math.abs(b.x - ownGoalX) < 330;
  let targetY = CENTER_Y + (b.y - CENTER_Y) * (ballThreat ? 0.9 : 0.45);
  targetY = clamp(targetY, GOAL_TOP - 16, GOAL_BOTTOM + 16);
  let targetX = lineX;
  let speedBoost = 1;
  // Step out a little when the ball is far away, rush a loose ball
  // that rolls into the box.
  if (!ballThreat) targetX = ownGoalX + dir * 34;
  if (b.owner < 0 && Math.abs(b.x - ownGoalX) < 120 && Math.abs(b.y - CENTER_Y) < 130) {
    targetX = b.x;
    targetY = b.y;
  }
  // Read a shot in flight: once it enters reaction range, dive
  // toward where the ball will cross the keeper's line. A quicker
  // keeper reacts from farther out, which is what keeps scorelines
  // honest instead of every strike flying in.
  const ballSpeed = Math.hypot(b.vx, b.vy);
  const towardMe = (ownGoalX === PITCH.left && b.vx < -60) || (ownGoalX === PITCH.right && b.vx > 60);
  if (b.owner < 0 && towardMe && ballSpeed > 240) {
    const distToLine = Math.abs(b.x - lineX);
    const reactRange = 272 * (p.team === 1 ? match.diff.keeperSpeed : 1);
    if (distToLine < reactRange) {
      const t = distToLine / Math.max(60, Math.abs(b.vx));
      targetY = clamp(b.y + b.vy * t, GOAL_TOP - 10, GOAL_BOTTOM + 10);
      targetX = lineX;
      speedBoost = 1.38;
      // Committing to the shot puts the keeper into a real dive:
      // the body stretches sideways toward the predicted crossing
      // point and stays down a beat after the attempt.
      if (Math.abs(targetY - p.y) > 14) {
        p.diveT = Math.max(p.diveT, 0.55);
        p.diveDirY = Math.sign(targetY - p.y);
      }
    }
  }
  // A keeper still down from a dive scrambles back up slowly,
  // which is what makes rebounds dangerous.
  const downFactor = p.diveT > 0.25 ? 0.5 : 1;
  const kSpeed = KEEPER_SPEED * (p.team === 1 ? match.diff.keeperSpeed : 1) * speedBoost * downFactor * ratingSpeedFactor(p);
  moveToward(p, targetX, targetY, kSpeed, dt);
  // Distribution: a keeper holding the ball rolls it to a defender.
  if (b.owner === p.id) {
    p.holdT += dt;
    if (p.holdT > 0.7) {
      p.holdT = 0;
      const mate = bestPassTarget(match, p, p.x + dir * 200, p.y + (match.rand() - 0.5) * 160);
      if (mate) {
        match.passTarget = mate.id;
        kickBall(match, p, mate.x + mate.vx * 0.3, mate.y + mate.vy * 0.3, 400, 'pass');
      }
    }
  }
}

function aiCarrier(match, p, dt) {
  const b = match.ball;
  const gx = goalMouthX(p.team);
  const keeper = match.players[(1 - p.team) * 5];
  const cornerY = keeper.y < CENTER_Y ? GOAL_BOTTOM - 12 : GOAL_TOP + 12;
  const dGoal = dist(p.x, p.y, gx, CENTER_Y);
  // The AI spends a full momentum meter as soon as it carries
  // the ball into the attacking half.
  if (match.momentum[p.team] >= 0.99) activateMomentumSurge(match, p.team);
  // A keeper stranded off the line invites the chip.
  const keeperOffLine = Math.abs(keeper.x - TEAMS[keeper.team].goalX) > 30;
  if (dGoal < 300 && keeperOffLine && match.rand() < dt * 0.5) {
    chipShotOverKeeper(match, p, gx, cornerY);
    return;
  }
  // Sometimes the carrier slides a through ball instead of
  // dribbling into the press.
  if (dGoal > 300 && match.rand() < dt * 0.35) {
    if (playThroughBallIntoSpace(match, p)) return;
  }
  // Shoot when in range, more eagerly on higher difficulties.
  // The range is generous so an AI attack actually ends in an
  // attempt instead of dribbling into the press every time.
  if (dGoal < 345 && match.rand() < dt * 2.3 * match.diff.aiReact + 0.002) {
    const err = (match.rand() - 0.5) * 2 * ratingShotError(p, match.diff.shotError);
    kickBall(match, p, gx, cornerY + err, 690 + match.rand() * 200, 'shot');
    return;
  }
  // Pass when a defender closes in.
  let nearestOpp = Infinity;
  for (const q of match.players) {
    if (q.team !== p.team) nearestOpp = Math.min(nearestOpp, dist(p.x, p.y, q.x, q.y));
  }
  if (nearestOpp < 58 && match.rand() < dt * 2.2) {
    const mate = bestPassTarget(match, p, gx, CENTER_Y + (match.rand() - 0.5) * 200);
    if (mate) {
      match.passTarget = mate.id;
      kickBall(match, p, mate.x + mate.vx * 0.35, mate.y + mate.vy * 0.35, 450, 'pass');
      return;
    }
  }
  // Dribble at the far corner, weaving a little, at close to full
  // pace so a breakaway can outrun the recovering press.
  const weave = Math.sin(match.elapsed * 2.1 + p.id * 1.7) * 46;
  moveToward(p, gx, cornerY + weave * 0.4, PLAYER_SPEED * match.diff.aiSpeed * 1.0, dt);
  void b;
}

function aiOutfield(match, p, dt) {
  const b = match.ball;
  const legs = 0.86 + p.stamina * 0.14;
  const speed = PLAYER_SPEED * match.diff.aiSpeed * momentumSpeedFactor(match, p.team) * legs * ratingSpeedFactor(p);
  const carrier = b.owner >= 0 ? match.players[b.owner] : null;
  // Formation anchor slides with the ball so the team stays compact.
  const shiftX = (b.x - CENTER_X) * 0.2;
  const shiftY = (b.y - CENTER_Y) * 0.14;
  const anchorX = p.homeX + shiftX;
  const anchorY = p.homeY + shiftY;

  if (carrier && carrier.id === p.id) {
    aiCarrier(match, p, dt);
    return;
  }
  if (match.passTarget === p.id && b.owner < 0) {
    moveToward(p, b.x + b.vx * 0.12, b.y + b.vy * 0.12, speed * 1.05, dt);
    return;
  }
  if (carrier && carrier.team !== p.team) {
    // The closest outfielder presses; the next contains goal-side.
    const mates = match.players.filter((q) => q.team === p.team && q.role !== 'GK');
    const sorted = mates.slice().sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
    if (sorted[0] && sorted[0].id === p.id) {
      moveToward(p, carrier.x, carrier.y, speed * match.diff.press, dt);
      if (dist(p.x, p.y, carrier.x, carrier.y) < 34 && match.rand() < dt * 3 * match.diff.aiReact) {
        tryTackle(match, p);
      }
      return;
    }
    if (sorted[1] && sorted[1].id === p.id) {
      const gx = TEAMS[p.team].goalX;
      moveToward(p, (carrier.x + gx) / 2, (carrier.y + CENTER_Y) / 2, speed * 0.9, dt);
      return;
    }
    moveToward(p, anchorX, anchorY, speed * 0.85, dt);
    return;
  }
  if (carrier && carrier.team === p.team) {
    // Support: push up into space ahead of the ball.
    const dir = TEAMS[p.team].attackDir;
    const tx = clamp(anchorX + dir * 60, PITCH.left + 20, PITCH.right - 20);
    moveToward(p, tx, anchorY, speed * 0.9, dt);
    return;
  }
  // Loose ball: the nearest player of each team hunts it.
  const mates = match.players.filter((q) => q.team === p.team && q.role !== 'GK');
  const sorted = mates.slice().sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
  if (sorted[0] && sorted[0].id === p.id) {
    moveToward(p, b.x + b.vx * 0.15, b.y + b.vy * 0.15, speed * 1.02, dt);
    return;
  }
  moveToward(p, anchorX, anchorY, speed * 0.85, dt);
}

function controlledLogic(match, p, input, dt) {
  const b = match.ball;
  // Aim facing: the mouse point steers the shot and the pass.
  const adx = input.aimX - p.x;
  const ady = input.aimY - p.y;
  const al = Math.hypot(adx, ady);
  if (al > 6) {
    p.faceX = adx / al;
    p.faceY = ady / al;
  }
  if (input.momentumPressed) activateMomentumSurge(match, 0);
  const mag = Math.hypot(input.mx, input.my);
  let speed = PLAYER_SPEED * momentumSpeedFactor(match, 0);
  if (input.sprint && p.stamina > 0.02 && mag > 0.1) {
    speed = SPRINT_SPEED;
    p.stamina = clamp(p.stamina - dt * 0.32, 0, 1);
  } else {
    p.stamina = clamp(p.stamina + dt * 0.16, 0, 1);
  }
  if (p.stumble > 0) speed *= 0.35;
  if (mag > 0.08) {
    p.vx = (input.mx / mag) * speed * Math.min(1, mag);
    p.vy = (input.my / mag) * speed * Math.min(1, mag);
    if (al <= 6) {
      p.faceX = input.mx / mag;
      p.faceY = input.my / mag;
    }
  } else {
    p.vx *= 0.75;
    p.vy *= 0.75;
  }
  if (b.owner === p.id) {
    if (input.shootHeld) {
      match.charge = clamp(match.charge + dt * 1.5, 0, 1);
    }
    if (input.shootReleased) {
      const power = input.powerOverride != null ? input.powerOverride : Math.max(0.25, match.charge);
      kickBall(match, p, input.aimX, input.aimY, 360 + 560 * power, 'shot');
      match.charge = 0;
    } else if (input.chipPressed) {
      chipShotOverKeeper(match, p, input.aimX, input.aimY);
      match.charge = 0;
    } else if (input.throughPressed) {
      playThroughBallIntoSpace(match, p);
      match.charge = 0;
    } else if (input.passPressed) {
      const mate = bestPassTarget(match, p, input.aimX, input.aimY);
      if (mate) {
        match.passTarget = mate.id;
        kickBall(match, p, mate.x + mate.vx * 0.35, mate.y + mate.vy * 0.35, 460, 'pass');
      }
      match.charge = 0;
    }
  } else {
    match.charge = 0;
    if (input.tacklePressed) tryTackle(match, p);
  }
}

function switchControlled(match) {
  const b = match.ball;
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== 0 || p.role === 'GK') continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) match.controlledId = best.id;
}

function ballPhysics(match, dt) {
  const b = match.ball;
  if (b.owner >= 0) {
    const o = match.players[b.owner];
    const bob = Math.sin(o.walk * 2.2) * 2;
    b.x = o.x + o.faceX * (PLAYER_R + BALL_R - 3) + -o.faceY * bob * 0.3;
    b.y = o.y + o.faceY * (PLAYER_R + BALL_R - 3) + o.faceX * bob * 0.3;
    b.vx = o.vx;
    b.vy = o.vy;
    b.angle += Math.hypot(o.vx, o.vy) * dt * 0.05;
    match.possession[o.team] += dt;
    // A shot trail must fade even after somebody collects the
    // ball, or ghost dots hang in midfield.
    for (const t of b.trail) t.life -= dt;
    b.trail = b.trail.filter((t) => t.life > 0);
    return;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // A chipped ball arcs: height rises, hangs, then drops back to
  // the turf, and nobody can control it while it sails overhead.
  if (b.height > 0 || b.vHeight > 0) {
    b.height += b.vHeight * dt;
    b.vHeight -= 620 * dt;
    if (b.height <= 0) {
      b.height = 0;
      b.vHeight = 0;
      b.chipFlight = false;
    }
  }
  const damp = Math.exp(-1.15 * dt);
  b.vx *= damp;
  b.vy *= damp;
  if (Math.hypot(b.vx, b.vy) < 9) {
    b.vx = 0;
    b.vy = 0;
  }
  b.angle += Math.hypot(b.vx, b.vy) * dt * 0.06;
  // Trail for hard shots, kept short and cheap.
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 300) {
    b.trail.push({ x: b.x, y: b.y, life: 0.3 });
    if (b.trail.length > 20) b.trail.shift();
  }
  for (const t of b.trail) t.life -= dt;
  b.trail = b.trail.filter((t) => t.life > 0);
  // Posts are small circles the ball bounces off.
  const posts = [
    [PITCH.left, GOAL_TOP], [PITCH.left, GOAL_BOTTOM],
    [PITCH.right, GOAL_TOP], [PITCH.right, GOAL_BOTTOM],
  ];
  for (const [px, py] of posts) {
    const d = dist(b.x, b.y, px, py);
    if (d < POST_R + BALL_R && d > 0.01) {
      const nx = (b.x - px) / d;
      const ny = (b.y - py) / d;
      const dot = b.vx * nx + b.vy * ny;
      b.vx = (b.vx - 2 * dot * nx) * 0.72;
      b.vy = (b.vy - 2 * dot * ny) * 0.72;
      b.x = px + nx * (POST_R + BALL_R + 0.5);
      b.y = py + ny * (POST_R + BALL_R + 0.5);
      setCommentary(match, 'Off the post! The rooftop gasps as it bounces away.');
      match.events.push('post');
    }
  }
  // Pickups and keeper saves.
  let nearest = null;
  let nearestD = Infinity;
  for (const p of match.players) {
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < nearestD) {
      nearestD = d;
      nearest = p;
    }
  }
  // Keepers reach farther than outfielders: outstretched gloves
  // cover a wider circle around the goal line, and a full dive
  // stretches that circle farther still. A ball still high on its
  // chip arc sails over everybody.
  const diveReach = nearest && nearest.role === 'GK' && nearest.diveT > 0.2 ? 5 : 0;
  const ratingReach = nearest && nearest.role === 'GK' ? Math.max(0, (nearest.rating - 82) * 0.7) : 0;
  const reach = nearest && nearest.role === 'GK' ? PLAYER_R + BALL_R + 8 + diveReach + ratingReach : PLAYER_R + BALL_R + 3;
  if (nearest && nearestD < reach && b.height < 26) {
    const speed = Math.hypot(b.vx, b.vy);
    if (nearest.role === 'GK') {
      const towardGoal = (TEAMS[nearest.team].goalX === PITCH.left && b.vx < -40) ||
        (TEAMS[nearest.team].goalX === PITCH.right && b.vx > 40);
      if (speed > 285 && towardGoal) {
        // Parry: push the ball wide and away from goal.
        const dir = TEAMS[nearest.team].attackDir;
        // A save made right on the line often spins behind for
        // a corner; a save farther out clears upfield instead.
        const nearLine = Math.abs(b.x - TEAMS[nearest.team].goalX) < 78;
        b.vx = nearLine ? -dir * (50 + match.rand() * 70) : dir * (280 + match.rand() * 190);
        b.vy = (b.y < CENTER_Y ? -1 : 1) * (nearLine ? 330 + match.rand() * 180 : 210 + match.rand() * 230);
        if (b.isShot) {
          match.shotsOnTarget[1 - nearest.team] += 1;
          nearest.savesMade += 1;
          match.saves[nearest.team] += 1;
        }
        b.isShot = false;
        b.lastTouch = nearest.team;
        nearest.diveT = Math.max(nearest.diveT, 0.5);
        // A sparkle burst marks the gloves at the moment of the
        // save so the stop reads even in a still frame.
        match.saveFlash = { x: b.x, y: b.y, t: 0.55 };
        chargeMomentum(match, nearest.team, 0.15);
        setCommentary(match, `What a save! ${nearest.name} flies across goal for ${teamName(match, nearest.team)}!`);
        match.events.push('save');
        return;
      }
      b.owner = nearest.id;
      b.lastTouch = nearest.team;
      nearest.holdT = 0;
      match.passTarget = -1;
      if (towardGoal && speed > 150 && b.isShot) {
        nearest.savesMade += 1;
        match.saves[nearest.team] += 1;
        match.shotsOnTarget[1 - nearest.team] += 1;
        chargeMomentum(match, nearest.team, 0.1);
        match.saveFlash = { x: b.x, y: b.y, t: 0.4 };
        setCommentary(match, `Held! Safe hands from ${nearest.name} in the ${teamName(match, nearest.team)} goal.`);
      }
      b.isShot = false;
      match.events.push('catch');
      return;
    }
    if (speed < 360) {
      b.owner = nearest.id;
      b.lastTouch = nearest.team;
      b.isShot = false;
      match.passTarget = -1;
      if (nearest.team === 0) match.controlledId = nearest.id;
      return;
    }
    // A fast ball ricochets off an outfielder's shin.
    b.vx *= -0.35;
    b.vy = b.vy * 0.4 + (match.rand() - 0.5) * 160;
    b.lastTouch = nearest.team;
  }
}

function spawnConfetti(match, team) {
  const colors = team === 0
    ? ['#17c3b2', '#f4fbff', '#ffd23f', '#7bf1d3']
    : ['#ff6b5e', '#ffd23f', '#f4fbff', '#ffb3ab'];
  // Confetti rains around the goal that was just scored, where
  // the broadcast camera is already looking.
  const focusX = match.state === 'shootout' || match.lastGoalTeam >= 0
    ? goalMouthX(team)
    : CENTER_X;
  for (let i = 0; i < 90; i++) {
    match.confetti.push({
      x: clamp(focusX + (match.rand() - 0.5) * 520, PITCH.left - 40, PITCH.right + 40),
      y: 150 + match.rand() * 60,
      vx: (match.rand() - 0.5) * 90,
      vy: 60 + match.rand() * 150,
      rot: match.rand() * 6.28,
      vr: (match.rand() - 0.5) * 9,
      size: 4 + match.rand() * 5,
      color: colors[Math.floor(match.rand() * colors.length)],
      life: 2.2 + match.rand(),
    });
  }
}

function onGoal(match, scoringTeam) {
  match.score[scoringTeam] += 1;
  match.lastGoalTeam = scoringTeam;
  match.state = 'goal';
  match.stateT = 2.4;
  match.charge = 0;
  // Credit the scorer, shake the net that was beaten, and leave
  // the conceding keeper on the turf after the dive.
  const scorer = match.players[match.lastKickerId];
  if (scorer && scorer.team === scoringTeam) {
    scorer.goals += 1;
    if (match.ball.isShot) match.shotsOnTarget[scoringTeam] += 1;
    match.ball.isShot = false;
    scorer.celebrateT = 2.2;
    match.lastScorerId = scorer.id;
    match.scorers.push({ team: scoringTeam, num: scorer.num, name: scorer.name, clock: Math.round(match.elapsed) });
    setCommentary(match, `GOAL! ${scorer.name} scores for ${teamName(match, scoringTeam)}!`);
  } else {
    match.lastScorerId = -1;
    setCommentary(match, `GOAL for ${teamName(match, scoringTeam)}! The net ripples!`);
  }
  match.netShake[1 - scoringTeam] = 1;
  // The broadcast camera shudders for a beat as the net bulges.
  match.shakeT = 0.55;
  const beatenKeeper = match.players[(1 - scoringTeam) * 5];
  beatenKeeper.diveT = Math.max(beatenKeeper.diveT, 1.1);
  chargeMomentum(match, scoringTeam, 0.3);
  spawnConfetti(match, scoringTeam);
  match.events.push('goal', 'whistle', 'cheer');
  // Settle the ball inside the net.
  const b = match.ball;
  const gx = goalMouthX(scoringTeam);
  b.x = gx + (scoringTeam === 0 ? GOAL_DEPTH * 0.55 : -GOAL_DEPTH * 0.55);
  b.vx = 0;
  b.vy = 0;
}

function setupRestart(match, kind, team, x, y) {
  match.state = 'restart';
  match.stateT = 1.0;
  match.restartKind = kind;
  match.restartTeam = team;
  match.restartX = x;
  match.restartY = y;
  match.ball.x = x;
  match.ball.y = y;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.owner = -1;
  match.ball.trail.length = 0;
  match.charge = 0;
  // Nearest outfielder of the restarting team takes it; a goal kick
  // goes to the keeper.
  if (kind === 'goalkick') {
    match.takerId = team * 5;
  } else {
    let best = null;
    let bestD = Infinity;
    for (const p of match.players) {
      if (p.team !== team || p.role === 'GK') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    match.takerId = best ? best.id : team * 5 + 4;
  }
  match.events.push('whistle');
}

function checkBounds(match) {
  const b = match.ball;
  if (b.owner >= 0) return;
  const inMouth = b.y > GOAL_TOP && b.y < GOAL_BOTTOM;
  if (b.x < PITCH.left - BALL_R * 0.4) {
    if (inMouth) {
      onGoal(match, 1);
    } else if (b.lastTouch === 1) {
      setupRestart(match, 'goalkick', 0, PITCH.left + 26, CENTER_Y);
    } else {
      const cy = b.y < CENTER_Y ? PITCH.top + 10 : PITCH.bottom - 10;
      match.corners[1] += 1;
      setCommentary(match, `Corner to ${teamName(match, 1)}. Everyone up for this one.`);
      setupRestart(match, 'corner', 1, PITCH.left + 12, cy);
    }
    return;
  }
  if (b.x > PITCH.right + BALL_R * 0.4) {
    if (inMouth) {
      onGoal(match, 0);
    } else if (b.lastTouch === 0) {
      setupRestart(match, 'goalkick', 1, PITCH.right - 26, CENTER_Y);
    } else {
      const cy = b.y < CENTER_Y ? PITCH.top + 10 : PITCH.bottom - 10;
      match.corners[0] += 1;
      setCommentary(match, `Corner to ${teamName(match, 0)}. A chance to load the box.`);
      setupRestart(match, 'corner', 0, PITCH.right - 12, cy);
    }
    return;
  }
  if (b.y < PITCH.top - BALL_R * 0.4 || b.y > PITCH.bottom + BALL_R * 0.4) {
    const team = b.lastTouch === 0 ? 1 : 0;
    const y = b.y < CENTER_Y ? PITCH.top + 8 : PITCH.bottom - 8;
    setupRestart(match, 'throwin', team, clamp(b.x, PITCH.left + 16, PITCH.right - 16), y);
  }
}

function updateConfetti(match, dt) {
  for (const c of match.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 130 * dt;
    c.rot += c.vr * dt;
    c.life -= dt;
  }
  match.confetti = match.confetti.filter((c) => c.life > 0 && c.y < 740);
}

function sanity(match) {
  const b = match.ball;
  if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) {
    b.x = CENTER_X;
    b.y = CENTER_Y;
    b.vx = 0;
    b.vy = 0;
    b.owner = -1;
  }
  for (const p of match.players) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
    }
  }
}

// A drawn cup tie is settled from the penalty spot: five kicks
// each, then sudden death. Every kick is taken at the right-hand
// goal so the broadcast camera can sit tight on the drama.
export function startPenaltyShootout(match) {
  match.state = 'shootout';
  match.shootout = {
    round: 0,
    turn: 0,
    score: [0, 0],
    kicks: [[], []],
    phase: 'aim',
    phaseT: 0,
    targetY: CENTER_Y,
    keeperGuessY: CENTER_Y,
    autoKeeperGuessY: CENTER_Y,
    lastResult: '',
    lastKickerTeam: 0,
  };
  match.events.push('whistle');
  setCommentary(match, 'Level at full time — this cup tie goes to penalties!');
  setupPenaltyKick(match);
}

function penaltyShooter(match, team) {
  // Strikers first, then work back through the team.
  const order = [4, 3, 2, 1, 0];
  const slot = order[match.shootout.kicks[team].length % order.length];
  return match.players[team * 5 + slot];
}

function setupPenaltyKick(match) {
  const s = match.shootout;
  const spotX = PITCH.right - 108;
  const shooter = penaltyShooter(match, s.turn);
  const keeper = match.players[(1 - s.turn) * 5];
  s.phase = 'aim';
  s.phaseT = 0;
  s.lastResult = '';
  s.keeperGuessY = CENTER_Y;
  // The autopilot's keeper guess for this kick, picked now so it
  // stays steady through the aim phase.
  s.autoKeeperGuessY = CENTER_Y + (match.rand() < 0.5 ? -42 : 42);
  match.ball.x = spotX;
  match.ball.y = CENTER_Y;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.owner = -1;
  match.ball.trail.length = 0;
  match.ball.height = 0;
  match.ball.chipFlight = false;
  match.ball.isShot = false;
  match.charge = 0;
  // Everyone else watches from the halfway line.
  let watchIdx = 0;
  for (const p of match.players) {
    p.vx = 0;
    p.vy = 0;
    p.diveT = 0;
    p.slideT = 0;
    if (p.id === shooter.id) {
      p.x = spotX - 30;
      p.y = CENTER_Y + 14;
      p.faceX = 1;
      p.faceY = 0;
    } else if (p.id === keeper.id) {
      p.x = PITCH.right - 16;
      p.y = CENTER_Y;
      p.faceX = -1;
      p.faceY = 0;
    } else {
      // The watching line stands at the edge of the box, inside
      // the tight shootout camera frame.
      p.x = PITCH.right - 420 + (watchIdx % 4) * 10;
      p.y = PITCH.top + 84 + watchIdx * 36;
      p.faceX = 1;
      p.faceY = 0;
      watchIdx += 1;
    }
  }
  match.controlledId = s.turn === 0 ? shooter.id : keeper.id;
  setCommentary(match, `Penalty ${s.kicks[0].length + s.kicks[1].length + 1}: ${shooter.name} steps up for ${teamName(match, s.turn)}.`);
}

function keeperGuessForKick(match, input, targetY) {
  const s = match.shootout;
  if (s.turn === 1) {
    // The human keeper dives where the movement keys point.
    const my = clamp(input.my || 0, -1, 1);
    return CENTER_Y + my * 46;
  }
  // The CPU keeper reads the kick with a difficulty-scaled
  // chance of picking the right corner.
  const side = targetY < CENTER_Y ? -1 : 1;
  const readChance = 0.28 + match.difficulty * 0.13;
  const r = match.rand();
  if (r < readChance) return CENTER_Y + side * 42;
  if (r > 0.88) return CENTER_Y;
  return CENTER_Y - side * 42;
}

function takePenaltyKick(match, targetY, speed) {
  const s = match.shootout;
  const shooter = penaltyShooter(match, s.turn);
  const keeper = match.players[(1 - s.turn) * 5];
  s.targetY = targetY;
  s.phase = 'flight';
  s.phaseT = 0;
  s.lastKickerTeam = s.turn;
  kickBall(match, shooter, PITCH.right + 14, targetY, speed, 'shot');
  keeper.diveT = 0.62;
  keeper.diveDirY = Math.sign(s.keeperGuessY - CENTER_Y) || 1;
  match.events.push('whistle');
}

function resolvePenaltyKick(match, result) {
  const s = match.shootout;
  const shooter = penaltyShooter(match, s.turn);
  const keeper = match.players[(1 - s.turn) * 5];
  s.kicks[s.turn].push(result);
  s.lastResult = result;
  s.phase = 'result';
  s.phaseT = 0;
  if (result === 'goal') {
    s.score[s.turn] += 1;
    match.netShake[1] = 1;
    match.shakeT = 0.5;
    shooter.celebrateT = 1.4;
    spawnConfetti(match, s.turn);
    match.events.push('goal', 'cheer');
    setCommentary(match, `${shooter.name} buries it! ${teamName(match, s.turn)} lead the shootout ${s.score[0]}-${s.score[1]}.`);
  } else if (result === 'saved') {
    keeper.celebrateT = 1.2;
    match.events.push('save', 'cheer');
    setCommentary(match, `SAVED! ${keeper.name} reads ${shooter.name} and keeps it out!`);
  } else {
    match.events.push('whiff');
    setCommentary(match, `${shooter.name} drags it wide! The shootout stays ${s.score[0]}-${s.score[1]}.`);
  }
}

// Best of five, then sudden death; a coin toss after ten rounds
// guarantees the shootout always ends.
function shootoutDecided(match) {
  const s = match.shootout;
  const taken = [s.kicks[0].length, s.kicks[1].length];
  if (taken[0] <= 5 && taken[1] <= 5) {
    if (s.score[0] > s.score[1] + (5 - taken[1])) return 0;
    if (s.score[1] > s.score[0] + (5 - taken[0])) return 1;
    if (taken[0] < 5 || taken[1] < 5) return -1;
  }
  if (taken[0] === taken[1]) {
    if (s.score[0] !== s.score[1]) return s.score[0] > s.score[1] ? 0 : 1;
    if (taken[0] >= 10) return match.rand() < 0.5 ? 0 : 1;
  }
  return -1;
}

function stepShootout(match, dt, input) {
  const s = match.shootout;
  const b = match.ball;
  match.elapsed += dt;
  s.phaseT += dt;
  const shooter = penaltyShooter(match, s.turn);
  const keeper = match.players[(1 - s.turn) * 5];
  if (s.phase === 'aim') {
    // The keeper shuffles on the line; the taker waits over the
    // ball. The human aims with the mouse and releases to strike;
    // the CPU taker picks a corner after a short run-up pause.
    keeper.y = CENTER_Y + Math.sin(s.phaseT * 3.2) * 7;
    keeper.x = PITCH.right - 16;
    shooter.faceX = 1;
    shooter.faceY = 0;
    if (s.turn === 0) {
      if (input.shootHeld) match.charge = clamp(match.charge + dt * 1.4, 0, 1);
      if (input.shootReleased || s.phaseT > 5) {
        const power = input.powerOverride != null ? input.powerOverride : Math.max(0.35, match.charge);
        let targetY = clamp(input.aimY, GOAL_TOP + 4, GOAL_BOTTOM - 4);
        // Overhit penalties can sail wide of the post.
        if (power > 0.9) targetY += (match.rand() - 0.5) * 46;
        s.keeperGuessY = keeperGuessForKick(match, input, targetY);
        match.charge = 0;
        takePenaltyKick(match, targetY, 640 + 330 * power);
      }
    } else if (s.phaseT > 1.15) {
      const corner = match.rand() < 0.5 ? GOAL_TOP + 10 + match.rand() * 14 : GOAL_BOTTOM - 10 - match.rand() * 14;
      const err = (match.rand() - 0.5) * 2 * ratingShotError(shooter, match.diff.shotError * 0.65);
      const targetY = clamp(corner + err, GOAL_TOP - 16, GOAL_BOTTOM + 16);
      s.keeperGuessY = keeperGuessForKick(match, input, targetY);
      takePenaltyKick(match, targetY, 760 + match.rand() * 120);
    }
    for (const p of match.players) integratePlayer(match, p, dt);
    return;
  }
  if (s.phase === 'flight') {
    moveToward(keeper, PITCH.right - 16, s.keeperGuessY, KEEPER_SPEED * 1.55 * ratingSpeedFactor(keeper), dt);
    for (const p of match.players) integratePlayer(match, p, dt);
    ballPhysics(match, dt);
    const speed = Math.hypot(b.vx, b.vy);
    if (match.events.includes('save') || match.events.includes('catch')) {
      resolvePenaltyKick(match, 'saved');
    } else if (b.x > PITCH.right + 3) {
      resolvePenaltyKick(match, b.y > GOAL_TOP && b.y < GOAL_BOTTOM ? 'goal' : 'miss');
    } else if (b.y < PITCH.top - 6 || b.y > PITCH.bottom + 6 || s.phaseT > 1.7 || (speed < 30 && s.phaseT > 0.5)) {
      resolvePenaltyKick(match, b.lastTouch === keeper.team ? 'saved' : 'miss');
    }
    return;
  }
  // Result beat: let the celebration or the despair play out,
  // then either crown a winner or set up the next kick.
  updateConfetti(match, dt);
  for (const p of match.players) {
    p.walk += dt * (p.celebrateT > 0 ? 9 : 2);
    p.vx *= 0.9;
    p.vy *= 0.9;
    integratePlayer(match, p, dt);
  }
  if (s.phaseT > 1.15) {
    const winner = shootoutDecided(match);
    if (winner >= 0) {
      match.shootoutWinner = winner;
      match.state = 'fulltime';
      match.events.push('whistle', 'fulltime', 'cheer');
      spawnConfetti(match, winner);
      setCommentary(match, `${teamName(match, winner)} win the shootout ${s.score[0]}-${s.score[1]}!`);
    } else {
      s.turn = 1 - s.turn;
      if (s.turn === 0) s.round += 1;
      setupPenaltyKick(match);
    }
  }
}

export function stepMatch(match, dt, input) {
  match.events.length = 0;
  if (match.shakeT > 0) match.shakeT = Math.max(0, match.shakeT - dt);
  if (match.saveFlash) {
    match.saveFlash.t -= dt;
    if (match.saveFlash.t <= 0) match.saveFlash = null;
  }
  if (match.state === 'shootout') {
    stepShootout(match, dt, input);
    return;
  }
  if (match.state === 'menu') {
    match.menuT += dt;
    for (const p of match.players) {
      p.walk += dt * 2;
      p.vx = 0;
      p.vy = 0;
    }
    return;
  }
  if (match.state === 'countdown') {
    match.stateT -= dt;
    for (const p of match.players) integratePlayer(match, p, dt);
    ballPhysics(match, dt);
    if (match.stateT <= 0) {
      match.state = 'play';
      match.events.push('whistle');
    }
    return;
  }
  if (match.state === 'goal') {
    match.stateT -= dt;
    for (let t = 0; t < 2; t++) {
      if (match.netShake[t] > 0) match.netShake[t] = Math.max(0, match.netShake[t] - dt * 0.55);
    }
    updateConfetti(match, dt);
    for (const p of match.players) {
      p.walk += dt * (p.team === match.lastGoalTeam ? 9 : 2);
      if (p.id === match.lastScorerId) {
        // The scorer wheels away toward the centre circle with
        // arms raised instead of drifting into the goal frame.
        moveToward(p, CENTER_X + (p.x < CENTER_X ? -60 : 60), p.y, 170, dt);
      } else {
        p.vx *= 0.9;
        p.vy *= 0.9;
      }
      integratePlayer(match, p, dt);
    }
    if (match.stateT <= 0) {
      lineUp(match, 1 - match.lastGoalTeam);
      match.state = 'countdown';
      match.stateT = 0.9;
    }
    return;
  }
  if (match.state === 'restart') {
    match.stateT -= dt;
    for (const p of match.players) {
      if (p.id === match.takerId) {
        moveToward(p, match.restartX, match.restartY, PLAYER_SPEED * 1.1, dt);
      } else if (p.role === 'GK') {
        keeperLogic(match, p, dt);
      } else if (match.restartKind === 'freekick' && p.team !== match.restartTeam) {
        // Defenders retreat behind the free-kick wall distance
        // and line up between the ball and their goal.
        const d = dist(p.x, p.y, match.restartX, match.restartY);
        if (d < FREE_KICK_WALL_DISTANCE) {
          const gx = TEAMS[p.team].goalX;
          moveToward(p, (match.restartX + gx) / 2, p.y + (p.slot % 2 === 0 ? -26 : 26), PLAYER_SPEED * 1.05, dt);
        } else {
          moveToward(p, p.homeX, p.homeY, PLAYER_SPEED * 0.8, dt);
        }
      } else {
        moveToward(p, p.homeX, p.homeY, PLAYER_SPEED * 0.8, dt);
      }
      integratePlayer(match, p, dt);
    }
    if (match.stateT <= 0) {
      match.ball.owner = match.takerId;
      match.ball.lastTouch = match.restartTeam;
      if (match.restartTeam === 0) match.controlledId = match.takerId;
      match.state = 'play';
      match.events.push('whistle');
    }
    return;
  }
  if (match.state === 'fulltime') {
    updateConfetti(match, dt);
    for (const p of match.players) {
      p.walk += dt * 3;
      p.vx *= 0.9;
      p.vy *= 0.9;
      integratePlayer(match, p, dt);
    }
    return;
  }
  // Live play.
  match.elapsed += dt;
  match.timeLeft -= dt;
  for (let t = 0; t < 2; t++) {
    if (match.momentumSurge[t] > 0) match.momentumSurge[t] -= dt;
    if (match.netShake[t] > 0) match.netShake[t] = Math.max(0, match.netShake[t] - dt * 0.7);
  }
  if (match.commentaryT > 0) match.commentaryT -= dt;
  if (match.timeLeft <= 0) {
    match.timeLeft = 0;
    // A drawn cup tie cannot end level: penalties decide who
    // advances. Friendly draws simply share the honours.
    if (match.mode === 'cup' && match.score[0] === match.score[1]) {
      startPenaltyShootout(match);
      return;
    }
    match.state = 'fulltime';
    match.events.push('whistle', 'fulltime');
    if (match.score[0] !== match.score[1]) {
      spawnConfetti(match, match.score[0] > match.score[1] ? 0 : 1);
    }
    return;
  }
  if (input.switchPressed) switchControlled(match);
  for (const p of match.players) {
    if (p.id === match.controlledId) {
      controlledLogic(match, p, input, dt);
    } else if (p.role === 'GK') {
      keeperLogic(match, p, dt);
    } else {
      aiOutfield(match, p, dt);
    }
  }
  for (const p of match.players) integratePlayer(match, p, dt);
  ballPhysics(match, dt);
  checkBounds(match);
  updateConfetti(match, dt);
  sanity(match);
}

// An autopilot that plays the controlled player through the same
// input shape a human uses. Staged screenshots and the Node test
// both drive the match with this, so every staged frame is a real
// reachable moment of play.
export function autopilotInput(match) {
  const me = match.players[match.controlledId];
  const b = match.ball;
  const keeper = match.players[5];
  const cornerY = keeper.y < CENTER_Y ? GOAL_BOTTOM - 14 : GOAL_TOP + 14;
  const input = {
    mx: 0, my: 0,
    aimX: PITCH.right + 10, aimY: cornerY,
    shootHeld: false, shootReleased: false, powerOverride: null,
    passPressed: false, tacklePressed: false, switchPressed: false,
    throughPressed: false, chipPressed: false, momentumPressed: false,
    sprint: false,
  };
  if (match.momentum[0] >= 0.99) input.momentumPressed = true;
  if (!me) return input;
  // Shootout autopilot: strike alternating corners with a
  // measured run-up, and as keeper dive to the pre-picked side.
  if (match.state === 'shootout' && match.shootout) {
    const s = match.shootout;
    if (s.phase === 'aim' && s.turn === 0) {
      input.aimY = s.kicks[0].length % 2 === 0 ? GOAL_TOP + 15 : GOAL_BOTTOM - 15;
      input.aimX = PITCH.right + 10;
      input.shootHeld = true;
      if (s.phaseT > 0.42) input.shootReleased = true;
    } else if (s.phase === 'aim' && s.turn === 1) {
      input.my = s.autoKeeperGuessY < CENTER_Y ? -1 : 1;
    }
    return input;
  }
  const steer = (tx, ty) => {
    const dx = tx - me.x;
    const dy = ty - me.y;
    const d = Math.hypot(dx, dy) || 1;
    input.mx = dx / d;
    input.my = dy / d;
    input.sprint = d > 190;
  };
  if (b.owner === me.id) {
    steer(PITCH.right - 40, cornerY);
    const dGoal = dist(me.x, me.y, PITCH.right, CENTER_Y);
    const keeperOffLine = Math.abs(keeper.x - PITCH.right) > 34;
    if (dGoal < 290 && keeperOffLine && match.rand() < 0.01) {
      input.chipPressed = true;
    } else if (dGoal < 308) {
      // Wind the shot up properly: hold to charge, release near
      // full power, so staged frames can catch the charge live.
      input.shootHeld = true;
      if (match.charge >= 0.8) input.shootReleased = true;
    } else if (me.x > CENTER_X + 40 && match.rand() < 0.005) {
      input.throughPressed = true;
    } else if (me.x > CENTER_X + 60 && match.rand() < 0.004) {
      input.passPressed = true;
      input.aimX = me.x + 220;
      input.aimY = CENTER_Y + (me.y < CENTER_Y ? 90 : -90);
    }
  } else if (b.owner < 0) {
    steer(b.x + b.vx * 0.12, b.y + b.vy * 0.12);
  } else {
    const carrier = match.players[b.owner];
    if (carrier.team === 1) {
      steer(carrier.x, carrier.y);
      if (dist(me.x, me.y, carrier.x, carrier.y) < 36) input.tacklePressed = true;
    } else {
      steer(clamp(b.x + 130, PITCH.left + 30, PITCH.right - 30), clamp(b.y + (me.y < CENTER_Y ? -70 : 70), PITCH.top + 30, PITCH.bottom - 30));
    }
  }
  return input;
}

export function runSteps(match, steps, inputFn) {
  for (let i = 0; i < steps; i++) {
    stepMatch(match, STEP, inputFn(match));
  }
}

// Player of the match: goals weigh most, then tackles and
// saves, with a bonus for finishing on the winning side.
export function playerOfMatch(match) {
  let best = null;
  let bestScore = -1;
  const winner = matchWinner(match);
  for (const p of match.players) {
    const score = p.goals * 5 + p.savesMade * 0.35 + p.tacklesWon * 0.5 + (p.team === winner ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

export function possessionPct(match) {
  const total = match.possession[0] + match.possession[1];
  if (total <= 0) return [50, 50];
  const home = Math.round((match.possession[0] / total) * 100);
  return [home, 100 - home];
}
