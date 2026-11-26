import { createElement, type ReactElement } from "react";

import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";

import {
  ProfileDocument,
  type ProfileBrand,
  type ProfileData,
} from "@/lib/profile-pdf/document";
import { registerProfileFonts } from "@/lib/profile-pdf/fonts";

export type { ProfileBrand, ProfileData };

/** The profile PDF, as a Buffer ready for a Response. */
export async function renderProfilePdf(
  brand: ProfileBrand,
  profile: ProfileData,
): Promise<Buffer> {
  registerProfileFonts();
  // `renderToBuffer` is typed to take a <Document> element directly; our
  // component renders one as its root, which the renderer accepts at runtime.
  const element = createElement(ProfileDocument, {
    brand,
    profile,
  }) as unknown as ReactElement<DocumentProps>;
  return renderToBuffer(element);
}

/**
 * `{name}-profile.pdf`, reduced to ASCII for the Content-Disposition header.
 * A fully Thai name reduces to nothing and falls back to `candidate`.
 */
export function profileFilename(name: string): string {
  const slug =
    name
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .slice(0, 60)
      .toLowerCase() || "candidate";
  return `${slug}-profile.pdf`;
}
