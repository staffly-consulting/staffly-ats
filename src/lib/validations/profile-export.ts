/**
 * Options for the branded candidate profile download.
 *
 * Pure, so the route, the dialog and `scripts/profile-pdf.test.ts` share one
 * definition of the query string.
 */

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
