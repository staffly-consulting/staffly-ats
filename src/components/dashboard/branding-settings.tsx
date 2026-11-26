"use client";

import { useRef, useState, useTransition } from "react";

import { Eye, ImageUp, Loader2, Lock, Palette, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  removeBrandLogoAction,
  updateBrandingAction,
  uploadBrandLogoAction,
} from "@/app/(dashboard)/dashboard/settings/branding.actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useVisiblePending } from "@/lib/use-visible-pending";
import {
  DEFAULT_BRAND_COLOR,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_FOOTER_LENGTH,
  MAX_LOGO_BYTES,
  readableTextOn,
} from "@/lib/validations/branding";

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Logo, color, client-facing name and footer.
 *
 * Rendered for everyone, so a recruiter can see what clients see. Editable
 * only by admins on Pipeline+; the server actions enforce both regardless.
 */
export function BrandingSettings({
  orgName,
  displayName,
  color,
  footerText,
  logoUrl,
  locked,
  canEdit,
}: {
  orgName: string;
  displayName: string | null;
  color: string | null;
  footerText: string | null;
  logoUrl: string | null;
  /** The plan does not include branding. */
  locked: boolean;
  /** The member's role may change branding. */
  canEdit: boolean;
}) {
  const t = useTranslations("branding");
  const [pending, startTransition] = useTransition();
  const showPending = useVisiblePending(pending);
  const fileInput = useRef<HTMLInputElement>(null);

  const [draftName, setDraftName] = useState(displayName ?? "");
  const [draftColor, setDraftColor] = useState(color ?? DEFAULT_BRAND_COLOR);
  const [draftFooter, setDraftFooter] = useState(footerText ?? "");

  const disabled = locked || !canEdit || pending;
  const previewColor = HEX.test(draftColor) ? draftColor : DEFAULT_BRAND_COLOR;
  const previewName = draftName.trim() || orgName;

  function save() {
    startTransition(async () => {
      const result = await updateBrandingAction({
        displayName: draftName,
        // Saving the default is the same as leaving it unset.
        color:
          draftColor.toLowerCase() === DEFAULT_BRAND_COLOR ? null : draftColor,
        footerText: draftFooter,
      });
      if (!result.ok) {
        toast.error(t("saveFailed"), { description: result.error });
        return;
      }
      toast.success(t("saved"));
    });
  }

  /** Opens a sample profile built from the form as currently typed. */
  function preview() {
    const params = new URLSearchParams({
      name: draftName,
      footer: draftFooter,
      color: previewColor,
    });
    window.open(
      `/api/branding/preview?${params}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function upload(file: File) {
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(t("uploadFailed"), { description: t("logoTooLarge") });
      return;
    }
    const data = new FormData();
    data.set("logo", file);
    startTransition(async () => {
      const result = await uploadBrandLogoAction(data);
      if (!result.ok) {
        toast.error(t("uploadFailed"), { description: result.error });
        return;
      }
      toast.success(t("logoUploaded"));
    });
  }

  function removeLogo() {
    startTransition(async () => {
      const result = await removeBrandLogoAction();
      if (!result.ok) {
        toast.error(t("removeFailed"), { description: result.error });
        return;
      }
      toast.success(t("logoRemoved"));
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Palette className="size-4 text-brand" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {locked ? (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
            <Lock className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {t("locked")}{" "}
              <Link
                href="/pricing"
                className="font-medium underline underline-offset-2 hover:text-foreground"
              >
                {t("seePlans")}
              </Link>
            </span>
          </div>
        ) : !canEdit ? (
          <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            {t("adminOnly")}
          </p>
        ) : null}

        {/* What a client sees at the top of a candidate profile. */}
        <div className="overflow-hidden rounded-lg border border-border">
          <div
            className="flex items-center gap-3 px-4 py-3"
            style={{
              backgroundColor: previewColor,
              color: readableTextOn(previewColor),
            }}
          >
            {logoUrl ? (
              // A signed, short-lived URL to a private bucket: next/image would
              // need the Supabase host whitelisted for no benefit here.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt={t("logoAlt")}
                className="h-8 w-auto max-w-32 rounded bg-white object-contain p-0.5"
              />
            ) : null}
            <span className="truncate text-sm font-semibold">
              {previewName}
            </span>
          </div>
          <div className="px-4 py-2 text-[11px] text-muted-foreground">
            {draftFooter.trim() || t("footerPreviewEmpty")}
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs">{t("logo")}</Label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) upload(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => fileInput.current?.click()}
            >
              <ImageUp className="size-4" />
              {logoUrl ? t("replaceLogo") : t("uploadLogo")}
            </Button>
            {logoUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-danger"
                disabled={disabled}
                onClick={removeLogo}
              >
                <Trash2 className="size-4" />
                {t("removeLogo")}
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{t("logoHint")}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="brand-display-name" className="text-xs">
              {t("displayName")}
            </Label>
            <Input
              id="brand-display-name"
              value={draftName}
              placeholder={orgName}
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              disabled={disabled}
              onChange={(event) => setDraftName(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="brand-color" className="text-xs">
              {t("color")}
            </Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={t("color")}
                value={previewColor}
                disabled={disabled}
                onChange={(event) => setDraftColor(event.target.value)}
                className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
              />
              <Input
                id="brand-color"
                value={draftColor}
                maxLength={7}
                disabled={disabled}
                className="font-mono"
                onChange={(event) => setDraftColor(event.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="brand-footer" className="text-xs">
            {t("footer")}
          </Label>
          <Textarea
            id="brand-footer"
            value={draftFooter}
            placeholder={t("footerPlaceholder")}
            maxLength={MAX_FOOTER_LENGTH}
            rows={2}
            disabled={disabled}
            onChange={(event) => setDraftFooter(event.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Never disabled: the candidate is fictional, so there is nothing to
              protect, and on a locked plan it shows what the upgrade buys. */}
          <Button type="button" size="sm" variant="outline" onClick={preview}>
            <Eye className="size-4" />
            {t("previewSample")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={disabled || !HEX.test(draftColor)}
            onClick={save}
          >
            {showPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {t("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
