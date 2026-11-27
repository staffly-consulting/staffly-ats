"use client";

import { useState, useTransition } from "react";

import { FileText, Loader2, Lock, Pencil, Plus, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  deleteFormTemplateAction,
  saveFormTemplateAction,
  setDefaultFormTemplateAction,
} from "@/app/(dashboard)/dashboard/forms/actions";
import { cleanForm, FormFieldsEditor } from "@/components/forms/form-fields-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormTemplateView } from "@/lib/application-forms";
import { useVisiblePending } from "@/lib/use-visible-pending";
import { EMPTY_FORM, type ApplicationForm } from "@/lib/validations/application-form";

type Draft = { id: string | null; name: string; form: ApplicationForm };

export function FormTemplateManager({
  templates,
  locked,
  canEdit,
}: {
  templates: FormTemplateView[];
  /** The plan does not include apply links. */
  locked: boolean;
  /** The member's role may edit forms. */
  canEdit: boolean;
}) {
  const t = useTranslations("formTemplates");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, startTransition] = useTransition();
  const showPending = useVisiblePending(pending);
  const disabled = locked || !canEdit || pending;

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string, after?: () => void) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(t("failed"), { description: result.error });
        return;
      }
      toast.success(success);
      after?.();
    });
  }

  function save() {
    if (!draft) return;
    run(
      () => saveFormTemplateAction(draft.id, { name: draft.name, form: cleanForm(draft.form) }),
      t("saved"),
      () => setDraft(null),
    );
  }

  return (
    <div className="space-y-4">
      {locked ? (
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

      {draft ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{draft.id ? t("editTitle") : t("newTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="template-name" className="text-xs">
                {t("name")}
              </Label>
              <Input
                id="template-name"
                value={draft.name}
                maxLength={80}
                placeholder={t("namePlaceholder")}
                disabled={disabled}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </div>
            <FormFieldsEditor
              value={draft.form}
              disabled={disabled}
              onChange={(form) => setDraft({ ...draft, form })}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={pending} onClick={() => setDraft(null)}>
                {t("cancel")}
              </Button>
              <Button size="sm" disabled={disabled} onClick={save}>
                {showPending ? <Loader2 className="size-4 animate-spin" /> : null}
                {t("save")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button
          size="sm"
          disabled={disabled}
          onClick={() => setDraft({ id: null, name: "", form: EMPTY_FORM })}
        >
          <Plus className="size-4" />
          {t("new")}
        </Button>
      )}

      {templates.length === 0 && !draft ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : null}

      <ul className="space-y-2">
        {templates.map((template) => (
          <li
            key={template.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3"
          >
            <FileText className="size-4 text-brand" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{template.name}</span>
            {template.isDefault ? (
              <Badge variant="outline" className="border-brand/25 bg-brand/10 text-brand">
                {t("default")}
              </Badge>
            ) : null}
            <span className="text-xs text-muted-foreground">
              {t("questionCount", { count: template.form.fields.length })}
            </span>
            {!template.isDefault ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() =>
                  run(() => setDefaultFormTemplateAction(template.id), t("defaultSet"))
                }
              >
                <Star className="size-3.5" />
                {t("makeDefault")}
              </Button>
            ) : null}
            <Button
              size="icon"
              variant="ghost"
              disabled={disabled}
              onClick={() =>
                setDraft({ id: template.id, name: template.name, form: template.form })
              }
            >
              <Pencil className="size-3.5" />
              <span className="sr-only">{t("edit")}</span>
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="text-muted-foreground hover:text-danger"
              disabled={disabled}
              onClick={() => {
                if (window.confirm(t("confirmDelete", { name: template.name }))) {
                  run(() => deleteFormTemplateAction(template.id), t("deleted"));
                }
              }}
            >
              <Trash2 className="size-3.5" />
              <span className="sr-only">{t("delete")}</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
