import type { Metadata } from "next";

import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApplyForm, type ApplyLabels } from "@/components/apply/apply-form";
import { getPublicApplyPage } from "@/lib/application-forms";
import { applyTranslator, resolveApplyLanguage } from "@/lib/apply-i18n";
import { getOrgBranding } from "@/lib/branding";
import {
  isValidApplySlug,
  normalizeSource,
  toPublicField,
} from "@/lib/validations/application-form";

/**
 * The public apply page. No login: anyone with the link can apply.
 *
 * A closed link (job closed, link switched off, plan downgraded) renders a
 * calm "no longer accepting" page rather than a 404, so an old LinkedIn post
 * explains itself. Only a slug that never existed is a 404.
 */

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ source?: string; utm_source?: string; lang?: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  if (!isValidApplySlug(slug)) return { title: "Apply" };
  const result = await getPublicApplyPage(slug);
  return {
    title: result.open ? `Apply: ${result.page.title}` : "Apply",
    // Each job's page is meant to be shared, not indexed as part of our site.
    robots: { index: false },
  };
}

export default async function ApplyPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const query = await searchParams;
  if (!isValidApplySlug(slug)) notFound();

  const result = await getPublicApplyPage(slug);
  if (!result.open && result.reason === "not_found") notFound();

  const orgId = result.open ? result.page.orgId : result.orgId;
  const branding = orgId ? await getOrgBranding(orgId) : null;
  if (!branding) notFound();

  const language = resolveApplyLanguage(
    query.lang,
    (await headers()).get("accept-language"),
  );
  const t = applyTranslator(language);
  const brandName = branding.resolved.displayName;
  const source = normalizeSource(query.source ?? query.utm_source);

  const labels: ApplyLabels = {
    name: t("name"),
    email: t("email"),
    phone: t("phone"),
    resume: t("resume"),
    resumeHint: t("resumeHint"),
    consent: t("consent", { company: brandName }),
    required: t("required"),
    optional: t("optional"),
    choose: t("choose"),
    yes: t("yes"),
    no: t("no"),
    submit: t("submit"),
    submitting: t("submitting"),
    successTitle: t("successTitle"),
    successBody: t("successBody", { company: brandName }),
    errors: {
      required: t("errors.required"),
      email: t("errors.email"),
      fileType: t("errors.fileType"),
      fileSize: t("errors.fileSize"),
      duplicate: t("errors.duplicate"),
      closed: t("errors.closed"),
      notResume: t("errors.notResume"),
      rateLimited: t("errors.rateLimited"),
      invalid: t("errors.invalid"),
      server: t("errors.server"),
    },
  };

  // The right-hand card: description and/or the job's requirements.
  const details = result.open
    ? {
        description: result.page.description,
        requirements: result.page.requirements,
        niceToHave: result.page.niceToHave,
      }
    : null;
  const hasDetails = Boolean(
    details &&
      (details.description ||
        details.requirements.length > 0 ||
        details.niceToHave.length > 0),
  );

  const otherLanguage = language === "th" ? "en" : "th";
  const switchParams = new URLSearchParams();
  if (query.source) switchParams.set("source", query.source);
  switchParams.set("lang", otherLanguage);

  return (
    <div className="min-h-svh bg-muted/30">
      <header
        className="px-4 py-4 sm:px-6"
        style={{
          backgroundColor: branding.resolved.color,
          color: branding.resolved.colorForeground,
        }}
      >
        <div
          className={`mx-auto flex items-center justify-between gap-3 ${
            hasDetails ? "max-w-5xl" : "max-w-2xl"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            {branding.logoUrl ? (
              // A signed URL to a private bucket; next/image would need the
              // storage host whitelisted for no benefit here.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.logoUrl}
                alt={brandName}
                className="h-8 w-auto max-w-32 rounded bg-white object-contain p-0.5"
              />
            ) : null}
            <span className="truncate text-sm font-semibold">{brandName}</span>
          </div>
          <Link
            href={`/apply/${slug}?${switchParams}`}
            className="shrink-0 text-xs underline underline-offset-2 opacity-90 hover:opacity-100"
          >
            {otherLanguage === "th" ? "ภาษาไทย" : "English"}
          </Link>
        </div>
      </header>

      <main
        className={
          hasDetails
            ? "mx-auto max-w-5xl px-4 py-8 sm:px-6"
            : "mx-auto max-w-2xl px-4 py-8 sm:px-6"
        }
      >
        {result.open ? (
          <div className="space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t("applyFor")}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight">{result.page.title}</h1>
            </div>

            {/* Form on the left, job description on the right. On a phone the
                description comes first, in a shorter scrolling card, so the
                applicant reads the role before the form. */}
            <div
              className={
                hasDetails
                  ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]"
                  : ""
              }
            >
              {hasDetails && details ? (
                <aside className="rounded-xl border border-border bg-card lg:sticky lg:top-6 lg:order-2">
                  <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">
                    {t("jobDescription")}
                  </h2>
                  <div
                    tabIndex={0}
                    className="max-h-72 space-y-5 overflow-y-auto px-5 py-4 text-sm leading-relaxed text-muted-foreground lg:max-h-[calc(100svh-8rem)]"
                  >
                    {details.description ? (
                      <p className="whitespace-pre-line">{details.description}</p>
                    ) : null}
                    {(
                      [
                        ["requirements", details.requirements],
                        ["niceToHave", details.niceToHave],
                      ] as const
                    ).map(([key, items]) =>
                      items.length > 0 ? (
                        <section key={key} className="space-y-2">
                          <h3 className="text-sm font-semibold text-foreground">{t(key)}</h3>
                          <ul className="list-disc space-y-1 pl-5">
                            {items.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </section>
                      ) : null,
                    )}
                  </div>
                </aside>
              ) : null}

              <div className="lg:order-1">
                <ApplyForm
                  slug={slug}
                  source={source}
                  language={language}
                  // Knockout rules stay on the server: sent to the browser, the
                  // required answers would be readable in the page source.
                  fields={result.page.form.fields.map(toPublicField)}
                  labels={labels}
                  brandColor={branding.resolved.color}
                  brandForeground={branding.resolved.colorForeground}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card p-8 text-center">
            <h1 className="text-lg font-semibold">{t("closedTitle")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("closedBody", { company: brandName })}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
