import { NextResponse } from "next/server";

import { inngest } from "@/inngest/client";
import { getPublicApplyPage, hasAlreadyApplied } from "@/lib/application-forms";
import { classifyDocument } from "@/lib/document-classifier";
import { checkIngestionAllowance } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { createRateLimiter } from "@/lib/rate-limit";
import { resumeObjectPath, uploadObject } from "@/lib/storage";
import { recordApplicationUsage } from "@/lib/usage";
import {
  MAX_RESUME_UPLOAD_BYTES,
  applicantSchema,
  isValidApplySlug,
  normalizeSource,
  sniffResumeType,
  validateAnswers,
} from "@/lib/validations/application-form";

/**
 * POST /api/apply/[slug] — a public job application. No session.
 *
 * Order matters: every check that can reject the request runs BEFORE anything
 * is stored or counted, so a rejected application never costs the customer an
 * application from their pool.
 *
 *   1. rate limit (per IP, best effort — see `rate-limit.ts`)
 *   2. link open? (job OPEN, link on, plan includes apply links)
 *   3. fields valid against THIS job's form
 *   4. file is a real PDF/DOC/DOCX by its bytes, under 4 MB
 *   5. not a duplicate (same email, same job)
 *   6. org can ingest (subscription active, trial cap not hit)
 *   7. the file is actually a resume (the same classifier the inbox uses).
 *      With no bot check on this form, this is what keeps junk uploads from
 *      being billed as applications.
 *
 * Then: upload, create the candidate, count usage, and hand off to the same
 * extract → score pipeline as an emailed resume.
 */

export const runtime = "nodejs";

const allow = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

type ErrorCode =
  | "closed"
  | "invalid"
  | "fileType"
  | "fileSize"
  | "duplicate"
  | "notResume"
  | "rateLimited"
  | "server";

function fail(code: ErrorCode, status: number, error?: string) {
  return NextResponse.json({ code, error }, { status });
}

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!isValidApplySlug(slug)) return fail("closed", 404);

  if (!allow(clientIp(request))) return fail("rateLimited", 429);

  // Refuse an oversized body before reading it. The file cap plus room for
  // the text fields.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_RESUME_UPLOAD_BYTES + 256 * 1024) return fail("fileSize", 413);

  const link = await getPublicApplyPage(slug);
  if (!link.open) return fail("closed", 410);
  const { page } = link;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("invalid", 400);
  }

  const applicant = applicantSchema.safeParse({
    name: form.get("name"),
    email: form.get("email"),
    phone: form.get("phone"),
    consent: form.get("consent") === "true",
  });
  if (!applicant.success) {
    return fail("invalid", 400, applicant.error.issues[0]?.message);
  }

  let rawAnswers: Record<string, unknown> = {};
  const answersText = form.get("answers");
  if (typeof answersText === "string" && answersText.length > 0) {
    if (answersText.length > 100_000) return fail("invalid", 400);
    try {
      const parsed: unknown = JSON.parse(answersText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        rawAnswers = parsed as Record<string, unknown>;
      }
    } catch {
      return fail("invalid", 400);
    }
  }
  const answers = validateAnswers(page.form, rawAnswers);
  if (!answers.ok) return fail("invalid", 400, answers.error);

  const file = form.get("resume");
  if (!(file instanceof File) || file.size === 0) return fail("invalid", 400);
  if (file.size > MAX_RESUME_UPLOAD_BYTES) return fail("fileSize", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffResumeType(bytes);
  if (!type) return fail("fileType", 415);

  const { name, email, phone } = applicant.data;

  try {
    if (await hasAlreadyApplied(page.jobPostId, email)) {
      return fail("duplicate", 409);
    }

    const allowance = await checkIngestionAllowance(page.orgId);
    if (!allowance.allowed) {
      console.warn(
        `[apply] org ${page.orgId} cannot ingest (${allowance.reason}); refusing application to ${page.jobPostId}`,
      );
      return fail("closed", 410);
    }

    // A COPY: the PDF reader inside the classifier transfers (detaches) the
    // buffer it is given, which would leave `bytes` empty for the upload
    // below — "Cannot perform ArrayBuffer.prototype.slice on a detached
    // ArrayBuffer". The inbox path never hit this because it decodes a fresh
    // Buffer for each use.
    const verdict = await classifyDocument(
      bytes.slice(),
      `resume.${type.extension}`,
      type.contentType,
    );
    if (!verdict.keep) {
      console.info(`[apply] rejected upload for ${page.jobPostId}: ${verdict.reason}`);
      return fail("notResume", 422);
    }

    const candidateId = crypto.randomUUID();
    const stored = await uploadObject(
      resumeObjectPath(page.orgId, candidateId, `resume.${type.extension}`),
      bytes,
      type.contentType,
    );

    await prisma.candidate.create({
      data: {
        id: candidateId,
        orgId: page.orgId,
        jobPostId: page.jobPostId,
        name,
        email,
        phone,
        resumeFileUrl: stored.key,
        source: normalizeSource(form.get("source")?.toString()),
        applicationAnswers: answers.answers as unknown as object,
        status: "NEW",
      },
    });

    const usage = await recordApplicationUsage({ orgId: page.orgId, candidateId });

    // After the candidate exists, a failed hand-off must not fail the
    // application: the applicant HAS applied. The candidate stays in NEW,
    // and the error is logged for follow-up.
    try {
      await inngest.send([
        { name: "candidate/created", data: { orgId: page.orgId, candidateId } },
        ...(usage?.wasOverage
          ? [
              {
                name: "billing/overage-recorded" as const,
                data: {
                  orgId: page.orgId,
                  candidateId,
                  ledgerEntryId: usage.ledgerEntryId,
                  stripeCustomerId: usage.stripeCustomerId,
                },
              },
            ]
          : []),
      ]);
    } catch (cause) {
      console.error(`[apply] could not enqueue candidate ${candidateId}`, cause);
    }

    console.info(
      `[apply] org ${page.orgId} job ${page.jobPostId} new candidate ${candidateId} source=${normalizeSource(form.get("source")?.toString())}`,
    );
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (cause) {
    console.error(`[POST /api/apply/${slug}] failed`, cause);
    return fail("server", 500);
  }
}
