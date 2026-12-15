// The deploy helpers: the game copied under the sign-up site, and the wrangler files written from their examples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assemble, GAME_FILES } from '../scripts/assemble_site.mjs';
import { workerToml, teaserToml } from '../scripts/write_wrangler.mjs';

const root = new URL('..', import.meta.url).pathname;

test('the game is copied whole into play/, and only the game', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gutfeel-'));
  for (const f of GAME_FILES) cpSync(join(root, f), join(tmp, f), { recursive: true });
  const dest = assemble(tmp, 'out/play');
  for (const f of ['index.html', 'js/app.js', 'css/app.css', 'puzzles/index.json', 'fonts/inter-latin.woff2', 'scoringexplored/index.html']) {
    assert.ok(existsSync(join(dest, f)), f);
  }
  assert.ok(!existsSync(join(dest, 'data')), 'the question bank is never published');
  assert.ok(!existsSync(join(dest, 'worker')));
});

test('every file the game page asks for by a relative path is in the copy list', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:href|src)="([^"#:]+)"/g)].map((m) => m[1].split('/')[0]);
  for (const r of refs) assert.ok(GAME_FILES.includes(r), r);
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'fonts are served from this site');
});

test('the wrangler files are filled in from the examples, with nothing left blank', () => {
  const w = workerToml(readFileSync(join(root, 'worker/wrangler.toml.example'), 'utf8'));
  assert.match(w, /database_id = "bbd3412c-/);
  const ex = readFileSync(join(root, 'teaser/wrangler.toml.example'), 'utf8');
  const t = teaserToml(ex, { ACCESS_AUD: 'aud123', ADMIN_EMAIL: 'someone@example.com' });
  assert.match(t, /database_id = "cdb5d931-/);
  assert.match(t, /ADMIN_EMAIL = "someone@example.com"/);
  assert.match(t, /ACCESS_AUD = "aud123"/);
  assert.match(t, /ACCESS_TEAM = "tiny-snow-0f3d"/);
  assert.throws(() => teaserToml(ex, {}), /ACCESS_AUD and ADMIN_EMAIL/);
});
