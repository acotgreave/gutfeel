-- playgutfeel.com sign-ups (D1 database gutfeel-signups, EU jurisdiction). Run once:
--   npx wrangler@4 d1 execute gutfeel-signups --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS signups (
  email      TEXT PRIMARY KEY,      -- trimmed and lower-cased
  launch     INTEGER NOT NULL,      -- 1 = tell me when Gutfeel launches
  tester     INTEGER NOT NULL,      -- 1 = I'd like to test puzzles before launch
  source     TEXT,                  -- ?src= / utm_source, the in-app browser, the referring site, or direct (first sign-up)
  created_at TEXT NOT NULL,         -- ISO time of the first sign-up
  updated_at TEXT NOT NULL,         -- ISO time of the latest sign-up (choices are replaced)
  consent    TEXT,                  -- version of the page wording they agreed to
  token      TEXT                   -- random code for their unsubscribe link (/unsubscribe?t=...)
);
CREATE UNIQUE INDEX IF NOT EXISTS signups_token ON signups (token);
