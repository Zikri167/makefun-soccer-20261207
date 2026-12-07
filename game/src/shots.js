// Neon Rooftop Five — deterministic screenshot staging. Each shot
// runs the real simulation forward with the autopilot driving the
// controlled player through the ordinary input shape, then freezes
// on a genuine reachable moment: mid-match play, a goal celebration,
// the menu over a lined-up pitch, or the full-time screen.

import { CENTER_X } from './config.js';
import { createMatch, startMatch, stepMatch, autopilotInput } from './world.js';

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
    // Pro opposition: the keeper now reads shots, so the scoreline
    // stays believable. The frozen frame is deep into the match
    // with the ball pushed into the attacking third and the score
    // already moving; a late fallback accepts any live frame with
    // a goal on the board so the shot can never land on full time.
    const match = createMatch({ duration: 120, difficulty: 1, seed });
    startMatch(match);
    runUntil(match, (m) =>
      m.state === 'play' &&
      m.score[0] + m.score[1] >= 1 &&
      ((m.timeLeft < 84 && m.ball.x > CENTER_X + 70) || m.timeLeft < 24));
    return { match, durationIdx: 1, difficultyIdx: 1, now: 9.6 };
  }
  if (shot === 'goal') {
    const match = createMatch({ duration: 120, difficulty: 1, seed });
    startMatch(match);
    runUntil(match, (m) => m.state === 'goal');
    // A few steps into the celebration so confetti is mid-air and
    // the ball rests in the net.
    for (let i = 0; i < 26; i++) stepMatch(match, STEP, autopilotInput(match));
    return { match, durationIdx: 1, difficultyIdx: 1, now: 6.3 };
  }
  if (shot === 'end') {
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
