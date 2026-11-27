import "server-only";

import { createTranslator } from "next-intl";

import en from "../../messages/en.json";
import th from "../../messages/th.json";

/**
 * Language for the PUBLIC apply page.
 *
 * The rest of the app takes its language from the signed-in user's profile
 * (`src/i18n/request.ts`). An applicant has no profile, so this picks from an
 * explicit `?lang=`, then the browser's Accept-Language, then English — and
 * builds its own translator rather than going through the request config.
 */

export type ApplyLanguage = "en" | "th";

export function resolveApplyLanguage(
  requested: string | null | undefined,
  acceptLanguage: string | null,
): ApplyLanguage {
  if (requested === "th" || requested === "en") return requested;
  // First listed language wins; "th-TH,th;q=0.9,en;q=0.8" → Thai.
  const first = acceptLanguage?.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("th") ? "th" : "en";
}

export function applyTranslator(language: ApplyLanguage) {
  return createTranslator({
    locale: language === "th" ? "th-TH" : "en-US",
    messages: language === "th" ? th : en,
    namespace: "applyPage",
  });
}
