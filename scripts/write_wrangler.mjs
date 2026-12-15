// Writes worker/wrangler.toml and teaser/wrangler.toml from their .example files for the Deploy workflow.
// The two values that must stay out of the repo come from GitHub secrets: ACCESS_AUD and ADMIN_EMAIL.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const GAME_DB = 'bbd3412c-4faf-44f5-be2d-31d46c489efe';      // D1 gutfeel (results)
const SIGNUPS_DB = 'cdb5d931-1a49-4efc-b47c-e57f31ba9064';   // D1 gutfeel-signups (EU)
const ACCESS_TEAM = 'tiny-snow-0f3d';
const quoted = (v) => JSON.stringify(String(v));   // a TOML basic string

export function workerToml(example) {
  return example.replace('"PASTE-YOUR-DATABASE-ID"', quoted(GAME_DB));
}
export function teaserToml(example, { ACCESS_AUD, ADMIN_EMAIL }) {
  if (!ACCESS_AUD || !ADMIN_EMAIL) throw new Error('ACCESS_AUD and ADMIN_EMAIL are needed (GitHub secrets).');
  const out = example
    .replace('"PASTE-YOUR-DATABASE-ID"', quoted(SIGNUPS_DB))
    .replace('ACCESS_TEAM = ""', `ACCESS_TEAM = ${quoted(ACCESS_TEAM)}`)
    .replace('ACCESS_AUD = ""', `ACCESS_AUD = ${quoted(ACCESS_AUD)}`)
    .replace('ADMIN_EMAIL = ""', `ADMIN_EMAIL = ${quoted(ADMIN_EMAIL)}`);
  if (/= ""/.test(out) || out.includes('PASTE-YOUR')) throw new Error('teaser/wrangler.toml.example has a blank this script does not fill.');
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = (p) => new URL(`../${p}`, import.meta.url);
  writeFileSync(at('worker/wrangler.toml'), workerToml(readFileSync(at('worker/wrangler.toml.example'), 'utf8')));
  writeFileSync(at('teaser/wrangler.toml'), teaserToml(readFileSync(at('teaser/wrangler.toml.example'), 'utf8'), process.env));
  console.log('Wrote worker/wrangler.toml and teaser/wrangler.toml');
}
