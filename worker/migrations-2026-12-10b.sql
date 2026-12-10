-- 10 Dec 2026 (b): guesses, true values, Easy, version and time taken on each result.
-- Run once on the live database AFTER migrations-2026-12-10.sql and BEFORE deploying the worker:
--   npx wrangler@4 d1 execute gutfeel --remote --file=migrations-2026-12-10b.sql
-- Older rows keep these empty; an empty easy counts as a normal play.
ALTER TABLE results ADD COLUMN g1 REAL;
ALTER TABLE results ADD COLUMN g2 REAL;
ALTER TABLE results ADD COLUMN g3 REAL;
ALTER TABLE results ADD COLUMN g4 REAL;
ALTER TABLE results ADD COLUMN g5 REAL;
ALTER TABLE results ADD COLUMN t1 REAL;
ALTER TABLE results ADD COLUMN t2 REAL;
ALTER TABLE results ADD COLUMN t3 REAL;
ALTER TABLE results ADD COLUMN t4 REAL;
ALTER TABLE results ADD COLUMN t5 REAL;
ALTER TABLE results ADD COLUMN easy INTEGER;
ALTER TABLE results ADD COLUMN version TEXT;
ALTER TABLE results ADD COLUMN seconds INTEGER;
