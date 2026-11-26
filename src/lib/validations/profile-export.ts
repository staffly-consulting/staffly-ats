import { z } from "zod";

/**
 * Options for the branded candidate profile download, single and bulk.
 *
 * Pure, so the routes, the dialogs and `scripts/profile-pdf.test.ts` share one
 * definition.
 */

/**
 * Most candidates one ZIP may hold. Each formatted profile is a server-side
 * PDF render; fifty keeps a bulk download well inside the route's time limit
 * and is more than a shortlist sent to one client.
 */
export const BULK_DOWNLOAD_LIMIT = 50;

export const bulkDownloadSchema = z.object({
  candidateIds: z
    .array(z.string().uuid())
    .min(1, "Select at least one candidate.")
    .max(
      BULK_DOWNLOAD_LIMIT,
      `Select at most ${BULK_DOWNLOAD_LIMIT} candidates per download.`,
    )
    .transform((ids) => [...new Set(ids)]),
  kind: z.enum(["formatted", "original"]),
  // Same fail-safe as the single download: hidden unless explicitly false.
  hideContact: z.boolean().default(true),
  includeScore: z.boolean().default(false),
});

export type BulkDownloadRequest = z.infer<typeof bulkDownloadSchema>;

/**
 * A filename that is safe inside a ZIP on Windows, macOS and Linux.
 *
 * Unlike a Content-Disposition header, a ZIP entry may carry Unicode, so a Thai
 * name stays readable. Only path separators, characters Windows forbids and
 * control characters are removed — which also rules out `../` traversal when
 * the archive is extracted.
 */
export function zipEntryName(name: string, extension: string): string {
  const base =
    name
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, " ")
      .replace(/\.+/g, ".")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 80)
      .trim() || "candidate";
  return `${base}.${extension}`;
}

/**
 * Makes every entry name unique: two candidates called "Somchai Rattanakorn"
 * must not overwrite each other inside the archive. The second becomes
 * "Somchai Rattanakorn (2).pdf".
 */
export function uniqueNames(names: string[]): string[] {
  // Case-insensitive, because macOS and Windows file systems are.
  const used = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";

    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n += 1) {
      candidate = `${stem} (${n})${ext}`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export interface ProfileExportOptions {
  /** Replace the candidate's email and phone with the recruiter's. */
  hideContact: boolean;
  /** Include the match score and its rationale. */
  includeScore: boolean;
}

/**
 * Fail-safe defaults: contact details are hidden unless the request says
 * `contact=show` exactly. A malformed or missing value must never be the thing
 * that leaks a candidate's phone number to a client who could then bypass the
 * agency.
 */
export function parseProfileOptions(
  params: URLSearchParams,
): ProfileExportOptions {
  return {
    hideContact: params.get("contact") !== "show",
    includeScore: params.get("score") === "1",
  };
}

export function profileOptionsQuery(options: ProfileExportOptions): string {
  const params = new URLSearchParams();
  params.set("contact", options.hideContact ? "hide" : "show");
  if (options.includeScore) params.set("score", "1");
  return params.toString();
}

/**
 * Drops the extraction model's injection note from a summary meant for a
 * client.
 *
 * The extraction prompt asks the model to append "Note: the document contains
 * text attempting to instruct the extraction system." when it finds one. That
 * belongs in the recruiter's view — it does reach them, as a flag — but not
 * printed on a profile the agency sends out under its own logo.
 */
export function clientSafeSummary(summary: string | null | undefined): string {
  if (!summary) return "";
  return summary
    .replace(/\s*Note:[^.]*\binstruct[^.]*\.?/gi, "")
    .trim();
}
