# Notes for Claude working on Gutfeel

- Owner: Andy Cotgreave. Claude handles all git work on this repo.
- Design history lives outside the repo: the design diary, question engine plan and question bank sheet (links in docs/LINKS.md). Log notable changes in the diary.
- Every new design iteration of the game gets its own published artifact page as well as a commit.
- Plain HTML, CSS and ES modules; no build step and no framework. Keep it that way unless asked.
- Puzzles come only from `data/questions.csv` via `scripts/build_puzzles.py`; never hand-edit `puzzles/*.json`.
- Run `npm test` before committing. The puzzle checks encode the picking rules (anchor largest, answers at least 8% of it, pies 10-90%).
- The game must never look like a data-viz lesson. The science page is a reward, unlocked after several days played.
- British English in all player-facing text.
