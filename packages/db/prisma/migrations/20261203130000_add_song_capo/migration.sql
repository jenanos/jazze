-- AlterTable
ALTER TABLE "songs" ADD COLUMN "capo" INTEGER;

-- A capo sits on fret 0 (none) to 12.
ALTER TABLE "songs" ADD CONSTRAINT "songs_capo_range" CHECK ("capo" IS NULL OR ("capo" >= 0 AND "capo" <= 12));
