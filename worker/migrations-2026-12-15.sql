-- Product events (v0.52): one row each time a puzzle is opened, finished, shared and so on.
-- Only the random player id, as in results: nothing personal. Run once, before deploying the worker that needs it.
CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER NOT NULL,   -- when it arrived (ms)
  day        TEXT    NOT NULL,   -- the UTC day it arrived, YYYY-MM-DD
  player_id  TEXT    NOT NULL,
  event      TEXT    NOT NULL,   -- puzzle_opened | guesses_locked | score | shared | returned | ...
  date       TEXT,               -- the puzzle's date, where the event is about one
  detail     TEXT,               -- small JSON: method, how, score, type, from...
  src        TEXT,               -- where the player first came from (?src= on their first visit), e.g. share
  version    TEXT,
  tester     INTEGER             -- 1 = tester mode: leave out of player counts
);
CREATE INDEX IF NOT EXISTS events_by_day ON events (day, event);
CREATE INDEX IF NOT EXISTS events_by_player ON events (player_id, day);
