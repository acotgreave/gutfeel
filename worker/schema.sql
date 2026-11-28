-- One row per player per day. Only scores and a random id: no personal data.
CREATE TABLE IF NOT EXISTS results (
  date       TEXT    NOT NULL,
  player_id  TEXT    NOT NULL,
  score      INTEGER NOT NULL,
  s1 INTEGER, s2 INTEGER, s3 INTEGER, s4 INTEGER,   -- per-answer scores, for measuring difficulty
  created_at INTEGER NOT NULL,
  PRIMARY KEY (date, player_id)
);
CREATE INDEX IF NOT EXISTS results_by_day ON results (date, score);
