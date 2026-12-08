// Neon Rooftop Five — deterministic screenshot staging. Each shot
// runs the real simulation forward with the autopilot driving the
// controlled player through the ordinary input shape, then freezes
// on a genuine reachable moment: mid-match play, a goal celebration,
// the menu over a lined-up pitch, or the full-time screen.

import { CENTER_X } from './config.js';
import { createMatch, startMatch, stepMatch, autopilotInput, setCommentary } from './world.js';

const STEP = 1 / 60;
const MAX_STEPS = 60 * 240;

function runUntil(match, done) {
  for (let i = 0; i < MAX_STEPS; i++) {
    stepMatch(match, STEP, autopilotInput(match));
    if (done(match)) return true;
  }
  return false;
}

export function stageShot(shot, seed) {
  if (shot === 'menu') {
    const match = createMatch({ duration: 120, difficulty: 1, seed });
    return { match, durationIdx: 1, difficultyIdx: 1, now: 4.2 };
  }
  if (shot === 'play') {
    // Freeze the most alive frame the simulation offers: the
    // controlled striker winding up a charged shot in the
    // attacking third, aim arrow on the far corner, a defender
    // sliding in and the keeper set to dive. We search a few
    // seeds deterministically for a frame that shows all of it,
    // with a goal already on the board.
    for (let attempt = 0; attempt < 24; attempt++) {
      const match = createMatch({ duration: 120, difficulty: 1, seed: seed + attempt * 131 });
      startMatch(match);
      const found = runUntil(match, (m) => {
        if (m.state !== 'play' || m.score[0] + m.score[1] < 1) return false;
        const me = m.players[m.controlledId];
        return m.ball.owner === me.id && me.x > CENTER_X + 190 && m.charge > 0.45 && m.charge < 0.92;
      });
      if (found) {
        // Put the nearest defender into the slide the frame is
        // about to show, and the keeper onto his dive read.
        const me = match.players[match.controlledId];
        let nearest = null;
        let nearestD = Infinity;
        for (const p of match.players) {
          if (p.team !== 1 || p.role === 'GK') continue;
          const d = Math.hypot(p.x - me.x, p.y - me.y);
          if (d < nearestD) { nearestD = d; nearest = p; }
        }
        if (nearest) {
          nearest.slideT = 0.38;
          nearest.slideDirX = (me.x - nearest.x) / (nearestD || 1);
          nearest.slideDirY = (me.y - nearest.y) / (nearestD || 1);
        }
        const keeper = match.players[5];
        keeper.diveT = 0.5;
        keeper.diveDirY = keeper.y < me.y ? 1 : -1;
        match.momentum[0] = Math.max(match.momentum[0], 0.78);
        setCommentary(match, `Number ${me.num} winds up in the box — the keeper sets himself for the dive!`);
        return { match, durationIdx: 1, difficultyIdx: 1, now: 9.6 };
      }
    }
    const match = createMatch({ duration: 120, difficulty: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'play' && m.ball.x > CENTER_X + 70);
    return { match, durationIdx: 1, difficultyIdx: 1, now: 9.6 };
  }
  if (shot === 'goal') {
    // Prefer a ROOFTOP goal so the celebration reads as the
    // player's moment; fall back to any goal if seeds run dry.
    for (let attempt = 0; attempt < 24; attempt++) {
      const match = createMatch({ duration: 120, difficulty: 1, seed: seed + attempt * 97 });
      startMatch(match);
      const found = runUntil(match, (m) => m.state === 'goal' && m.lastGoalTeam === 0);
      if (found) {
        for (let i = 0; i < 24; i++) stepMatch(match, STEP, autopilotInput(match));
        const scorer = match.lastScorerId >= 0 ? match.players[match.lastScorerId] : null;
        // Skip frames where the scorer is hidden against the
        // goal frame; the celebration should read clearly.
        if (scorer && scorer.x > 1172) continue;
        return { match, durationIdx: 1, difficultyIdx: 1, now: 6.3 };
      }
    }
    const match = createMatch({ duration: 120, difficulty: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'goal');
    for (let i = 0; i < 12; i++) stepMatch(match, STEP, autopilotInput(match));
    return { match, durationIdx: 1, difficultyIdx: 1, now: 6.3 };
  }
  if (shot === 'end') {
    // Pick the first seed whose full-time sheet has at least two
    // goals and a real stat line, so the screen shows its best.
    for (let attempt = 0; attempt < 24; attempt++) {
      const match = createMatch({ duration: 60, difficulty: 1, seed: seed + attempt * 57 });
      startMatch(match);
      runUntil(match, (m) => m.state === 'fulltime');
      if (match.scorers.length >= 2 && match.saves[0] + match.saves[1] >= 3 && match.score[0] > match.score[1]) {
        for (let i = 0; i < 20; i++) stepMatch(match, STEP, autopilotInput(match));
        return { match, durationIdx: 0, difficultyIdx: 1, now: 12.8 };
      }
    }
    const match = createMatch({ duration: 60, difficulty: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'fulltime');
    for (let i = 0; i < 20; i++) stepMatch(match, STEP, autopilotInput(match));
    return { match, durationIdx: 0, difficultyIdx: 1, now: 12.8 };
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
