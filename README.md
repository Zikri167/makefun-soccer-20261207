# makefun-soccer-20261207

[![Best soccer game](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/Zikri167/makefun-soccer-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/Zikri167/makefun-soccer-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

## Neon Rooftop Five

Five-a-side soccer on a neon-lit rooftop pitch, high above a night
city. ROOFTOP in teal defend the left goal against SKYLINE in coral,
under an aurora sky, a lit skyline and a bobbing crowd of rooftop
fans. Every match runs against a real clock and ends at full time
with a score, a winner and match statistics.

## Features

- A complete match: kickoff countdowns, goals with confetti
  celebrations and a rippling net, throw-ins, corners, goal
  kicks, post bounces, diving keeper saves, sliding tackles
  that can fail, and a full-time screen with a goalscorer
  timeline, full statistics and a player of the match.
- Two full teams of five: a keeper plus four outfielders each,
  formation AI that shifts with the ball, pressing, support runs,
  dribbling, passing and shooting.
- Three difficulties (Amateur, Pro, Legend) and three match
  lengths (60, 120 and 180 seconds).
- Chargeable shots with a long aim arrow to the target corner
  and a power meter, through balls into space, chipped shots
  that arc over the keeper, and a team momentum meter that
  fills from shots, tackles and saves and can be spent on a
  surge of pace and shot power.
- A live commentary line reacts to goals, saves, posts,
  tackles and corners; every player shows a stamina bar.
- A floodlit rooftop stadium: light towers, LED boards with
  both team names, a textured grass pitch and a bobbing crowd.
- Synthesized WebAudio sound: a looping crowd ambience that
  swells at big moments, kicks, passes, tackles, the post,
  whistles, goal cheers and UI clicks. No audio files.
- Pure canvas art with no network requests: every script lives
  under game/ and only system fonts are used.

## Controls

- WASD or arrow keys: move the highlighted player
- Mouse: aim shots and passes
- Hold left click or Space, release: shoot (longer hold, harder shot)
- X or right click: pass to the best-placed teammate
- Z: through ball into space ahead of the furthest teammate
- V or F: chip shot that arcs over the keeper
- E: unleash a momentum surge when the meter is full
- Shift: sprint (uses stamina)
- C or L: sliding tackle when defending
- Q or Tab: switch controlled player to the nearest teammate
- P or Escape: pause, R: restart the match, M: mute

## Run it

Play in a browser by serving the game folder with any static file
server, for example:

```sh
python3 -m http.server 8000 --directory game
```

then open the local address it prints in a desktop browser.

Pack the entry dossier with Node:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies game/ and screenshots/ into the output folder and
writes dossier.json there. Without MAKEFUN_OUTPUT_DIR it writes
to /output.

## Screenshots

The screenshots folder holds four real renders staged from the
game's own simulation: mid-match play, a goal celebration, the
menu over the lined-up pitch, and the full-time screen.

Entered on [make.fun](https://make.fun/bounty/best-soccer-game-20261207-1600) with ref 63s6rw9w.
