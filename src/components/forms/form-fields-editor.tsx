"use client";

import { ArrowDown, ArrowUp, Lock, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { KnockoutEditor } from "@/components/forms/knockout-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  FIELD_TYPES,
  MAX_FIELDS,
  type ApplicationForm,
  type FieldType,
  type FormField,
} from "@/lib/validations/application-form";

const SELECT_TYPES: FieldType[] = ["single_select", "multi_select"];

function newFieldId(): string {
  return `f_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

/**
 * Trims labels and options and drops blank option lines. Options are edited
 * as raw lines so typing is not fought by trimming on every keystroke; this
 * runs once, before save.
 */
export function cleanForm(form: ApplicationForm): ApplicationForm {
  return {
    fields: form.fields.map((field) => {
      const options = SELECT_TYPES.includes(field.type)
        ? (field.options ?? []).map((o) => o.trim()).filter(Boolean)
        : undefined;

      // Accepted answers follow edits to the option list. If none survive,
      // the rule is left as-is so validation names the problem rather than
      // the requirement silently disappearing.
      let knockout = field.knockout;
      if (knockout?.kind === "options" && options) {
        const kept = knockout.accepted.filter((a) => options.includes(a));
        if (kept.length > 0) knockout = { ...knockout, accepted: kept };
      }

      return {
        ...field,
        label: field.label.trim(),
        helpText: field.helpText?.trim() || undefined,
        options,
        knockout,
      };
    }),
  };
}

/**
 * The question list for a form template or a job's own form. Controlled:
 * the parent owns the value and decides when to save.
 */
export function FormFieldsEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: ApplicationForm;
  onChange: (next: ApplicationForm) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("formBuilder");
  const fields = value.fields;

  function update(index: number, patch: Partial<FormField>) {
    onChange({
      fields: fields.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    });
  }

  function move(index: number, by: -1 | 1) {
    const next = [...fields];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    onChange({ fields: next });
  }

  function remove(index: number) {
    onChange({ fields: fields.filter((_, i) => i !== index) });
  }

  function add() {
    onChange({
      fields: [
        ...fields,
        { id: newFieldId(), type: "short_text", label: "", required: false },
      ],
    });
  }

  return (
    <div className="space-y-3">
      {/* The built-in fields, shown so nobody adds a second "Email" question. */}
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
        <Lock className="mt-0.5 size-3.5 shrink-0" />
        <span>{t("builtIn")}</span>
      </div>

      {fields.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : null}

      {fields.map((field, index) => (
        <div key={field.id} className="space-y-3 rounded-lg border border-border p-3">
          <div className="flex flex-wrap gap-2">
            <Input
              value={field.label}
              placeholder={t("labelPlaceholder")}
              aria-label={t("label")}
              maxLength={200}
              disabled={disabled}
              className="min-w-0 flex-1"
              onChange={(event) => update(index, { label: event.target.value })}
            />
            <Select
              value={field.type}
              disabled={disabled}
              onValueChange={(type) =>
                update(index, {
                  type: type as FieldType,
                  // A requirement is specific to its answer type.
                  knockout: undefined,
                  options: SELECT_TYPES.includes(type as FieldType)
                    ? (field.options?.length ? field.options : ["", ""])
                    : undefined,
                })
              }
            >
              <SelectTrigger className="w-44" aria-label={t("type")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FIELD_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {t(`types.${type}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Input
            value={field.helpText ?? ""}
            placeholder={t("helpPlaceholder")}
            aria-label={t("help")}
            maxLength={300}
            disabled={disabled}
            className="h-8 text-xs"
            onChange={(event) => update(index, { helpText: event.target.value })}
          />

          {SELECT_TYPES.includes(field.type) ? (
            <div className="space-y-1">
              <Label htmlFor={`${field.id}-options`} className="text-xs">
                {t("options")}
              </Label>
              <Textarea
                id={`${field.id}-options`}
                rows={3}
                disabled={disabled}
                value={(field.options ?? []).join("\n")}
                placeholder={t("optionsPlaceholder")}
                onChange={(event) =>
                  update(index, { options: event.target.value.split("\n") })
                }
              />
            </div>
          ) : null}

          <KnockoutEditor
            field={field}
            disabled={disabled}
            onChange={(knockout) =>
              update(index, knockout ? { knockout, required: true } : { knockout: undefined })
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={field.required}
                // A requirement must be answered, so it stays required.
                disabled={disabled || field.knockout !== undefined}
                onCheckedChange={(required) => update(index, { required })}
              />
              {t("required")}
            </label>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={disabled || index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp className="size-4" />
                <span className="sr-only">{t("moveUp")}</span>
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={disabled || index === fields.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown className="size-4" />
                <span className="sr-only">{t("moveDown")}</span>
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-muted-foreground hover:text-danger"
                disabled={disabled}
                onClick={() => remove(index)}
              >
                <Trash2 className="size-4" />
                <span className="sr-only">{t("remove")}</span>
              </Button>
            </div>
          </div>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || fields.length >= MAX_FIELDS}
        onClick={add}
      >
        <Plus className="size-4" />
        {t("addQuestion")}
      </Button>
    </div>
  );
}
