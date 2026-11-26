import "server-only";

import { getOrgBranding } from "@/lib/branding";
import { prisma } from "@/lib/prisma";
import type { ProfileBrand, ProfileData } from "@/lib/profile-pdf/render";
import { downloadObject } from "@/lib/storage";
import {
  clientSafeSummary,
  type ProfileExportOptions,
} from "@/lib/validations/profile-export";
import { parseExtractedData } from "@/lib/validations/resume";

/**
 * Assembles everything the profile PDF needs, scoped to one org.
 *
 * Returns a tagged result rather than null so the route can tell the user WHY
 * there is no profile: "not found" and "not read yet" need different answers,
 * and the second has an obvious fallback (the original file).
 */
export type ProfileLoad =
  | { ok: true; brand: ProfileBrand; profile: ProfileData }
  | { ok: false; reason: "not_found" | "not_extracted" };

export async function loadLogo(
  key: string | null,
): Promise<ProfileBrand["logo"]> {
  if (!key) return null;
  try {
    const { bytes } = await downloadObject(key);
    return {
      data: Buffer.from(bytes),
      format: key.toLowerCase().endsWith(".png") ? "png" : "jpg",
    };
  } catch (cause) {
    // A missing logo must not block a recruiter from sending a profile; the
    // band renders with the name alone.
    console.error(`[candidate-profile] could not load logo ${key}`, cause);
    return null;
  }
}

export async function loadCandidateProfile(params: {
  orgId: string;
  candidateId: string;
  options: ProfileExportOptions;
  recruiter: { name: string; email: string };
}): Promise<ProfileLoad> {
  const { orgId, candidateId, options, recruiter } = params;

  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, orgId },
    select: {
      name: true,
      email: true,
      phone: true,
      extractedData: true,
      jobPost: { select: { title: true } },
      scores: {
        select: { overallScore: true, rationale: true },
        orderBy: { scoredAt: "desc" },
        take: 1,
      },
    },
  });
  if (!candidate) return { ok: false, reason: "not_found" };

  const extracted = parseExtractedData(candidate.extractedData);
  if (!extracted) return { ok: false, reason: "not_extracted" };

  const branding = await getOrgBranding(orgId);
  if (!branding) return { ok: false, reason: "not_found" };

  const score = candidate.scores[0];

  return {
    ok: true,
    brand: {
      displayName: branding.resolved.displayName,
      color: branding.resolved.color,
      colorForeground: branding.resolved.colorForeground,
      footerText: branding.resolved.footerText,
      logo: await loadLogo(branding.raw.logoKey),
    },
    profile: {
      name: extracted.fullName ?? candidate.name ?? "Candidate",
      jobTitle: candidate.jobPost?.title ?? null,
      extracted,
      summary: clientSafeSummary(extracted.rawSummary),
      contact: options.hideContact
        ? { kind: "recruiter", ...recruiter }
        : {
            kind: "candidate",
            email: extracted.email ?? candidate.email,
            phone: extracted.phone ?? candidate.phone,
          },
      score:
        options.includeScore && score
          ? { value: score.overallScore, rationale: score.rationale }
          : null,
      preparedAt: new Date(),
    },
  };
}
