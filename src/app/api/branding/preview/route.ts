import { NextResponse } from "next/server";

import { getCurrentMember, getOrgContext } from "@/lib/auth";
import { getOrgBranding } from "@/lib/branding";
import { loadLogo } from "@/lib/candidate-profile";
import { renderProfilePdf } from "@/lib/profile-pdf/render";
import { sampleProfile } from "@/lib/profile-pdf/sample";
import {
  brandingSchema,
  readableTextOn,
} from "@/lib/validations/branding";

/**
 * GET /api/branding/preview — a sample profile PDF in the org's branding,
 * shown inline in the browser.
 *
 * Optional `name`, `color`, `footer` override the saved values so the preview
 * matches the form as typed, before saving. They go through the same schema as
 * a save; anything invalid falls back to the saved value rather than erroring,
 * because a half-typed hex color should not break the preview.
 *
 * Open to every member on every plan. The candidate is fictional, so nothing
 * leaves the app, and on a lower plan it shows what an upgrade buys.
 */

export const runtime = "nodejs";

export async function GET(request: Request) {
  const context = await getOrgContext();
  if (!context) {
    return NextResponse.json(
      { error: "Sign in with an active organization to preview branding." },
      { status: 401 },
    );
  }

  try {
    const [branding, member] = await Promise.all([
      getOrgBranding(context.orgId),
      getCurrentMember(context),
    ]);
    if (!branding) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }

    const params = new URL(request.url).searchParams;
    const draft = brandingSchema.safeParse({
      displayName: params.get("name") ?? "",
      color: params.get("color") || null,
      footerText: params.get("footer") ?? "",
    });

    const displayName =
      (draft.success && params.has("name")
        ? draft.data.displayName
        : branding.raw.displayName) ?? branding.resolved.displayName;
    const color =
      (draft.success ? draft.data.color : null) ?? branding.resolved.color;
    const footerText = draft.success && params.has("footer")
      ? draft.data.footerText
      : branding.resolved.footerText;

    const pdf = await renderProfilePdf(
      {
        displayName,
        color,
        colorForeground: readableTextOn(color),
        footerText,
        logo: await loadLogo(branding.raw.logoKey),
      },
      sampleProfile({
        name: member?.name ?? member?.email ?? "Your recruiter",
        email: member?.email ?? "recruiter@example.com",
      }),
    );

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        // Inline: opens in the browser's PDF viewer rather than downloading.
        "Content-Disposition": 'inline; filename="sample-profile.pdf"',
        "Cache-Control": "no-store, private",
        "Content-Length": String(pdf.byteLength),
      },
    });
  } catch (cause) {
    console.error("[GET /api/branding/preview] failed", cause);
    return NextResponse.json(
      { error: "Could not build the preview. Please try again." },
      { status: 500 },
    );
  }
}
