import { NextResponse } from "next/server";

import { checkPermission, getCurrentMember, getOrgContext } from "@/lib/auth";
import { loadCandidateProfile } from "@/lib/candidate-profile";
import { checkFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";
import { profileFilename, renderProfilePdf } from "@/lib/profile-pdf/render";
import { parseProfileOptions } from "@/lib/validations/profile-export";

/**
 * GET /api/candidates/[id]/profile — the branded, client-ready profile PDF.
 *
 * Query: `contact=show` to print the candidate's own email and phone (hidden
 * by default — see `parseProfileOptions`), `score=1` to include the score.
 *
 * Gated three ways, each with its own message:
 *   - session + org (401)
 *   - role: CANDIDATE_EXPORT, because this is a document leaving the app (403)
 *   - plan: BRANDED_PROFILES, Pipeline+ (402)
 *
 * The original resume is not behind the plan gate — it stays on
 * `getResumeUrlAction`, free on every plan.
 */

// Rendering needs Node APIs (fs for the fonts, Buffer); never the edge.
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const context = await getOrgContext();
  if (!context) {
    return NextResponse.json(
      { error: "Sign in with an active organization to download profiles." },
      { status: 401 },
    );
  }

  if (!(await checkPermission(context, PERMISSIONS.CANDIDATE_EXPORT))) {
    return NextResponse.json(
      {
        error:
          "Your role does not allow downloading candidate profiles. Ask an admin in your organization to change your role.",
      },
      { status: 403 },
    );
  }

  if (!(await checkFeature(context.orgId, FEATURES.BRANDED_PROFILES))) {
    return NextResponse.json(
      {
        error:
          "Formatted profiles require the Pipeline plan or above. The original resume is still available.",
      },
      { status: 402 },
    );
  }

  const options = parseProfileOptions(new URL(request.url).searchParams);

  try {
    const member = await getCurrentMember(context);
    const loaded = await loadCandidateProfile({
      orgId: context.orgId,
      candidateId: id,
      options,
      recruiter: {
        name: member?.name ?? member?.email ?? "Your recruiter",
        email: member?.email ?? "",
      },
    });

    if (!loaded.ok) {
      return loaded.reason === "not_found"
        ? NextResponse.json({ error: "Candidate not found." }, { status: 404 })
        : NextResponse.json(
            {
              error:
                "This resume has not been read yet, so there is nothing to format. Download the original instead, or try again once extraction finishes.",
            },
            { status: 409 },
          );
    }

    const pdf = await renderProfilePdf(loaded.brand, loaded.profile);

    console.info(
      `[profile] org ${context.orgId} user ${context.clerkUserId} downloaded profile for candidate ${id} (contact ${options.hideContact ? "hidden" : "shown"}, score ${options.includeScore ? "on" : "off"})`,
    );

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${profileFilename(loaded.profile.name)}"`,
        // Personal data: never cached by a proxy, never held by the browser.
        "Cache-Control": "no-store, private",
        "Content-Length": String(pdf.byteLength),
      },
    });
  } catch (cause) {
    console.error(`[GET /api/candidates/${id}/profile] failed`, cause);
    return NextResponse.json(
      { error: "Could not build the profile. Please try again." },
      { status: 500 },
    );
  }
}
