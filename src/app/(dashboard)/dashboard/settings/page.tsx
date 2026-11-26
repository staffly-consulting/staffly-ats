import type { Metadata } from "next";

import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Building2, Mail, Users } from "lucide-react";

import { PageHeader } from "@/components/dashboard/page-header";
import { StatTile } from "@/components/dashboard/stat-tile";
import { BillingPanel } from "@/components/dashboard/billing-panel";
import { BrandingSettings } from "@/components/dashboard/branding-settings";
import { CheckoutResultBanner } from "@/components/dashboard/checkout-result-banner";
import { UniversityManager } from "@/components/dashboard/university-manager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { checkPermission, requireOrgContext } from "@/lib/auth";
import { getOrgBranding } from "@/lib/branding";
import { getEmailInbox } from "@/lib/email-inbox";
import { checkFeature, getOrgBilling } from "@/lib/entitlements";
import { getOrgSettings } from "@/lib/org";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES, PLANS } from "@/lib/plans";
import { isStripeConfigured } from "@/lib/stripe";
import { listUniversityPreferences } from "@/lib/universities";
import { formatDate } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return { title: t("settings") };
}

export const dynamic = "force-dynamic";

/**
 * Org settings.
 *
 * Scoped to fields the schema actually holds — org name, tier, quota — rather
 * than inventing settings with nothing behind them. Name is read-only because
 * Clerk owns it: editing here would be overwritten by the next
 * `organization.updated` webhook.
 */
export default async function SettingsPage({
  searchParams,
}: {
  /** `?checkout=success|cancelled`, set by Stripe's return URLs. */
  searchParams: Promise<{ checkout?: string }>;
}) {
  const context = await requireOrgContext();
  const { orgId } = context;
  const { checkout } = await searchParams;

  const [
    org,
    inbox,
    universities,
    billing,
    canManageUniversities,
    branding,
    hasBranding,
    canEditBranding,
  ] = await Promise.all([
    getOrgSettings(orgId),
    getEmailInbox(orgId),
    listUniversityPreferences(orgId),
    getOrgBilling(orgId),
    checkFeature(orgId, FEATURES.UNIVERSITY_PREFERENCES),
    getOrgBranding(orgId),
    checkFeature(orgId, FEATURES.BRANDED_PROFILES),
    checkPermission(context, PERMISSIONS.BRANDING_MANAGE),
  ]);

  if (!org || !branding) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Settings"
        description="Organization-level configuration. Sign-in and membership are managed from your account menu; everything below applies to this organization."
      />

      {billing ? (
        <CheckoutResultBanner
          outcome={checkout}
          // Stripe redirects on payment; the webhook writes the subscription.
          // The browser routinely wins that race.
          awaitingConfirmation={billing.stripeSubscriptionId === null}
          planLabel={PLANS[billing.planTier].label}
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Members" value={org.counts.members} icon={Users} />
        <StatTile
          label="Job posts"
          value={org.counts.jobPosts}
          icon={Building2}
        />
        <StatTile
          label="Candidates"
          value={org.counts.candidates}
          icon={Mail}
          hint="See plan and usage below"
        />
      </div>

      {billing ? (
        <BillingPanel
          billing={billing}
          stripeConfigured={isStripeConfigured()}
        />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Organization</CardTitle>
          <CardDescription>
            Manage members from the Team page. To switch to another
            organization, go to{" "}
            <Link
              href="/dashboard/select-org"
              className="underline underline-offset-2 hover:text-foreground"
            >
              choose an organization
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Name</span>
            <span className="font-medium">{org.name}</span>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Created</span>
            <span className="tabular-nums">{formatDate(org.createdAt)}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Email connection</CardTitle>
          <CardDescription>
            The address applications are forwarded to.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {inbox ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="min-w-0 flex-1 truncate font-mono text-sm">
                {inbox.forwardingAlias}
              </code>
              <Badge
                variant="outline"
                className={
                  inbox.isActive
                    ? "border-success/25 bg-success/12 text-success"
                    : "bg-muted text-muted-foreground"
                }
              >
                {inbox.isActive ? "Active" : "Disconnected"}
              </Badge>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No forwarding address yet.
            </p>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/settings/email">
              Manage email connection
            </Link>
          </Button>
        </CardContent>
      </Card>

      <BrandingSettings
        orgName={org.name}
        displayName={branding.raw.displayName}
        color={branding.raw.color}
        footerText={branding.raw.footerText}
        logoUrl={branding.logoUrl}
        locked={!hasBranding}
        canEdit={canEditBranding}
      />

      <UniversityManager
        universities={universities}
        locked={!canManageUniversities}
      />
    </div>
  );
}
