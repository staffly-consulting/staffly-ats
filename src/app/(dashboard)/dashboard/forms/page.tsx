import type { Metadata } from "next";

import { getTranslations } from "next-intl/server";
import { FormTemplateManager } from "@/components/dashboard/form-template-manager";
import { PageHeader } from "@/components/dashboard/page-header";
import { listFormTemplates } from "@/lib/application-forms";
import { checkPermission, requireOrgContext } from "@/lib/auth";
import { checkFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("formTemplates");
  return { title: t("pageTitle") };
}

export const dynamic = "force-dynamic";

export default async function FormTemplatesPage() {
  const context = await requireOrgContext();
  const t = await getTranslations("formTemplates");

  const [templates, hasFeature, canEdit] = await Promise.all([
    listFormTemplates(context.orgId),
    checkFeature(context.orgId, FEATURES.APPLY_LINKS),
    checkPermission(context, PERMISSIONS.JOB_POST_WRITE),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("pageTitle")} description={t("pageDescription")} />
      <FormTemplateManager templates={templates} locked={!hasFeature} canEdit={canEdit} />
    </div>
  );
}
