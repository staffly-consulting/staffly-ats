"use client";

import { useEffect, useState, useTransition } from "react";

import { Check, Copy, ExternalLink, Link2, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  setApplyEnabledAction,
  setShowRequirementsAction,
} from "@/app/(dashboard)/dashboard/jobs/[jobId]/apply/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  SOURCE_PRESETS,
  normalizeSource,
  sourceLabel,
} from "@/lib/validations/application-form";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
      <span className="sr-only">{label}</span>
    </Button>
  );
}

export function ApplyLinkPanel({
  jobPostId,
  jobIsOpen,
  enabled,
  slug,
  showRequirements,
  sourceCounts,
  disabled,
}: {
  jobPostId: string;
  jobIsOpen: boolean;
  enabled: boolean;
  slug: string | null;
  showRequirements: boolean;
  sourceCounts: { source: string; count: number }[];
  /** Locked plan or read-only role. */
  disabled: boolean;
}) {
  const t = useTranslations("applyLink");
  const [pending, startTransition] = useTransition();
  const [source, setSource] = useState<string>("linkedin");
  const [custom, setCustom] = useState("");
  // The page is rendered on the server without knowing the public host, so the
  // link is assembled in the browser from the host the recruiter is using.
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const baseLink = slug && origin ? `${origin}/apply/${slug}` : "";
  const chosen = source === "custom" ? normalizeSource(custom) : source;
  const sourceLink = baseLink ? `${baseLink}?source=${chosen}` : "";

  function toggle(next: boolean) {
    startTransition(async () => {
      const result = await setApplyEnabledAction(jobPostId, next);
      if (!result.ok) {
        toast.error(t("toggleFailed"), { description: result.error });
        return;
      }
      toast.success(next ? t("turnedOn") : t("turnedOff"));
    });
  }

  function toggleRequirements(next: boolean) {
    startTransition(async () => {
      const result = await setShowRequirementsAction(jobPostId, next);
      if (!result.ok) {
        toast.error(t("toggleFailed"), { description: result.error });
        return;
      }
      toast.success(next ? t("requirementsShown") : t("requirementsHidden"));
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Link2 className="size-4 text-brand" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <label className="flex items-center gap-3 text-sm font-medium">
          <Switch checked={enabled} disabled={disabled || pending} onCheckedChange={toggle} />
          {enabled ? t("on") : t("off")}
        </label>

        <div className="space-y-1">
          <label className="flex items-center gap-3 text-sm">
            <Switch
              checked={showRequirements}
              disabled={disabled || pending}
              onCheckedChange={toggleRequirements}
            />
            {t("showRequirements")}
          </label>
          <p className="pl-12 text-xs text-muted-foreground">{t("showRequirementsHint")}</p>
        </div>

        {enabled && !jobIsOpen ? (
          <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {t("jobNotOpen")}
          </p>
        ) : null}

        {enabled && baseLink ? (
          <>
            <div className="space-y-1.5">
              <p className="text-xs font-medium">{t("link")}</p>
              <div className="flex gap-2">
                <Input readOnly value={baseLink} className="font-mono text-xs" />
                <CopyButton text={baseLink} label={t("copy")} />
                <Button asChild size="icon" variant="outline">
                  <a href={baseLink} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-4" />
                    <span className="sr-only">{t("open")}</span>
                  </a>
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium">{t("shareTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("shareHint")}</p>
              <div className="flex flex-wrap gap-1.5">
                {[...SOURCE_PRESETS, "custom" as const].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSource(preset)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      source === preset
                        ? "border-brand bg-brand/10 text-brand"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    {preset === "custom" ? t("custom") : sourceLabel(preset)}
                  </button>
                ))}
              </div>
              {source === "custom" ? (
                <Input
                  value={custom}
                  maxLength={40}
                  placeholder={t("customPlaceholder")}
                  onChange={(event) => setCustom(event.target.value)}
                />
              ) : null}
              <div className="flex gap-2">
                <Input readOnly value={sourceLink} className="font-mono text-xs" />
                <CopyButton text={sourceLink} label={t("copy")} />
              </div>
            </div>
          </>
        ) : null}

        {sourceCounts.length > 0 ? (
          <div className="space-y-1.5 border-t border-border/70 pt-4">
            <p className="text-xs font-medium">{t("bySource")}</p>
            <ul className="flex flex-wrap gap-2">
              {sourceCounts.map(({ source: s, count }) => (
                <li key={s} className="rounded-md border border-border px-2 py-1 text-xs">
                  {sourceLabel(s)} <span className="font-semibold tabular-nums">{count}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
