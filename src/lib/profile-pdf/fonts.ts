import path from "node:path";

import { Font } from "@react-pdf/renderer";

/**
 * Fonts for the profile PDF.
 *
 * The PDF standard fonts (Helvetica and friends) have no Thai glyphs, and a
 * Thai name rendered in them comes out as blank boxes. Sarabun (OFL, bundled in
 * `src/assets/fonts`) covers Thai and Latin in one family, so mixed text never
 * switches font mid-line.
 *
 * Read from disk rather than fetched: a render must not depend on a CDN being
 * up. `next.config.ts` traces the files into the deployed route.
 */

export const PROFILE_FONT = "Sarabun";

const FONT_DIR = path.join(process.cwd(), "src", "assets", "fonts");

let registered = false;

export function registerProfileFonts(): void {
  if (registered) return;
  registered = true;

  Font.register({
    family: PROFILE_FONT,
    fonts: [
      { src: path.join(FONT_DIR, "Sarabun-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "Sarabun-SemiBold.ttf"), fontWeight: 600 },
    ],
  });

  // Thai is written without spaces between words, so the renderer — which
  // only breaks lines at spaces or hyphenation points — would treat a whole
  // Thai sentence as one unbreakable word and run it off the page. The
  // hyphenation hook is the one place it asks "where may this word break?";
  // Intl.Segmenter answers with real Thai word boundaries.
  //
  // Non-Thai words come back whole, which also turns off English
  // hyphenation: "Develop-ment" on a client document looks careless.
  const thai = /[฀-๿]/;
  const segmenter = new Intl.Segmenter("th", { granularity: "word" });

  // The empty string between segments is what stops the renderer drawing a
  // hyphen at the break: it hyphenates only between two non-empty parts, and
  // Thai never takes a hyphen at a line end.
  Font.registerHyphenationCallback((word) => {
    if (!thai.test(word)) return [word];
    return Array.from(segmenter.segment(word)).flatMap((part) => [
      part.segment,
      "",
    ]);
  });
}
