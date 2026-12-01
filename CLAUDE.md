# Notes for Claude working on Gutfeel

- Owner: Andy Cotgreave. Claude handles all git work on this repo.
- Design history lives outside the repo: the design diary, question engine plan and question bank sheet (links in docs/LINKS.md). Log notable changes in the diary.
- Every new design iteration of the game gets its own published artifact page as well as a commit.
- Plain HTML, CSS and ES modules; no build step and no framework. Keep it that way unless asked.
- Puzzles come only from `data/questions.csv` via `scripts/build_puzzles.py`; never hand-edit `puzzles/*.json`.
- Versions are pre-release `v0.N`: with every push to `main`, add one to N in `version` in `js/config.js` (0.9, 0.10, 0.11 ...) and set `released` to the date. It shows as small muted "Pre-release v0.N" text by the logo on every page and on the Support page. `prerelease: true` also puts "(pre-release)" in shared results; set it to false at launch. (Before 1 Dec 2026 versions ran 1.0 to 1.8; v0.9 came next.)
- Run `npm test` before committing. The puzzle checks encode the picking rules (anchor largest, answers at least 8% of it, pies 10-90%).
- `npm run check` reports on `data/questions.csv` (`scripts/check_questions.mjs`, also run by `npm test`). Errors fail the tests: week shape (Bars Mon-Fri, Pie Sat, Slope Sun), no gaps, 1 given + 4 answers, answers below the given and at least 8% of it, pies 10-90%, units and subtitles agree, sources present, repeats, worked-out sums and slope notes matching the values. Warnings: bars under 15%, fewer than 14 days left, and topics bunched (same topic on two days running, or more than 2 days of one topic in a week).
- Every row has a `topic` (last column) from the list in `scripts/check_questions.mjs`. Pie items each have their own topic; pie days are not counted for spacing.
- The game must never look like a data-viz lesson. The science page is a reward, unlocked after several days played.
- British English in all player-facing text.

## State at hand-over (28 Nov 2026)

- Hosting: GitHub Pages from `main`, root, custom domain `gutfeel.howtospeakdata.com` (CNAME `gutfeel` → `acotgreave.github.io` is live at the DNS host). The Actions-based deploy kept failing ("No artifacts named github-pages"), so it was removed; `.github/workflows/test.yml` only runs tests.
- Pages is in branch mode (`build_type: legacy`) with a `CNAME` file in the repo; HTTPS is enforced. Done 28 Nov 2026.
- The charts explainer and books plug lives on the main site at https://howtospeakdata.com/gutfeel/ (`src/pages/gutfeel.astro` in the howtospeakdata-website repo). Both `chartsUrl` (the footer on results and every non-play page) and `scienceUrl` (the reward after 4 days played, `scienceAfterDays`) point there.
- `js/config.js`: `tipUrl` and `contactEmail` are set. `analytics` is still empty (visitor analytics planned for about 6 Dec 2026, after friends testing). `previewAll` is false since 29 Nov 2026 (testers use `?tester=1`).
- Results service: the Cloudflare Worker in `worker/` is live at https://gutfeel-api.howtospeakdata.workers.dev (D1 database `gutfeel`, Andy's Cloudflare account), and `apiBase` points at it. It stores one score per player per day and returns "better than X%". `worker/wrangler.toml` is gitignored; recreate it from the example with database id `bbd3412c-4faf-44f5-be2d-31d46c489efe`. Run wrangler from Andy's terminal (`npx wrangler@4 ...`); the agent shell doesn't see his login. The game only posts results for today or earlier, never preview days.
- Tester mode: `?tester=1`, `?test=1` or `?admin=1` (sticky per browser, `?tester=0` or Settings to leave) opens every puzzle in the archive and adds Play again and Clear all my results. `#/admin` (tester mode only) lists every puzzle with its answers. `?date=YYYY-MM-DD` (tester mode only) treats that day as today. `?reset=1` or `?admin=reset` wipes this browser's results, streaks, tips and onboarding (keeps tester mode, colour and settings), cleans the address and opens the archive. Unsecured on purpose for now; it only touches the local browser. `?easy=1` or the Settings switch shows the numbers; easy shares say "Easy".
- Colour test: each player gets `blue` or `orange` (`state().arm`, `?arm=` forces it); analytics events and posted scores carry it (`arm` column in D1). After `feedbackAfterDays` (3) a one-off "How's Gutfeel going?" card posts to `/api/feedback` (D1 `feedback` table), with an optional name vote (Gutfeel, Ish, Ballpark, Eyeball, Hunch; shuffled per player; first vote counts). `/api/votes` gives the counts, shown on `#/admin`.
- Each new design iteration is also published as its own Claude artifact page (M1–M15 so far) and logged in the design diary.
