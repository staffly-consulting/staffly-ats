import "server-only";

import type { JobPostStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { hasFeature, FEATURES } from "@/lib/plans";
import {
  parseApplicationForm,
  type ApplicationForm,
} from "@/lib/validations/application-form";

/**
 * Org-scoped reads for application forms and apply links, plus the one
 * UNSCOPED read in this file: the public page, which resolves an org from a
 * slug because the visitor has no session. That read returns only what the
 * page displays.
 */

export interface FormTemplateView {
  id: string;
  name: string;
  form: ApplicationForm;
  isDefault: boolean;
  updatedAt: string;
}

export async function listFormTemplates(
  orgId: string,
): Promise<FormTemplateView[]> {
  const rows = await prisma.formTemplate.findMany({
    where: { orgId },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    form: parseApplicationForm(row.fields),
    isDefault: row.isDefault,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export interface JobApplySettings {
  id: string;
  title: string;
  status: JobPostStatus;
  applyEnabled: boolean;
  applySlug: string | null;
  /** Null when the job has never had a form saved. */
  form: ApplicationForm | null;
  sourceCounts: { source: string; count: number }[];
}

export async function getJobApplySettings(
  orgId: string,
  jobPostId: string,
): Promise<JobApplySettings | null> {
  const job = await prisma.jobPost.findFirst({
    where: { id: jobPostId, orgId },
    select: {
      id: true,
      title: true,
      status: true,
      applyEnabled: true,
      applySlug: true,
      applicationForm: true,
    },
  });
  if (!job) return null;

  const grouped = await prisma.candidate.groupBy({
    by: ["source"],
    where: { orgId, jobPostId },
    _count: { _all: true },
  });

  return {
    id: job.id,
    title: job.title,
    status: job.status,
    applyEnabled: job.applyEnabled,
    applySlug: job.applySlug,
    form: job.applicationForm === null ? null : parseApplicationForm(job.applicationForm),
    sourceCounts: grouped
      .filter((g) => g.source !== null)
      .map((g) => ({ source: g.source as string, count: g._count._all }))
      .sort((a, b) => b.count - a.count),
  };
}

/**
 * Why a link is not taking applications. Each reason is shown to the
 * applicant identically ("no longer accepting applications"); the distinction
 * exists for logs and for the recruiter's own view.
 */
export type ApplyClosedReason =
  | "not_found"
  | "link_off"
  | "job_not_open"
  | "plan";

export interface PublicApplyPage {
  jobPostId: string;
  orgId: string;
  title: string;
  description: string | null;
  form: ApplicationForm;
}

/**
 * Resolves a public slug. UNSCOPED by design — the slug is the only input —
 * so it selects nothing beyond what the page renders and the submission needs.
 */
export async function getPublicApplyPage(
  slug: string,
): Promise<
  | { open: true; page: PublicApplyPage }
  | { open: false; reason: ApplyClosedReason; orgId: string | null }
> {
  const job = await prisma.jobPost.findUnique({
    where: { applySlug: slug },
    select: {
      id: true,
      orgId: true,
      title: true,
      description: true,
      status: true,
      applyEnabled: true,
      applicationForm: true,
      organization: {
        select: {
          planTier: true,
          stripeSubscriptionStatus: true,
          requiresSubscription: true,
        },
      },
    },
  });

  if (!job) return { open: false, reason: "not_found", orgId: null };
  if (!job.applyEnabled) return { open: false, reason: "link_off", orgId: job.orgId };
  if (job.status !== "OPEN") return { open: false, reason: "job_not_open", orgId: job.orgId };
  // A downgrade closes the link rather than breaking it.
  if (!hasFeature(job.organization, FEATURES.APPLY_LINKS)) {
    return { open: false, reason: "plan", orgId: job.orgId };
  }

  return {
    open: true,
    page: {
      jobPostId: job.id,
      orgId: job.orgId,
      title: job.title,
      description: job.description,
      form: parseApplicationForm(job.applicationForm),
    },
  };
}

/** Has this email already applied to this job? Case-insensitive. */
export async function hasAlreadyApplied(
  jobPostId: string,
  email: string,
): Promise<boolean> {
  const existing = await prisma.candidate.findFirst({
    where: { jobPostId, email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  return existing !== null;
}
