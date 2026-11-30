-- 30 Nov 2026: the colour test and the feedback prompt. Run once on the live database:
--   npx wrangler@4 d1 execute gutfeel --remote --file=migrations-2026-11-30.sql
ALTER TABLE results ADD COLUMN arm TEXT;
CREATE TABLE IF NOT EXISTS feedback (
  player_id  TEXT    PRIMARY KEY,
  rating     TEXT    NOT NULL,
  comment    TEXT,
  arm        TEXT,
  days       INTEGER,
  version    TEXT,
  created_at INTEGER NOT NULL,
  name       TEXT                -- the name vote: Gutfeel | Ish | Ballpark | Eyeball | Hunch
);
