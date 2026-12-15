// Puts the game where the playgutfeel.com worker serves it: copies the game's files (the repo root)
// into teaser/public/play/. Run before `wrangler deploy` in teaser/; the Deploy workflow does it.
// It only copies: the game still has no build step. teaser/public/play/ is not kept in git.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const GAME_FILES = ['index.html', 'manifest.webmanifest', 'css', 'js', 'puzzles', 'icons', 'img', 'fonts', 'scoringexplored'];

export function assemble(root = fileURLToPath(new URL('..', import.meta.url)), out = 'teaser/public/play') {
  const dest = `${root}/${out}`;
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const f of GAME_FILES) {
    if (!existsSync(`${root}/${f}`)) throw new Error(`Missing game file: ${f}`);
    cpSync(`${root}/${f}`, `${dest}/${f}`, { recursive: true });
  }
  return dest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Game copied to ${assemble()}`);
