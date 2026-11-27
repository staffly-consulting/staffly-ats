-- Per-job switch: show screening criteria on the public apply page.
ALTER TABLE "job_posts" ADD COLUMN "applyShowRequirements" BOOLEAN NOT NULL DEFAULT true;
