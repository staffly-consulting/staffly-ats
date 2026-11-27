-- Public apply links: per-job application forms, reusable templates, and
-- application source tracking.

-- AlterTable
ALTER TABLE "job_posts"
  ADD COLUMN "applicationForm" JSONB,
  ADD COLUMN "applySlug" TEXT,
  ADD COLUMN "applyEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "job_posts_applySlug_key" ON "job_posts"("applySlug");

-- AlterTable
ALTER TABLE "candidates"
  ADD COLUMN "source" TEXT,
  ADD COLUMN "applicationAnswers" JSONB;

CREATE INDEX "candidates_jobPostId_email_idx" ON "candidates"("jobPostId", "email");

-- CreateTable
CREATE TABLE "form_templates" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "form_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "form_templates_orgId_idx" ON "form_templates"("orgId");

ALTER TABLE "form_templates" ADD CONSTRAINT "form_templates_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS, the same shape as every other tenant table. No grant accompanies it:
-- the rls_hardening migration revoked the PostgREST roles' default
-- privileges, so this table is born unreachable and the policy is what holds
-- the line the day a grant is added. `npm run test:rls` checks both.
alter table public.form_templates enable row level security;

create policy "form_templates_tenant_isolation"
  on public.form_templates
  for all
  to authenticated
  using ("orgId" = public.staffly_org_id())
  with check ("orgId" = public.staffly_org_id());
