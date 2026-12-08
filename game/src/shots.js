// Neon Rooftop Five — deterministic screenshot staging. Each shot
// runs the real simulation forward with the autopilot driving the
// controlled player through the ordinary input shape, then freezes
// on a genuine reachable moment. The broadcast camera does the
// framing: the play shot is a close-up of a shot streaking toward
// the top corner with the keeper at full stretch, the goal shot
// sits tight on the celebration, the menu shows the Cup Run
// semi-final setup with squads and formations, and the end shot
// is the cup final full-time screen.

import { CENTER_X, CENTER_Y, PITCH, GOAL_TOP, GOAL_BOTTOM } from './config.js';
import { createMatch, startMatch, stepMatch, autopilotInput, setCommentary, matchWinner, playerOfMatch } from './world.js';

const STEP = 1 / 60;
const MAX_STEPS = 60 * 240;

function runUntil(match, done) {
  for (let i = 0; i < MAX_STEPS; i++) {
    stepMatch(match, STEP, autopilotInput(match));
    if (done(match)) return true;
  }
  return false;
}

// Mirror of the broadcast framing, used only to accept or
// reject a staged moment: a frame is clean when every player
// is either fully inside the picture with a margin or fully
// out of it, so nobody is sliced in half by the edge.
function frameIsClean(match) {
  const b = match.ball;
  const dGoal = Math.min(Math.abs(b.x - PITCH.left), Math.abs(b.x - PITCH.right));
  const raw = Math.min(1, Math.max(0, (540 - dGoal) / 410));
  const t = raw * raw * (3 - 2 * raw);
  const zoom = match.state === 'goal' ? 1.3 : 1 + 0.46 * t;
  const goalX = Math.abs(b.x - PITCH.left) < Math.abs(b.x - PITCH.right) ? PITCH.left : PITCH.right;
  let cx;
  if (match.state === 'goal') {
    const gx = match.lastGoalTeam === 0 ? PITCH.right : PITCH.left;
    const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
    cx = scorer ? scorer.x * 0.5 + gx * 0.5 : gx;
  } else {
    cx = (b.x + b.vx * 0.08) * (1 - t * 0.34) + goalX * (t * 0.34);
  }
  const viewW = 1280 / zoom;
  const loX = PITCH.left - 92 + viewW / 2;
  const hiX = PITCH.right + 92 - viewW / 2;
  cx = loX <= hiX ? Math.min(hiX, Math.max(loX, cx)) : CENTER_X;
  for (const p of match.players) {
    const sx = (p.x - cx) * zoom + 640;
    const fullyIn = sx >= 58 && sx <= 1222;
    const fullyOut = sx <= -72 || sx >= 1352;
    if (!fullyIn && !fullyOut) return false;
  }
  const ballSx = (b.x - cx) * zoom + 640;
  return ballSx >= 70 && ballSx <= 1210;
}

function stageMeta(match, now) {
  return {
    match,
    durationIdx: match.duration === 60 ? 0 : match.duration === 180 ? 2 : 1,
    difficultyIdx: match.difficulty,
    modeIdx: match.mode === 'cup' ? 1 : 0,
    formationIdx: match.formationIdx,
    cupStage: match.cupStage,
    now,
  };
}

