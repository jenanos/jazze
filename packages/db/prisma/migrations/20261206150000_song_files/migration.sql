-- Original sheet-music files attached to songs, and upload links
-- (docs/decisions/0004-originalfiler-pa-volum.md). The bytes live on disk.

CREATE TABLE "song_files" (
    "id" TEXT NOT NULL,
    "song_id" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "uploaded_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "song_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "song_files_size_positive" CHECK ("size" > 0),
    CONSTRAINT "song_files_sha256_hex" CHECK ("sha256" ~ '^[0-9a-f]{64}$')
);

CREATE UNIQUE INDEX "song_files_song_id_sha256_key" ON "song_files"("song_id", "sha256");
CREATE INDEX "song_files_sha256_idx" ON "song_files"("sha256");

ALTER TABLE "song_files" ADD CONSTRAINT "song_files_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "song_files" ADD CONSTRAINT "song_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "song_file_upload_links" (
    "id" TEXT NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "song_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "client_id" VARCHAR(512),
    "max_files" INTEGER NOT NULL,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "song_file_upload_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "song_file_upload_links_token_hash_key" ON "song_file_upload_links"("token_hash");
CREATE INDEX "song_file_upload_links_expires_at_idx" ON "song_file_upload_links"("expires_at");

ALTER TABLE "song_file_upload_links" ADD CONSTRAINT "song_file_upload_links_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "song_file_upload_links" ADD CONSTRAINT "song_file_upload_links_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
