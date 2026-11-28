# Notes for Claude working on Gutfeel

- Owner: Andy Cotgreave. Claude handles all git work on this repo.
- Design history lives outside the repo: the design diary, question engine plan and question bank sheet (links in docs/LINKS.md). Log notable changes in the diary.
- Every new design iteration of the game gets its own published artifact page as well as a commit.
- Plain HTML, CSS and ES modules; no build step and no framework. Keep it that way unless asked.
- Puzzles come only from `data/questions.csv` via `scripts/build_puzzles.py`; never hand-edit `puzzles/*.json`.
- Run `npm test` before committing. The puzzle checks encode the picking rules (anchor largest, answers at least 8% of it, pies 10-90%).
- The game must never look like a data-viz lesson. The science page is a reward, unlocked after several days played.
- British English in all player-facing text.

## State at hand-over (28 Nov 2026)

- Hosting: GitHub Pages from `main`, root, custom domain `gutfeel.howtospeakdata.com` (CNAME `gutfeel` → `acotgreave.github.io` is live at the DNS host). The Actions-based deploy kept failing ("No artifacts named github-pages"), so it was removed; `.github/workflows/test.yml` only runs tests.
- Still to do with `gh` (owner is happy for Claude to do this; no manual checks):
  - Set Pages to branch mode: `gh api -X PUT repos/acotgreave/gutfeel/pages -f build_type=legacy -f "source[branch]=main" -f "source[path]=/"` (POST if Pages is not yet created), keep `cname` as `gutfeel.howtospeakdata.com`, then enforce HTTPS once the certificate exists (`-F https_enforced=true`).
  - Confirm the site loads at https://gutfeel.howtospeakdata.com.
- Placeholders in `js/config.js`: `tipUrl`, `contactEmail`, `apiBase` (Cloudflare Worker not yet deployed), `analytics`. `previewAll` is true for testing; set false at launch (first puzzle 30 Nov 2026).
- Each new design iteration is also published as its own Claude artifact page (M1–M14 so far) and logged in the design diary.