export function stageShot(shot, seed) {
  if (shot === 'menu') {
    // The menu at its richest: Cup Run semi-final against NEON
    // CITY, ATTACK formation picked, both squads on show.
    const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed });
    return stageMeta(match, 4.2);
  }
  if (shot === 'play') {
    // Freeze the most alive frame the simulation offers: a ROOFTOP
    // shot already streaking toward the far corner, the keeper
    // launched into a full-stretch dive, a defender sliding in
    // behind the striker and the momentum surge burning. The
    // broadcast camera zooms the whole duel to fill the frame.
    for (let attempt = 0; attempt < 60; attempt++) {
      const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed: seed + attempt * 37 });
      startMatch(match);
      const found = runUntil(match, (m) => {
        if (m.state !== 'play' || m.score[0] + m.score[1] < 1) return false;
        const b = m.ball;
        const speed = Math.hypot(b.vx, b.vy);
        const shooter = m.players[m.lastKickerId];
        // Late flight, with breathing room: shots in this
        // game are struck from the edge of the box, so the
        // readable frame is a beat later — ball well clear
        // of the shooter's boots and of every body, streaking
        // at the corner while the shooter trails behind it.
        if (!shooter) return false;
        const ballGap = Math.hypot(b.x - shooter.x, b.y - shooter.y);
        let ballClear = Infinity;
        for (const p of m.players) {
          ballClear = Math.min(ballClear, Math.hypot(p.x - b.x, p.y - b.y));
        }
        return b.owner < 0 && b.isShot && b.lastTouch === 0
          && b.x > CENTER_X + 300 && b.x < PITCH.right - 38 && speed > 430
          && b.y > GOAL_TOP - 52 && b.y < GOAL_BOTTOM + 52
          && shooter.x < b.x - 60 && shooter.x > b.x - 330
          && ballGap > 82
          && ballClear > 34
          && frameIsClean(m);
      });
      if (found) {
        const shooter = match.players[match.lastKickerId] || match.players[match.controlledId];
        let nearest = null;
        let nearestD = Infinity;
        for (const p of match.players) {
          if (p.team !== 1 || p.role === 'GK') continue;
          const d = Math.hypot(p.x - shooter.x, p.y - shooter.y);
          if (d < nearestD) { nearestD = d; nearest = p; }
        }
        if (nearest) {
          nearest.slideT = 0.38;
          nearest.slideDirX = (shooter.x - nearest.x) / (nearestD || 1);
          nearest.slideDirY = (shooter.y - nearest.y) / (nearestD || 1);
        }
        const keeper = match.players[5];
        keeper.diveT = Math.max(keeper.diveT, 0.55);
        keeper.diveDirY = match.ball.y < keeper.y ? -1 : 1;
        match.momentumSurge[0] = 3.2;
        setCommentary(match, `${shooter.name} lets fly for the top corner — ${keeper.name} stretches every inch!`);
        return stageMeta(match, 9.6);
      }
    }
    const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'play' && m.ball.x > CENTER_X + 70);
    return stageMeta(match, 9.6);
  }
  if (shot === 'goal') {
    // A ROOFTOP cup goal: scorer wheeling away with arms raised,
    // beaten keeper on the turf, net still rippling, confetti
    // falling through the close-up.
    // One match can offer several goals, and one celebration
    // several readable moments as players wheel away and
    // reset, so each attempt checks up to three ROOFTOP
    // goals at three beats of each celebration.
    const goalFrameOk = (match) => {
      const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
      if (!scorer || scorer.x > PITCH.right - 92) return false;
      if (match.state !== 'goal') return false;
      // The celebration needs air around it: nobody standing
      // on the scorer and no two bodies tangled anywhere.
      for (const p of match.players) {
        if (p.id === scorer.id) continue;
        if (Math.hypot(p.x - scorer.x, p.y - scorer.y) < 74) return false;
      }
      for (let i = 0; i < match.players.length; i++) {
        for (let j = i + 1; j < match.players.length; j++) {
          const a = match.players[i];
          const b2 = match.players[j];
          if (Math.hypot(a.x - b2.x, a.y - b2.y) < 32) return false;
        }
      }
      if (!frameIsClean(match)) return false;
      return true;
    };
    for (let attempt = 0; attempt < 40; attempt++) {
      const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed: seed + attempt * 97 });
      startMatch(match);
      for (let goalTry = 0; goalTry < 3; goalTry++) {
        const found = runUntil(match, (m) => m.state === 'goal' && m.lastGoalTeam === 0);
        if (!found) break;
        let stepped = 0;
        for (const beat of [26, 50, 76]) {
          while (stepped < beat) { stepMatch(match, STEP, autopilotInput(match)); stepped++; }
          if (match.state !== 'goal') break;
          if (goalFrameOk(match)) return stageMeta(match, 6.3);
        }
        // Let this celebration finish, then hunt the next goal.
        runUntil(match, (m) => m.state !== 'goal');
      }
    }
    const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'goal');
    for (let i = 0; i < 12; i++) stepMatch(match, STEP, autopilotInput(match));
    return stageMeta(match, 6.3);
  }
  if (shot === 'end') {
    // The cup final full-time screen: the strongest frame is
    // a final won with goals in open play — a real scoreline
    // on the board, a scorer timeline and a rich stat line.
    // A shootout win is kept only as the fallback.
    let fallback = null;
    let pensFallback = null;
    for (let attempt = 0; attempt < 72; attempt++) {
      const match = createMatch({ duration: 120, mode: 'cup', cupStage: 2, formation: 1, seed: seed + attempt * 57 });
      startMatch(match);
      runUntil(match, (m) => m.state === 'fulltime');
      if (match.state !== 'fulltime') continue;
      for (let i = 0; i < 20; i++) stepMatch(match, STEP, autopilotInput(match));
      const pom = playerOfMatch(match);
      const wonInPlay = !match.shootout && match.score[0] >= 2 && match.score[0] > match.score[1];
      if (wonInPlay && pom && pom.team === 0 && match.shots[0] >= 7 && match.saves[0] + match.saves[1] >= 3) {
        return stageMeta(match, 12.8);
      }
      if (!fallback && !match.shootout && matchWinner(match) === 0 && match.score[0] >= 1 && pom && pom.team === 0) {
        fallback = match;
      }
      if (!pensFallback && match.shootout && matchWinner(match) === 0 && pom && pom.team === 0) {
        pensFallback = match;
      }
    }
    if (!fallback) fallback = pensFallback;
    if (fallback) return stageMeta(fallback, 12.8);
    const match = createMatch({ duration: 60, mode: 'cup', cupStage: 2, formation: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'fulltime');
    for (let i = 0; i < 20; i++) stepMatch(match, STEP, autopilotInput(match));
    return stageMeta(match, 12.8);
  }
  if (shot === 'pens') {
    // A shootout kick in flight: taker, diving keeper and the
    // penalty dots all in the tight broadcast frame.
    const match = createMatch({ duration: 60, mode: 'cup', cupStage: 2, formation: 1, seed });
    startMatch(match);
    match.score = [1, 1];
    match.timeLeft = 0.05;
    runUntil(match, (m) => m.state === 'shootout' && m.shootout.phase === 'flight');
    return stageMeta(match, 8.4);
  }
  return null;
}

export function shotFromQuery(search) {
  const params = new URLSearchParams(search || '');
  const shot = params.get('shot');
  if (!shot) return null;
  const seedRaw = Number(params.get('seed'));
  const seed = Number.isFinite(seedRaw) && seedRaw > 0 ? Math.floor(seedRaw) : 1;
  return { shot, seed };
}
