import { strToU8, zipSync, type Zippable } from "fflate";
import { NextResponse } from "next/server";

import { checkPermission, getCurrentMember, getOrgContext } from "@/lib/auth";
import {
  candidateDisplayName,
  loadProfileBrand,
  loadProfileCandidates,
  toProfileData,
  type ProfileCandidateRow,
} from "@/lib/candidate-profile";
import { checkFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";
import { renderProfilePdf } from "@/lib/profile-pdf/render";
import { downloadObject } from "@/lib/storage";
import {
  bulkDownloadSchema,
  uniqueNames,
  zipEntryName,
} from "@/lib/validations/profile-export";

/**
 * POST /api/candidates/download — several candidates as one ZIP.
 *
 * Body: `{ candidateIds, kind: "formatted" | "original", hideContact,
 * includeScore }`. POST rather than GET because the id list does not belong in
 * a URL (it lands in logs and browser history).
 *
 * Gating, both kinds: CANDIDATE_EXPORT. Opening one original resume on screen
 * is reading; zipping fifty is a bulk export of personal data, the same act as
 * the xlsx export and gated the same way. "formatted" additionally needs the
 * Pipeline plan. "original" needs no plan — the data is the customer's own.
 *
 * Candidates that cannot be included (not extracted yet, file missing) are
 * listed in a README inside the ZIP rather than failing the whole download.
 */

export const runtime = "nodejs";
// Fifty PDF renders, sequentially. Comfortably under this in practice.
export const maxDuration = 60;

/** Parallel storage downloads for originals: fast, without hammering Storage. */
const ORIGINAL_CONCURRENCY = 5;

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * A cookie-authenticated POST, so it must come from our own pages. A
 * cross-site form cannot send `application/json`, and browsers always attach
 * `Origin` to a POST; checking both closes CSRF without a token.
 */
function isSameOriginJson(request: Request): boolean {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return false;
  }
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function extensionOf(key: string): string {
  const match = key.match(/\.([a-z0-9]{1,5})$/i);
  return match ? match[1].toLowerCase() : "bin";
}

function zipFilename(
  rows: ProfileCandidateRow[],
  kind: "formatted" | "original",
  at: Date,
): string {
  const titles = new Set(rows.map((row) => row.jobPost?.title ?? ""));
  const title = titles.size === 1 ? [...titles][0] : "";
  const slug =
    title
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .slice(0, 50)
      .toLowerCase() || "candidates";
  const label = kind === "formatted" ? "profiles" : "resumes";
  return `${slug}-${label}-${at.toISOString().slice(0, 10)}.zip`;
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]);
      }
    }),
  );
  return results;
}

export async function POST(request: Request) {
  if (!isSameOriginJson(request)) return error("Bad request.", 400);

  const context = await getOrgContext();
  if (!context) {
    return error("Sign in with an active organization to download candidates.", 401);
  }

  if (!(await checkPermission(context, PERMISSIONS.CANDIDATE_EXPORT))) {
    return error(
      "Your role does not allow downloading candidates in bulk. Ask an admin in your organization to change your role.",
      403,
    );
  }

  const parsed = bulkDownloadSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return error(parsed.error.issues[0]?.message ?? "Invalid request.", 400);
  }
  const { candidateIds, kind, hideContact, includeScore } = parsed.data;

  if (
    kind === "formatted" &&
    !(await checkFeature(context.orgId, FEATURES.BRANDED_PROFILES))
  ) {
    return error(
      "Formatted profiles require the Pipeline plan or above. Original resumes are still available.",
      402,
    );
  }

  try {
    const rows = await loadProfileCandidates(context.orgId, candidateIds);
    if (rows.length === 0) return error("No candidates found.", 404);

    const names: string[] = [];
    const bodies: Uint8Array[] = [];
    const skipped: string[] = [];

    if (kind === "formatted") {
      const [brand, member] = await Promise.all([
        loadProfileBrand(context.orgId),
        getCurrentMember(context),
      ]);
      if (!brand) return error("Organization not found.", 404);
      const recruiter = {
        name: member?.name ?? member?.email ?? "Your recruiter",
        email: member?.email ?? "",
      };

      // Sequential on purpose: rendering is CPU-bound, so parallel renders
      // would only contend with each other and with every other request.
      for (const row of rows) {
        const profile = toProfileData(row, { hideContact, includeScore }, recruiter);
        if (!profile) {
          skipped.push(`${candidateDisplayName(row)} — resume not read yet`);
          continue;
        }
        names.push(zipEntryName(profile.name, "pdf"));
        bodies.push(new Uint8Array(await renderProfilePdf(brand, profile)));
      }
    } else {
      const files = await mapLimit(rows, ORIGINAL_CONCURRENCY, async (row) => {
        try {
          const { bytes } = await downloadObject(row.resumeFileUrl);
          return { row, bytes };
        } catch (cause) {
          console.error(`[bulk download] could not fetch ${row.resumeFileUrl}`, cause);
          return { row, bytes: null };
        }
      });
      for (const { row, bytes } of files) {
        if (!bytes) {
          skipped.push(`${candidateDisplayName(row)} — file could not be read`);
          continue;
        }
        names.push(zipEntryName(candidateDisplayName(row), extensionOf(row.resumeFileUrl)));
        bodies.push(bytes);
      }
    }

    if (bodies.length === 0) {
      return error(
        kind === "formatted"
          ? "None of the selected resumes have been read yet, so there is nothing to format. Download the originals instead."
          : "None of the selected resume files could be read.",
        409,
      );
    }

    const entries: Zippable = {};
    uniqueNames(names).forEach((name, index) => {
      entries[name] = bodies[index];
    });
    if (skipped.length > 0) {
      entries["NOT INCLUDED.txt"] = strToU8(
        `These candidates were selected but are not in this download:\r\n\r\n${skipped
          .map((line) => `- ${line}`)
          .join("\r\n")}\r\n`,
      );
    }

    // PDFs and DOCX are already compressed; a light level saves CPU for
    // almost no size difference.
    const zip = zipSync(entries, { level: 1 });
    const now = new Date();

    console.info(
      `[bulk download] org ${context.orgId} user ${context.clerkUserId} downloaded ${bodies.length} ${kind} file(s), ${skipped.length} skipped${
        kind === "formatted" ? ` (contact ${hideContact ? "hidden" : "shown"}, score ${includeScore ? "on" : "off"})` : ""
      }`,
    );

    return new NextResponse(zip, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipFilename(rows, kind, now)}"`,
        "Cache-Control": "no-store, private",
        "Content-Length": String(zip.byteLength),
        // Lets the UI tell the user some were left out without opening the ZIP.
        "X-Skipped-Count": String(skipped.length),
      },
    });
  } catch (cause) {
    console.error("[POST /api/candidates/download] failed", cause);
    return error("Could not build the download. Please try again.", 500);
  }
}
