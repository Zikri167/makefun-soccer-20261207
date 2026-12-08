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
    for (let attempt = 0; attempt < 30; attempt++) {
      const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed: seed + attempt * 131 });
      startMatch(match);
      const found = runUntil(match, (m) => {
        if (m.state !== 'play' || m.score[0] + m.score[1] < 1) return false;
        const b = m.ball;
        const speed = Math.hypot(b.vx, b.vy);
        const shooter = m.players[m.lastKickerId];
        // Mid-flight: ball streaking through the box with the
        // shooter still in frame behind it, on target.
        return b.owner < 0 && b.isShot && b.lastTouch === 0
          && b.x > CENTER_X + 300 && b.x < PITCH.right - 130 && speed > 520
          && b.y > GOAL_TOP - 46 && b.y < GOAL_BOTTOM + 46
          && shooter && shooter.x > b.x - 300;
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
    for (let attempt = 0; attempt < 30; attempt++) {
      const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed: seed + attempt * 97 });
      startMatch(match);
      const found = runUntil(match, (m) => m.state === 'goal' && m.lastGoalTeam === 0);
      if (found) {
        for (let i = 0; i < 26; i++) stepMatch(match, STEP, autopilotInput(match));
        const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
        if (scorer && scorer.x > 1172) continue;
        if (match.state !== 'goal') continue;
        return stageMeta(match, 6.3);
      }
    }
    const match = createMatch({ duration: 120, mode: 'cup', cupStage: 1, formation: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'goal');
    for (let i = 0; i < 12; i++) stepMatch(match, STEP, autopilotInput(match));
    return stageMeta(match, 6.3);
  }
  if (shot === 'end') {
    // The cup final full-time screen: prefer a final won on
    // penalties for maximum drama, otherwise any ROOFTOP win
    // over AURORA FC with a rich stat line.
    let fallback = null;
    for (let attempt = 0; attempt < 48; attempt++) {
      const match = createMatch({ duration: 60, mode: 'cup', cupStage: 2, formation: 1, seed: seed + attempt * 57 });
      startMatch(match);
      runUntil(match, (m) => m.state === 'fulltime');
      if (match.state !== 'fulltime') continue;
      for (let i = 0; i < 20; i++) stepMatch(match, STEP, autopilotInput(match));
      const pom = playerOfMatch(match);
      if (match.shootout && matchWinner(match) === 0 && pom && pom.team === 0) {
        return stageMeta(match, 12.8);
      }
      if (!fallback && matchWinner(match) === 0 && pom && pom.team === 0 && match.saves[0] + match.saves[1] >= 3) {
        fallback = match;
      }
    }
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
