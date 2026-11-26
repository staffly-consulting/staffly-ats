import "server-only";

import type { Prisma } from "@prisma/client";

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
 * Assembles what the profile PDF needs, scoped to one org.
 *
 * Split into brand (loaded once) and per-candidate data, so a bulk download of
 * forty profiles fetches the logo once rather than forty times.
 */

export type Recruiter = { name: string; email: string };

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

export async function loadProfileBrand(
  orgId: string,
): Promise<ProfileBrand | null> {
  const branding = await getOrgBranding(orgId);
  if (!branding) return null;
  return {
    displayName: branding.resolved.displayName,
    color: branding.resolved.color,
    colorForeground: branding.resolved.colorForeground,
    footerText: branding.resolved.footerText,
    logo: await loadLogo(branding.raw.logoKey),
  };
}

const PROFILE_CANDIDATE_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  resumeFileUrl: true,
  extractedData: true,
  jobPost: { select: { title: true } },
  scores: {
    select: { overallScore: true, rationale: true },
    orderBy: { scoredAt: "desc" },
    take: 1,
  },
} satisfies Prisma.CandidateSelect;

export type ProfileCandidateRow = Prisma.CandidateGetPayload<{
  select: typeof PROFILE_CANDIDATE_SELECT;
}>;

/** The candidate's display name, best source first. */
export function candidateDisplayName(row: ProfileCandidateRow): string {
  return (
    parseExtractedData(row.extractedData)?.fullName ?? row.name ?? "Candidate"
  );
}

/** Null when the resume has not been extracted: nothing to format. */
export function toProfileData(
  row: ProfileCandidateRow,
  options: ProfileExportOptions,
  recruiter: Recruiter,
): ProfileData | null {
  const extracted = parseExtractedData(row.extractedData);
  if (!extracted) return null;

  const score = row.scores[0];

  return {
    name: extracted.fullName ?? row.name ?? "Candidate",
    jobTitle: row.jobPost?.title ?? null,
    extracted,
    summary: clientSafeSummary(extracted.rawSummary),
    contact: options.hideContact
      ? { kind: "recruiter", ...recruiter }
      : {
          kind: "candidate",
          email: extracted.email ?? row.email,
          phone: extracted.phone ?? row.phone,
        },
    score:
      options.includeScore && score
        ? { value: score.overallScore, rationale: score.rationale }
        : null,
    preparedAt: new Date(),
  };
}

/**
 * Candidates by id, org-scoped, in the order asked for. Ids belonging to
 * another org are simply absent — indistinguishable from ids that never
 * existed.
 */
export async function loadProfileCandidates(
  orgId: string,
  candidateIds: string[],
): Promise<ProfileCandidateRow[]> {
  const rows = await prisma.candidate.findMany({
    where: { orgId, id: { in: candidateIds } },
    select: PROFILE_CANDIDATE_SELECT,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return candidateIds
    .map((id) => byId.get(id))
    .filter((row): row is ProfileCandidateRow => row !== undefined);
}

/**
 * One candidate's profile. A tagged result so the route can say WHY there is
 * no profile: "not found" and "not read yet" need different answers, and the
 * second has an obvious fallback (the original file).
 */
export type ProfileLoad =
  | { ok: true; brand: ProfileBrand; profile: ProfileData }
  | { ok: false; reason: "not_found" | "not_extracted" };

export async function loadCandidateProfile(params: {
  orgId: string;
  candidateId: string;
  options: ProfileExportOptions;
  recruiter: Recruiter;
}): Promise<ProfileLoad> {
  const { orgId, candidateId, options, recruiter } = params;

  const [row] = await loadProfileCandidates(orgId, [candidateId]);
  if (!row) return { ok: false, reason: "not_found" };

  const profile = toProfileData(row, options, recruiter);
  if (!profile) return { ok: false, reason: "not_extracted" };

  const brand = await loadProfileBrand(orgId);
  if (!brand) return { ok: false, reason: "not_found" };

  return { ok: true, brand, profile };
}
