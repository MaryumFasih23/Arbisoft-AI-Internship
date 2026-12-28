-- Lets a repeated request be compared with the one that was saved.
-- The temporary default only covers rows that already exist.
ALTER TABLE "expenses" ADD COLUMN "request_hash" CHAR(64) NOT NULL DEFAULT '';
ALTER TABLE "expenses" ALTER COLUMN "request_hash" DROP DEFAULT;

ALTER TABLE "settlements" ADD COLUMN "request_hash" CHAR(64) NOT NULL DEFAULT '';
ALTER TABLE "settlements" ALTER COLUMN "request_hash" DROP DEFAULT;
