// Emberline Circuit — hand-in program.
//
// Copies the playable game and its screenshots into the output directory
// and writes dossier.json using the kit's buildDossier, so the judge
// reads exactly the source that ships. MAKEFUN_OUTPUT_DIR stands in for
// /output when running outside the grader.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps named by this competition's gate.
const CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function requireDir(path: string, what: string): void {
  if (!existsSync(path)) {
    throw new Error(`Emberline hand-in: missing ${what} at ${path}`);
  }
}

function copyTree(from: string, to: string): number {
  cpSync(from, to, { recursive: true });
  let count = 0;
  for (const entry of readdirSync(to, { recursive: true })) {
    if (typeof entry === 'string') count += 1;
  }
  return count;
}

function main(): void {
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  requireDir(gameDir, 'game directory');
  requireDir(join(gameDir, 'index.html'), 'game entry page');
  requireDir(shotsDir, 'screenshots directory');

  const shots = readdirSync(shotsDir)
    .filter((name) => /\.(png|jpe?g)$/i.test(name))
    .sort();
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`Emberline hand-in: expected 3-4 screenshots, found ${shots.length}`);
  }

  mkdirSync(outDir, { recursive: true });
  const gameFiles = copyTree(gameDir, join(outDir, 'game'));
  const shotFiles = copyTree(shotsDir, join(outDir, 'screenshots'));

  const dossier = buildDossier(here, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  console.log(
    `Emberline Circuit handed in: ${gameFiles} game entries, ` +
    `${shotFiles} screenshot entries (${shots.join(', ')}), ` +
    `dossier ${dossier.byteLength} bytes -> ${outDir}`,
  );
}

main();
