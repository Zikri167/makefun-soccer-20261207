// Neon Rooftop Five — a five-a-side soccer game played on a neon-lit
// rooftop pitch high above a night city. A broadcast camera eases
// toward the action near the goals while keeping the whole goal,
// net and diving keeper in frame, under a clean solid scoreboard
// header. Named, rated players in full kits — their nameplates
// stacking tidily in crowded boxes — contest friendlies or a
// three-round Cup Run (quarter-final, semi-final, final) where
// drawn ties go to penalty shootouts. Formations, fouls and free
// kicks, momentum surges, through balls, chips and diving keepers
// round out the match, all drawn on one canvas with synthesized
// WebAudio sound.
//
// Run it for real: serve the game folder with any static file server
// and open index.html in a desktop browser, then play with the
// keyboard and mouse. Run this file with Node to hand the entry in:
// it copies game and screenshots next to itself into the output
// folder and writes dossier.json there. The output folder is the
// MAKEFUN_OUTPUT_DIR environment variable when set, otherwise
// /output. Two runs over the same inputs produce identical bytes.

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The gate caps this entry is packed under: dossier text, screenshot
// count and size, and the game tree's entry count, byte total and
// longest path.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(here, name);
  const to = join(outDir, name);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

function packEntry(): void {
  mkdirSync(outDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
}

try {
  packEntry();
} catch (err) {
  if (err instanceof DossierError) {
    process.stderr.write(`dossier refused: ${err.message}\n`);
    process.exit(1);
  }
  throw err;
}
