"use client";

import { useEffect, useState } from "react";

import { FileText, Loader2, Lock, Sparkles } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useVisiblePending } from "@/lib/use-visible-pending";
import { cn } from "@/lib/utils";
import { profileOptionsQuery } from "@/lib/validations/profile-export";

export interface ProfileAccess {
  /** The plan includes branded profiles. */
  hasFeature: boolean;
  /** The member's role may export candidate documents. */
  canExport: boolean;
}

type Choice = "original" | "formatted";

/** Pulls the server's filename out of Content-Disposition. */
function filenameFrom(header: string | null): string {
  const match = header?.match(/filename="([^"]+)"/);
  return match?.[1] ?? "candidate-profile.pdf";
}

/**
 * Original or formatted: the one question asked before any resume leaves the
 * app.
 *
 * The formatted option is always shown, so the upgrade is discoverable, but
 * can only be picked when the plan, the role and the candidate's extraction
 * all allow it — each blocked state says which one is in the way. The route
 * re-checks all three regardless.
 */
export function ResumeDownloadDialog({
  candidate,
  access,
  onOpenOriginal,
  onOpenChange,
}: {
  /** Null closes the dialog. */
  candidate: { id: string; name: string | null; extracted: boolean } | null;
  access: ProfileAccess;
  onOpenOriginal: (candidateId: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("resumeDownload");

  const blocked: string | null = !access.hasFeature
    ? t("lockedPlan")
    : !access.canExport
      ? t("lockedRole")
      : candidate && !candidate.extracted
        ? t("notExtracted")
        : null;

  const [choice, setChoice] = useState<Choice>("formatted");
  const [hideContact, setHideContact] = useState(true);
  const [includeScore, setIncludeScore] = useState(false);
  const [pending, setPending] = useState(false);
  const showPending = useVisiblePending(pending);

  // Each opening starts from the safe defaults; a "show contact" left ticked
  // for the last candidate must not silently carry over to the next one.
  useEffect(() => {
    if (!candidate) return;
    setChoice(blocked ? "original" : "formatted");
    setHideContact(true);
    setIncludeScore(false);
    // `blocked` is derived from props that only change alongside `candidate`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate?.id]);

  async function downloadFormatted(candidateId: string) {
    setPending(true);
    try {
      const response = await fetch(
        `/api/candidates/${candidateId}/profile?${profileOptionsQuery({ hideContact, includeScore })}`,
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        toast.error(t("failed"), { description: body?.error });
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filenameFrom(response.headers.get("Content-Disposition"));
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast.success(t("downloaded"));
      onOpenChange(false);
    } catch {
      toast.error(t("failed"), { description: t("network") });
    } finally {
      setPending(false);
    }
  }

  function confirm() {
    if (!candidate) return;
    if (choice === "original") {
      onOpenOriginal(candidate.id);
      onOpenChange(false);
      return;
    }
    void downloadFormatted(candidate.id);
  }

  return (
    <Dialog open={candidate !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {candidate?.name ? t("descriptionNamed", { name: candidate.name }) : t("description")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2" role="radiogroup" aria-label={t("title")}>
          <button
            type="button"
            role="radio"
            aria-checked={choice === "formatted"}
            disabled={blocked !== null}
            onClick={() => setChoice("formatted")}
            className={cn(
              "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors",
              choice === "formatted"
                ? "border-brand bg-brand/5"
                : "border-border hover:bg-muted/40",
              blocked && "cursor-not-allowed opacity-70 hover:bg-transparent",
            )}
          >
            {blocked ? (
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            ) : (
              <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
            )}
            <span className="space-y-0.5">
              <span className="block text-sm font-medium">{t("formatted")}</span>
              <span className="block text-xs text-muted-foreground">
                {blocked ?? t("formattedHint")}
              </span>
            </span>
          </button>

          {blocked && !access.hasFeature ? (
            <p className="px-1 text-xs">
              <Link
                href="/pricing"
                className="font-medium text-brand underline underline-offset-2"
              >
                {t("seePlans")}
              </Link>
            </p>
          ) : null}

          {choice === "formatted" && !blocked ? (
            <div className="space-y-2.5 rounded-lg border border-border/70 bg-muted/30 p-3">
              <div className="flex items-start gap-2">
                <Checkbox
                  id="profile-hide-contact"
                  checked={hideContact}
                  onCheckedChange={(value) => setHideContact(value === true)}
                />
                <Label htmlFor="profile-hide-contact" className="grid gap-0.5 text-sm font-normal">
                  {t("hideContact")}
                  <span className="text-xs text-muted-foreground">
                    {t("hideContactHint")}
                  </span>
                </Label>
              </div>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="profile-include-score"
                  checked={includeScore}
                  onCheckedChange={(value) => setIncludeScore(value === true)}
                />
                <Label htmlFor="profile-include-score" className="grid gap-0.5 text-sm font-normal">
                  {t("includeScore")}
                  <span className="text-xs text-muted-foreground">
                    {t("includeScoreHint")}
                  </span>
                </Label>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            role="radio"
            aria-checked={choice === "original"}
            onClick={() => setChoice("original")}
            className={cn(
              "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors",
              choice === "original"
                ? "border-brand bg-brand/5"
                : "border-border hover:bg-muted/40",
            )}
          >
            <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="space-y-0.5">
              <span className="block text-sm font-medium">{t("original")}</span>
              <span className="block text-xs text-muted-foreground">
                {t("originalHint")}
              </span>
            </span>
          </button>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            {t("cancel")}
          </Button>
          <Button type="button" onClick={confirm} disabled={pending}>
            {showPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {showPending
              ? t("working")
              : choice === "original"
                ? t("openOriginal")
                : t("downloadPdf")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
