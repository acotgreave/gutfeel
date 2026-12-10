-- One row per player per day. Only scores and a random id: no personal data.
CREATE TABLE IF NOT EXISTS results (
  date       TEXT    NOT NULL,
  player_id  TEXT    NOT NULL,
  score      INTEGER NOT NULL,
  s1 INTEGER, s2 INTEGER, s3 INTEGER, s4 INTEGER,   -- per-answer scores, for measuring difficulty
  s5 INTEGER,                                       -- the fifth answer on Wednesday's no-given bars; empty other days
  created_at INTEGER NOT NULL,
  arm        TEXT,                                  -- the colour test: 'blue' or 'orange'
  -- from v0.32 (empty on older rows): what was guessed and how it was played
  g1 REAL, g2 REAL, g3 REAL, g4 REAL, g5 REAL,      -- each guess, in the units the player saw
  t1 REAL, t2 REAL, t3 REAL, t4 REAL, t5 REAL,      -- the true value for each, same order and units
  easy       INTEGER,                               -- 1 = Easy (numbers shown); left out of percentiles
  version    TEXT,                                  -- game version, e.g. '0.32'
  seconds    INTEGER,                               -- puzzle opened to Am I right? tapped
  PRIMARY KEY (date, player_id)
);
CREATE INDEX IF NOT EXISTS results_by_day ON results (date, score);

-- The one-off "How's Gutfeel going?" prompt: one row per player.
CREATE TABLE IF NOT EXISTS feedback (
  player_id  TEXT    PRIMARY KEY,
  rating     TEXT    NOT NULL,   -- love | good | unsure | no
  comment    TEXT,
  arm        TEXT,
  days       INTEGER,            -- days played when they answered
  version    TEXT,
  created_at INTEGER NOT NULL,
  name       TEXT                -- the name vote: Gutfeel | Ish | Ballpark | Eyeball | Hunch
);
