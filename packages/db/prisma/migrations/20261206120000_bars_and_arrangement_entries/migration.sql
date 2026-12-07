-- Bars in sections, tempo and time signature on songs, and arrangement
-- entries with an optional note (docs/decisions/0003-takter-i-seksjoner.md).

-- Sections keep chord_lines until they are saved again; then chart is set.
ALTER TABLE "sections" ADD COLUMN "chart" JSONB;
ALTER TABLE "original_sections" ADD COLUMN "chart" JSONB;

ALTER TABLE "songs" ADD COLUMN "tempo" INTEGER;
ALTER TABLE "songs" ADD CONSTRAINT "songs_tempo_range" CHECK ("tempo" IS NULL OR ("tempo" >= 20 AND "tempo" <= 400));
ALTER TABLE "songs" ADD COLUMN "time_signature" TEXT;

-- arrangement: text[] of section ids → jsonb [{ "section": id }], order kept.
ALTER TABLE "songs" ADD COLUMN "arrangement_entries" JSONB NOT NULL DEFAULT '[]';
UPDATE "songs" SET "arrangement_entries" = COALESCE(
  (SELECT jsonb_agg(jsonb_build_object('section', entry) ORDER BY position)
     FROM unnest("arrangement") WITH ORDINALITY AS t(entry, position)),
  '[]'::jsonb);
ALTER TABLE "songs" DROP COLUMN "arrangement";
ALTER TABLE "songs" RENAME COLUMN "arrangement_entries" TO "arrangement";

ALTER TABLE "original_songs" ADD COLUMN "arrangement_entries" JSONB NOT NULL DEFAULT '[]';
UPDATE "original_songs" SET "arrangement_entries" = COALESCE(
  (SELECT jsonb_agg(jsonb_build_object('section', entry) ORDER BY position)
     FROM unnest("arrangement") WITH ORDINALITY AS t(entry, position)),
  '[]'::jsonb);
ALTER TABLE "original_songs" DROP COLUMN "arrangement";
ALTER TABLE "original_songs" RENAME COLUMN "arrangement_entries" TO "arrangement";
