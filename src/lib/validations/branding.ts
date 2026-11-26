import { z } from "zod";

/**
 * Org branding input, and the logo file check.
 *
 * Pure — no server imports — so `scripts/branding.test.ts` can run it directly.
 */

/** Staffly's own brand color, used wherever an org has not set one. */
export const DEFAULT_BRAND_COLOR = "#003e9b";

export const MAX_LOGO_BYTES = 1024 * 1024;
export const MAX_DISPLAY_NAME_LENGTH = 80;
export const MAX_FOOTER_LENGTH = 200;

/** Blank → null, so "cleared" and "never set" are the same value. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((value) => (value === "" ? null : value))
    .nullable();

export const brandingSchema = z.object({
  displayName: optionalText(MAX_DISPLAY_NAME_LENGTH),
  footerText: optionalText(MAX_FOOTER_LENGTH),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #003e9b.")
    .transform((value) => value.toLowerCase())
    .nullable(),
});

export type BrandingInput = z.infer<typeof brandingSchema>;

export type LogoType = { extension: "png" | "jpg"; contentType: string };

/**
 * Identifies a logo by its magic bytes, never by the browser-supplied MIME
 * type or filename, both of which the client controls.
 *
 * PNG and JPEG only. SVG is refused on purpose: it is a script-capable format,
 * and the PDF renderer that consumes this logo cannot draw it anyway. WebP and
 * GIF are refused for the same renderer reason.
 */
export function sniffLogoType(bytes: Uint8Array): LogoType | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) {
    return { extension: "png", contentType: "image/png" };
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { extension: "jpg", contentType: "image/jpeg" };
  }
  return null;
}

/**
 * Black or white, whichever reads better on the brand color.
 *
 * Client-chosen colors range from pale yellow to navy, and white text on a
 * pale header is invisible. WCAG relative luminance with the usual 0.179
 * crossover — the point where both choices have equal contrast.
 */
export function readableTextOn(hex: string): "#000000" | "#ffffff" {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
