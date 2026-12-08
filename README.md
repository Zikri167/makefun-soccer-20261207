# makefun-soccer-20261207

[![Best soccer game](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/Zikri167/makefun-soccer-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/Zikri167/makefun-soccer-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

## Neon Rooftop Five

Five-a-side soccer on a neon-lit rooftop pitch, high above a night
city. ROOFTOP in teal defend the left goal under an aurora sky,
tiered stands rippling with a Mexican wave and floodlights
throwing cones of light across a checker-mown pitch. A broadcast
camera follows the ball and zooms in near the goals, so shots,
diving saves and sliding tackles fill the frame. Every match
runs against a real clock and ends at full time with a score, a
winner and match statistics.

## Features

- Cup Run mode: a three-round knockout ladder — quarter-final
  against SKYLINE, semi-final against NEON CITY and a floodlit
  final against AURORA FC, each CPU side stronger than the last.
  Win to advance; a drawn tie goes to a penalty shootout (best
  of five, then sudden death) with a mind-game against the
  keeper, and champions lift the trophy.
- A complete match: kickoff countdowns, goals with confetti,
  a camera shudder and a rippling net, throw-ins, corners, goal
  kicks, post bounces, full-stretch diving keeper saves with a
  sparkle burst, sliding tackles that can fail — and mistimed
  slides are whistled as fouls: free kicks with a retreating
  defensive wall, and yellow cards for repeat offenders.
- Named squads with ratings: ZAIN (88) leads ROOFTOP, DARIO
  (87) leads the visitors. Ratings nudge pace, shot accuracy
  and keeper reach, and every player wears a full kit — striped
  socks, coloured boots, sleeved jersey with a big number —
  under a name-and-rating plate.
- Three formations picked before kickoff (BALANCED 2-1-1,
  ATTACK 1-2-1, DEFENSIVE 3-0-1), three difficulties (Amateur,
  Pro, Legend) and three match lengths (60, 120 and 180
  seconds).
- Chargeable shots with a long aim arrow to the target corner,
  a power meter and white speed streaks on hard strikes,
  through balls into space, chipped shots that arc over the
  keeper, and a team momentum meter that fills from shots,
  tackles and saves and can be spent on a surge of pace and
  shot power.
- A live commentary line calls goals, saves, fouls and
  shootout kicks by player name; the controlled player's card
  shows name, rating and stamina.
- A floodlit rooftop stadium: tiered stands with banners and
  waving flags, segmented LED hoardings cycling sponsor
  messages, light towers, and a textured checker-mown pitch.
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
- C or L: sliding tackle when defending (mistimed slides are fouls)
- Q or Tab: switch controlled player to the nearest teammate
- In a penalty shootout: aim with the mouse and release to
  strike; as keeper, press W/S to pick your dive side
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
