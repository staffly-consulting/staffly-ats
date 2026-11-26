import "server-only";

import { prisma } from "@/lib/prisma";
import { createSignedUrl } from "@/lib/storage";
import { DEFAULT_BRAND_COLOR, readableTextOn } from "@/lib/validations/branding";

/**
 * The org's branding, resolved for display.
 *
 * Two shapes, because two kinds of caller exist: the settings form needs to
 * know what is actually SET (`raw`), while the PDF and the apply page need
 * something to render (`resolved`), with every gap filled by a default.
 */
export interface OrgBranding {
  raw: {
    displayName: string | null;
    color: string | null;
    footerText: string | null;
    logoKey: string | null;
  };
  resolved: {
    displayName: string;
    color: string;
    /** Text color that reads on `color`. */
    colorForeground: string;
    footerText: string | null;
  };
  /** Short-lived signed URL, or null when there is no logo. */
  logoUrl: string | null;
}

export async function getOrgBranding(
  orgId: string,
): Promise<OrgBranding | null> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: {
      name: true,
      brandDisplayName: true,
      brandColor: true,
      brandFooterText: true,
      brandLogoKey: true,
    },
  });
  if (!org) return null;

  const color = org.brandColor ?? DEFAULT_BRAND_COLOR;

  return {
    raw: {
      displayName: org.brandDisplayName,
      color: org.brandColor,
      footerText: org.brandFooterText,
      logoKey: org.brandLogoKey,
    },
    resolved: {
      displayName: org.brandDisplayName ?? org.name,
      color,
      colorForeground: readableTextOn(color),
      footerText: org.brandFooterText,
    },
    logoUrl: org.brandLogoKey
      ? await createSignedUrl(org.brandLogoKey, 60 * 60)
      : null,
  };
}
