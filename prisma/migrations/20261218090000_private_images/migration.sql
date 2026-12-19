ALTER TABLE "GeneratedImage"
  ALTER COLUMN "imageUrl" DROP NOT NULL,
  ADD COLUMN "originalKey" TEXT,
  ADD COLUMN "thumbnailKey" TEXT,
  ADD COLUMN "mimeType" TEXT,
  ADD COLUMN "byteLength" INTEGER,
  ADD COLUMN "sha256" TEXT,
  ADD CONSTRAINT "GeneratedImage_storage_shape" CHECK (
    ("imageUrl" IS NOT NULL AND "originalKey" IS NULL AND "thumbnailKey" IS NULL
       AND "mimeType" IS NULL AND "byteLength" IS NULL AND "sha256" IS NULL)
    OR
    ("imageUrl" IS NULL AND "originalKey" IS NOT NULL
       AND "mimeType" IS NOT NULL AND "mimeType" IN ('image/png', 'image/jpeg', 'image/webp')
       AND "byteLength" IS NOT NULL AND "byteLength" > 0
       AND "sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$')
  );

CREATE UNIQUE INDEX "GeneratedImage_originalKey_key" ON "GeneratedImage"("originalKey");
CREATE UNIQUE INDEX "GeneratedImage_thumbnailKey_key" ON "GeneratedImage"("thumbnailKey");

CREATE TYPE "ImageFileState" AS ENUM ('WRITING', 'CLEANUP', 'DELETING');
CREATE TYPE "ImageFileKind" AS ENUM ('ORIGINAL', 'THUMBNAIL', 'LEGACY_UPLOAD');

CREATE TABLE "ImageFileTask" (
  "id" TEXT NOT NULL,
  "imageId" TEXT,
  "ownerId" TEXT,
  "kind" "ImageFileKind" NOT NULL,
  "locator" TEXT NOT NULL,
  "state" "ImageFileState" NOT NULL,
  "writeToken" TEXT,
  "claimToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastErrorCode" TEXT,
  CONSTRAINT "ImageFileTask_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ImageFileTask_locator_key" ON "ImageFileTask"("locator");
CREATE INDEX "ImageFileTask_state_nextAttemptAt_idx" ON "ImageFileTask"("state", "nextAttemptAt");
CREATE INDEX "ImageFileTask_state_leaseUntil_idx" ON "ImageFileTask"("state", "leaseUntil");
CREATE INDEX "ImageFileTask_ownerId_idx" ON "ImageFileTask"("ownerId");
CREATE INDEX "ImageFileTask_imageId_idx" ON "ImageFileTask"("imageId");
CREATE UNIQUE INDEX "ImageFileTask_active_thumbnail" ON "ImageFileTask"("imageId")
  WHERE "kind" = 'THUMBNAIL' AND "state" = 'WRITING';

CREATE TABLE "ImageCleanupCursor" (
  "id" INTEGER NOT NULL,
  "after" TEXT,
  CONSTRAINT "ImageCleanupCursor_pkey" PRIMARY KEY ("id")
);
INSERT INTO "ImageCleanupCursor" ("id") VALUES (1);
