import type { Metadata } from "next";

import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ArrowLeft, Lock } from "lucide-react";

import { ApplyLinkPanel } from "@/components/dashboard/apply-link-panel";
import { JobFormEditor } from "@/components/dashboard/job-form-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { getJobApplySettings, listFormTemplates } from "@/lib/application-forms";
import { checkPermission, requireOrgContext } from "@/lib/auth";
import { checkFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";

type PageProps = { params: Promise<{ jobId: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("applyLink");
  return { title: t("pageTitle") };
}

export default async function JobApplyPage({ params }: PageProps) {
  const { jobId } = await params;
  const context = await requireOrgContext();
  const t = await getTranslations("applyLink");

  const [settings, templates, hasFeature, canEdit] = await Promise.all([
    getJobApplySettings(context.orgId, jobId),
    listFormTemplates(context.orgId),
    checkFeature(context.orgId, FEATURES.APPLY_LINKS),
    checkPermission(context, PERMISSIONS.JOB_POST_WRITE),
  ]);
  if (!settings) notFound();

  const disabled = !hasFeature || !canEdit;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2 h-7 text-muted-foreground">
        <Link href={`/dashboard/jobs/${settings.id}`}>
          <ArrowLeft className="size-3.5" />
          {t("back", { title: settings.title })}
        </Link>
      </Button>

      <PageHeader eyebrow={settings.title} title={t("pageTitle")} description={t("pageDescription")} />

      {!hasFeature ? (
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {t("locked")}{" "}
            <Link href="/pricing" className="font-medium underline underline-offset-2 hover:text-foreground">
              {t("seePlans")}
            </Link>
          </span>
        </div>
      ) : !canEdit ? (
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          {t("readOnly")}
        </p>
      ) : null}

      <ApplyLinkPanel
        jobPostId={settings.id}
        jobIsOpen={settings.status === "OPEN"}
        enabled={settings.applyEnabled}
        slug={settings.applySlug}
        showRequirements={settings.showRequirements}
        sourceCounts={settings.sourceCounts}
        disabled={disabled}
      />

      <JobFormEditor
        jobPostId={settings.id}
        initialForm={settings.form}
        templates={templates}
        disabled={disabled}
      />
    </div>
  );
}
