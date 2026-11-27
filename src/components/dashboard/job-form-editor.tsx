"use client";

import { useState, useTransition } from "react";

import { ClipboardList, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { saveJobFormAction } from "@/app/(dashboard)/dashboard/jobs/[jobId]/apply/actions";
import { cleanForm, FormFieldsEditor } from "@/components/forms/form-fields-editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FormTemplateView } from "@/lib/application-forms";
import { useVisiblePending } from "@/lib/use-visible-pending";
import { EMPTY_FORM, type ApplicationForm } from "@/lib/validations/application-form";

/**
 * This job's own application form. Loading a template COPIES its questions
 * in; editing here never touches the template, and editing the template
 * later never touches this job.
 */
export function JobFormEditor({
  jobPostId,
  initialForm,
  templates,
  disabled,
}: {
  jobPostId: string;
  /** Null when the job has never had a form saved. */
  initialForm: ApplicationForm | null;
  templates: FormTemplateView[];
  disabled: boolean;
}) {
  const t = useTranslations("jobForm");
  const defaultTemplate = templates.find((tpl) => tpl.isDefault) ?? null;

  // A job with no form yet starts from the default template, unsaved, so the
  // recruiter sees it and confirms it with Save.
  const [form, setForm] = useState<ApplicationForm>(
    initialForm ?? defaultTemplate?.form ?? EMPTY_FORM,
  );
  const [templateId, setTemplateId] = useState<string>(defaultTemplate?.id ?? "");
  const [dirty, setDirty] = useState(initialForm === null && defaultTemplate !== null);
  const [pending, startTransition] = useTransition();
  const showPending = useVisiblePending(pending);

  function change(next: ApplicationForm) {
    setForm(next);
    setDirty(true);
  }

  function loadTemplate() {
    const template = templates.find((tpl) => tpl.id === templateId);
    if (!template) return;
    if (form.fields.length > 0 && !window.confirm(t("confirmReplace"))) return;
    change(template.form);
  }

  function save() {
    startTransition(async () => {
      const result = await saveJobFormAction(jobPostId, cleanForm(form));
      if (!result.ok) {
        toast.error(t("saveFailed"), { description: result.error });
        return;
      }
      setDirty(false);
      toast.success(t("saved"));
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="size-4 text-brand" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {templates.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={templateId} onValueChange={setTemplateId} disabled={disabled}>
              <SelectTrigger className="w-64" aria-label={t("template")}>
                <SelectValue placeholder={t("chooseTemplate")} />
              </SelectTrigger>
              <SelectContent>
                {templates.map((tpl) => (
                  <SelectItem key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || !templateId}
              onClick={loadTemplate}
            >
              {t("loadTemplate")}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{t("noTemplates")}</p>
        )}

        <FormFieldsEditor value={form} onChange={change} disabled={disabled || pending} />

        <div className="flex items-center justify-end gap-3">
          {dirty ? <span className="text-xs text-muted-foreground">{t("unsaved")}</span> : null}
          <Button size="sm" disabled={disabled || pending || !dirty} onClick={save}>
            {showPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {t("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
