# Gutfeel

Four answers a day. Drag to guess, then watch the truth land.

A daily guessing game that gets harder through the week: bars Monday to Wednesday (biggest given, a smaller one given, none given), then and now on Thursday, circles on Friday, a colour ramp on Saturday and one pie on Sunday.

## Run it locally

No build step. Any static server works:

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Add `?date=2026-12-05` to the address to play a given day.

## How it fits together

| Path | What it is |
| --- | --- |
| `index.html`, `css/app.css` | The page and its look |
| `js/app.js` | Routes, the daily game flow, results, stats, archive, settings, support, the science reward |
| `js/games/bars.js`, `pies.js`, `slopes.js` | The three chart games: dragging, the four-beat reveal, scores |
| `js/score.js` | Scoring rules (ratio for bars, percentage points for pies, axis distance for slopes) |
| `js/storage.js` | Results, settings and streaks, kept on the player's device |
| `js/config.js` | Switches: results API, analytics, tip jar, contact, science page, preview mode |
| `data/questions.csv` | The question bank, one row per answer (exported from the bank sheet) |
| `scripts/build_puzzles.py` | Turns the CSV into `puzzles/YYYY-MM-DD.json` and `puzzles/index.json` |
| `worker/` | Optional Cloudflare Worker + D1 database for "better than X% of players" |
| `tests/` | `npm test` (Node 20+): scoring, axes and checks on every puzzle file |

## Adding puzzles

1. Add rows to `data/questions.csv` (same columns as the bank sheet).
2. Run `python3 scripts/build_puzzles.py`.
3. Run `npm test`, which checks each puzzle against the picking rules.
4. Commit. Pushing to `main` deploys.

## Deploying

From v0.52 the game is also published to https://playgutfeel.com/play/ by the Deploy workflow (see CLAUDE.md, "The move to playgutfeel.com"). GitHub Pages serves the `main` branch directly (**Settings → Pages → Source: Deploy from a branch → main, / (root)**), at https://gutfeel.howtospeakdata.com. Every push to `main` is live a minute or two later. The Test workflow checks scoring and every puzzle file on each push.

Before launch, set `previewAll: false` in `js/config.js`.

## Results service (optional)

See `worker/wrangler.toml.example`. Once deployed, put its URL in `apiBase` in `js/config.js`. Without it the game works and simply hides "better than X%".

## Privacy

No accounts. Results stay on the device. With the results service on, only scores and a random anonymous id are sent.
