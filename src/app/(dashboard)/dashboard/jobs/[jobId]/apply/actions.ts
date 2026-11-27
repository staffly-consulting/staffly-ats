"use server";

import { randomBytes } from "node:crypto";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { permissionError, requireOrgContext } from "@/lib/auth";
import { assertFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import {
  applicationFormSchema,
  makeApplySlug,
} from "@/lib/validations/application-form";

/**
 * Per-job apply link: turn it on or off, and save the job's own form.
 * Same gate as editing the job post, plus the Pipeline plan.
 */

export type ApplyActionResult =
  | { ok: true; slug?: string | null }
  | { ok: false; error: string };

async function guard(): Promise<
  { ok: true; orgId: string } | { ok: false; error: string }
> {
  const context = await requireOrgContext();
  const denied = await permissionError(context, PERMISSIONS.JOB_POST_WRITE);
  if (denied) return denied;
  try {
    await assertFeature(context.orgId, FEATURES.APPLY_LINKS);
  } catch {
    return { ok: false, error: "Apply links require the Pipeline plan or above." };
  }
  return { ok: true, orgId: context.orgId };
}

/** Six characters of [a-z0-9]: enough that slugs cannot be enumerated. */
function randomSuffix(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
}

export async function setApplyEnabledAction(
  jobPostId: string,
  enabled: boolean,
): Promise<ApplyActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;
  const { orgId } = allowed;

  const job = await prisma.jobPost.findFirst({
    where: { id: jobPostId, orgId },
    select: { title: true, applySlug: true },
  });
  if (!job) return { ok: false, error: "Job post not found." };

  // The slug is minted once, on first enable, and kept forever after — so a
  // link posted on LinkedIn keeps working when it is switched back on.
  if (job.applySlug || !enabled) {
    await prisma.jobPost.updateMany({
      where: { id: jobPostId, orgId },
      data: { applyEnabled: enabled },
    });
    revalidatePath(`/dashboard/jobs/${jobPostId}/apply`);
    return { ok: true, slug: job.applySlug };
  }

  // A collision on the unique index is astronomically unlikely, but cheap to
  // survive.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const slug = makeApplySlug(job.title, randomSuffix());
    try {
      await prisma.jobPost.updateMany({
        where: { id: jobPostId, orgId },
        data: { applyEnabled: true, applySlug: slug },
      });
      revalidatePath(`/dashboard/jobs/${jobPostId}/apply`);
      return { ok: true, slug };
    } catch (cause) {
      if (
        cause instanceof Prisma.PrismaClientKnownRequestError &&
        cause.code === "P2002"
      ) {
        continue;
      }
      console.error("[setApplyEnabledAction] failed", cause);
      return { ok: false, error: "Could not turn on the apply link." };
    }
  }
  return { ok: false, error: "Could not create a link. Please try again." };
}

export async function setShowRequirementsAction(
  jobPostId: string,
  show: boolean,
): Promise<ApplyActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;
  if (typeof show !== "boolean") return { ok: false, error: "Invalid value." };

  const result = await prisma.jobPost.updateMany({
    where: { id: jobPostId, orgId: allowed.orgId },
    data: { applyShowRequirements: show },
  });
  if (result.count === 0) return { ok: false, error: "Job post not found." };
  revalidatePath(`/dashboard/jobs/${jobPostId}/apply`);
  return { ok: true };
}

export async function saveJobFormAction(
  jobPostId: string,
  input: unknown,
): Promise<ApplyActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;

  const parsed = applicationFormSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid form." };
  }

  try {
    const result = await prisma.jobPost.updateMany({
      where: { id: jobPostId, orgId: allowed.orgId },
      data: { applicationForm: parsed.data },
    });
    if (result.count === 0) return { ok: false, error: "Job post not found." };
    revalidatePath(`/dashboard/jobs/${jobPostId}/apply`);
    return { ok: true };
  } catch (cause) {
    console.error("[saveJobFormAction] failed", cause);
    return { ok: false, error: "Could not save the form." };
  }
}
