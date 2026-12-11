-- Personal unsubscribe links: a random code per person (32 hex characters), used in
-- https://playgutfeel.com/unsubscribe?t=<code>. Run once, before deploying the worker that needs it:
--   npx wrangler@4 d1 execute gutfeel-signups --remote --yes --file=migrations-2026-12-11.sql
ALTER TABLE signups ADD COLUMN token TEXT;
UPDATE signups SET token = lower(hex(randomblob(16))) WHERE token IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS signups_token ON signups (token);
