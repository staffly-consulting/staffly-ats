-- Org branding for client-facing output (profile PDF, public apply page).
--
-- Nullable columns on an existing table: no backfill, no rewrite, and the
-- organizations RLS policy already covers them.
ALTER TABLE "organizations"
  ADD COLUMN "brandLogoKey" TEXT,
  ADD COLUMN "brandColor" TEXT,
  ADD COLUMN "brandDisplayName" TEXT,
  ADD COLUMN "brandFooterText" TEXT;
