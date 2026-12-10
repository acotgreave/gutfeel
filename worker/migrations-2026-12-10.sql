-- 10 Dec 2026: Wednesday's no-given bar days have five answers. Run once on the live database,
-- BEFORE deploying the worker that writes s5:
--   npx wrangler@4 d1 execute gutfeel --remote --file=migrations-2026-12-10.sql
ALTER TABLE results ADD COLUMN s5 INTEGER;
