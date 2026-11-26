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

export interface DownloadCandidate {
  id: string;
  name: string | null;
  /** The resume has been read, so a formatted profile can be built. */
  extracted: boolean;
}

/** One candidate, or a selection to download as a ZIP. */
export type DownloadTarget =
  | { kind: "single"; candidate: DownloadCandidate }
  | { kind: "bulk"; candidates: DownloadCandidate[] };

type Choice = "original" | "formatted";

/** Pulls the server's filename out of Content-Disposition. */
function filenameFrom(header: string | null, fallback: string): string {
  return header?.match(/filename="([^"]+)"/)?.[1] ?? fallback;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Original or formatted: the one question asked before any resume leaves the
 * app, for one candidate or a whole selection.
 *
 * The formatted option is always shown, so the upgrade is discoverable, but
 * can only be picked when the plan, the role and extraction allow it — each
 * blocked state says which one is in the way. The routes re-check everything.
 */
export function ResumeDownloadDialog({
  target,
  access,
  onOpenOriginal,
  onOpenChange,
  onDownloaded,
}: {
  /** Null closes the dialog. */
  target: DownloadTarget | null;
  access: ProfileAccess;
  /** Opens one original in a new tab (single target only). */
  onOpenOriginal: (candidateId: string) => void;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful bulk download, e.g. to clear the selection. */
  onDownloaded?: () => void;
}) {
  const t = useTranslations("resumeDownload");

  const candidates =
    target?.kind === "bulk"
      ? target.candidates
      : target
        ? [target.candidate]
        : [];
  const bulk = target?.kind === "bulk";
  const readCount = candidates.filter((c) => c.extracted).length;
  const unreadCount = candidates.length - readCount;

  const formattedBlocked: string | null = !access.hasFeature
    ? t("lockedPlan")
    : !access.canExport
      ? t("lockedRole")
      : readCount === 0
        ? bulk
          ? t("noneExtracted")
          : t("notExtracted")
        : null;

  // One original on screen is reading, open to every role. A ZIP of them is a
  // bulk export, which needs the export permission.
  const originalBlocked: string | null =
    bulk && !access.canExport ? t("lockedRole") : null;

  const [choice, setChoice] = useState<Choice>("formatted");
  const [hideContact, setHideContact] = useState(true);
  const [includeScore, setIncludeScore] = useState(false);
  const [pending, setPending] = useState(false);
  const showPending = useVisiblePending(pending);

  // Each opening starts from the safe defaults; a "show contact" left ticked
  // last time must not silently carry over to the next download.
  const targetKey = candidates.map((c) => c.id).join(",");
  useEffect(() => {
    if (!target) return;
    setChoice(formattedBlocked ? "original" : "formatted");
    setHideContact(true);
    setIncludeScore(false);
    // Everything read here derives from `target`, which `targetKey` tracks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  async function run(request: () => Promise<Response>, fallbackName: string) {
    setPending(true);
    try {
      const response = await request();
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        toast.error(t("failed"), { description: body?.error });
        return;
      }

      saveBlob(
        await response.blob(),
        filenameFrom(response.headers.get("Content-Disposition"), fallbackName),
      );

      const skipped = Number(response.headers.get("X-Skipped-Count") ?? "0");
      if (skipped > 0) {
        toast.warning(t("downloadedPartial", { count: skipped }));
      } else {
        toast.success(bulk ? t("downloadedBulk") : t("downloaded"));
      }
      onOpenChange(false);
      if (bulk) onDownloaded?.();
    } catch {
      toast.error(t("failed"), { description: t("network") });
    } finally {
      setPending(false);
    }
  }

  function confirm() {
    if (!target) return;

    if (target.kind === "single") {
      if (choice === "original") {
        onOpenOriginal(target.candidate.id);
        onOpenChange(false);
        return;
      }
      void run(
        () =>
          fetch(
            `/api/candidates/${target.candidate.id}/profile?${profileOptionsQuery({ hideContact, includeScore })}`,
          ),
        "candidate-profile.pdf",
      );
      return;
    }

    void run(
      () =>
        fetch("/api/candidates/download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            candidateIds: target.candidates.map((c) => c.id),
            kind: choice,
            hideContact,
            includeScore,
          }),
        }),
      "candidates.zip",
    );
  }

  const single = target?.kind === "single" ? target.candidate : null;
  const canConfirm =
    choice === "formatted" ? !formattedBlocked : !originalBlocked;

  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {bulk ? t("titleBulk", { count: candidates.length }) : t("title")}
          </DialogTitle>
          <DialogDescription>
            {bulk
              ? t("descriptionBulk")
              : single?.name
                ? t("descriptionNamed", { name: single.name })
                : t("description")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2" role="radiogroup" aria-label={t("title")}>
          <button
            type="button"
            role="radio"
            aria-checked={choice === "formatted"}
            disabled={formattedBlocked !== null}
            onClick={() => setChoice("formatted")}
            className={cn(
              "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors",
              choice === "formatted"
                ? "border-brand bg-brand/5"
                : "border-border hover:bg-muted/40",
              formattedBlocked &&
                "cursor-not-allowed opacity-70 hover:bg-transparent",
            )}
          >
            {formattedBlocked ? (
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            ) : (
              <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
            )}
            <span className="space-y-0.5">
              <span className="block text-sm font-medium">
                {bulk ? t("formattedBulk") : t("formatted")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {formattedBlocked ?? t("formattedHint")}
              </span>
            </span>
          </button>

          {formattedBlocked && !access.hasFeature ? (
            <p className="px-1 text-xs">
              <Link
                href="/pricing"
                className="font-medium text-brand underline underline-offset-2"
              >
                {t("seePlans")}
              </Link>
            </p>
          ) : null}

          {choice === "formatted" && !formattedBlocked ? (
            <div className="space-y-2.5 rounded-lg border border-border/70 bg-muted/30 p-3">
              {bulk && unreadCount > 0 ? (
                <p className="text-xs text-warning">
                  {t("someNotExtracted", { count: unreadCount })}
                </p>
              ) : null}
              <div className="flex items-start gap-2">
                <Checkbox
                  id="profile-hide-contact"
                  checked={hideContact}
                  onCheckedChange={(value) => setHideContact(value === true)}
                />
                <Label
                  htmlFor="profile-hide-contact"
                  className="grid gap-0.5 text-sm font-normal"
                >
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
                <Label
                  htmlFor="profile-include-score"
                  className="grid gap-0.5 text-sm font-normal"
                >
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
            disabled={originalBlocked !== null}
            onClick={() => setChoice("original")}
            className={cn(
              "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors",
              choice === "original"
                ? "border-brand bg-brand/5"
                : "border-border hover:bg-muted/40",
              originalBlocked &&
                "cursor-not-allowed opacity-70 hover:bg-transparent",
            )}
          >
            {originalBlocked ? (
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            ) : (
              <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <span className="space-y-0.5">
              <span className="block text-sm font-medium">
                {bulk ? t("originalBulk") : t("original")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {originalBlocked ?? t("originalHint")}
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
          <Button
            type="button"
            onClick={confirm}
            disabled={pending || !canConfirm}
          >
            {showPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {showPending
              ? t("working")
              : bulk
                ? t("downloadZip")
                : choice === "original"
                  ? t("openOriginal")
                  : t("downloadPdf")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
