// Neon Rooftop Five — the match simulation. This module is pure:
// no window, no document, no timers, so Node can import it and play
// whole matches headlessly. Everything random flows through one
// seeded generator, which keeps staged screenshots reproducible.

import {
  PITCH, CENTER_X, CENTER_Y, GOAL_TOP, GOAL_BOTTOM, GOAL_DEPTH, POST_R,
  BALL_R, PLAYER_R, TEAMS, FORMATION, DIFFICULTIES,
  PLAYER_SPEED, SPRINT_SPEED, KEEPER_SPEED, clamp, dist,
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

function formationSpot(team, slot) {
  const f = FORMATION[slot];
  const fx = team === 0 ? f.fx : 1 - f.fx;
  return {
    x: PITCH.left + fx * (PITCH.right - PITCH.left),
    y: PITCH.top + f.fy * (PITCH.bottom - PITCH.top),
  };
}

function makePlayer(id, team, slot, rand) {
  const spot = formationSpot(team, slot);
  return {
    id,
    team,
    slot,
    role: FORMATION[slot].role,
    num: FORMATION[slot].num,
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
    skin: SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)],
  };
}

export function createMatch(options = {}) {
  const duration = options.duration || 120;
  const difficulty = clamp(options.difficulty ?? 1, 0, DIFFICULTIES.length - 1);
  const seed = options.seed ?? 1;
  const rand = makeRand(seed * 2654435761);
  const players = [];
  for (let team = 0; team < 2; team++) {
    for (let slot = 0; slot < 5; slot++) {
      players.push(makePlayer(team * 5 + slot, team, slot, rand));
    }
  }
  const match = {
    rand,
    seed,
    duration,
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
    momentum: [0.25, 0.25],
    momentumSurge: [0, 0],
    scorers: [],
    lastScorerId: -1,
    commentary: 'The rooftop crowd is ready. Kick off when you are.',
    commentaryT: 4,
    netShake: [0, 0],
    players,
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
  lineUp(match, 0);
  return match;
}

// Both teams to their formation spots; the kickoff team's striker
// stands over the ball at the centre spot.
export function lineUp(match, kickoffTeam) {
  for (const p of match.players) {
    const spot = formationSpot(p.team, p.slot);
    p.x = spot.x;
    p.y = spot.y;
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
  match.momentum = [0.25, 0.25];
  match.momentumSurge = [0, 0];
  match.scorers = [];
  match.lastScorerId = -1;
  match.netShake = [0, 0];
  for (const p of match.players) {
    p.goals = 0;
    p.savesMade = 0;
    p.tacklesWon = 0;
    p.stamina = 1;
    p.diveT = 0;
    p.slideT = 0;
    p.celebrateT = 0;
  }
  setCommentary(match, 'Kick off on the rooftop. First to strike sets the tempo.');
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
  setCommentary(match, `${TEAMS[team].name} unleash their momentum surge!`);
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
  setCommentary(match, `${TEAMS[p.team].name} slice a through ball into space!`);
  return true;
}

// A chip lifts the ball over a keeper who has stepped off the
// line: slower, arcing, and impossible to catch at full height.
export function chipShotOverKeeper(match, p, aimX, aimY) {
  kickBall(match, p, aimX, aimY, 430, 'shot', 330);
  match.events.push('chip');
  setCommentary(match, `Number ${p.num} lifts a cheeky chip toward goal!`);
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
    setCommentary(match, `Crunching tackle! Number ${p.num} wins it back for ${TEAMS[p.team].name}.`);
    match.events.push('tackle');
    if (p.team === 0) match.controlledId = p.id;
  } else {
    p.stumble = 0.55;
    match.events.push('whiff');
  }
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
  const kSpeed = KEEPER_SPEED * (p.team === 1 ? match.diff.keeperSpeed : 1) * speedBoost * downFactor;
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
    const err = (match.rand() - 0.5) * 2 * match.diff.shotError;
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
  const speed = PLAYER_SPEED * match.diff.aiSpeed * momentumSpeedFactor(match, p.team) * legs;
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
  const reach = nearest && nearest.role === 'GK' ? PLAYER_R + BALL_R + 8 + diveReach : PLAYER_R + BALL_R + 3;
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
        chargeMomentum(match, nearest.team, 0.15);
        setCommentary(match, `What a save! The ${TEAMS[nearest.team].name} keeper flies across goal!`);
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
        setCommentary(match, `Held! Safe hands from the ${TEAMS[nearest.team].name} keeper.`);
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
  for (let i = 0; i < 90; i++) {
    match.confetti.push({
      x: CENTER_X + (match.rand() - 0.5) * 520,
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
    match.scorers.push({ team: scoringTeam, num: scorer.num, clock: Math.round(match.elapsed) });
    setCommentary(match, `GOAL! Number ${scorer.num} scores for ${TEAMS[scoringTeam].name}!`);
  } else {
    match.lastScorerId = -1;
    setCommentary(match, `GOAL for ${TEAMS[scoringTeam].name}! The net ripples!`);
  }
  match.netShake[1 - scoringTeam] = 1;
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
      setCommentary(match, `Corner to ${TEAMS[1].name}. Everyone up for this one.`);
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
      setCommentary(match, `Corner to ${TEAMS[0].name}. A chance to load the box.`);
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

export function stepMatch(match, dt, input) {
  match.events.length = 0;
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

// Player of the match: goals weigh most, then saves and tackles.
export function playerOfMatch(match) {
  let best = null;
  let bestScore = -1;
  for (const p of match.players) {
    const score = p.goals * 5 + p.savesMade * 0.6 + p.tacklesWon * 0.5;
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
