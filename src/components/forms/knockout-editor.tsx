"use client";

import { ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  knockoutKindFor,
  type FormField,
  type KnockoutRule,
} from "@/lib/validations/application-form";

function defaultRule(field: FormField): KnockoutRule | null {
  const kind = knockoutKindFor(field.type);
  if (kind === "yes_no") return { kind, expected: true };
  if (kind === "options") {
    const first = (field.options ?? []).map((o) => o.trim()).find(Boolean);
    return { kind, accepted: first ? [first] : [] };
  }
  if (kind === "range") return { kind, min: null, max: null };
  return null;
}

function parseNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * "Make this a requirement": the answer a job needs. Shown only for question
 * types with a checkable answer (yes/no, choices, number). Turning it on also
 * makes the question required — an unanswered question cannot fail a
 * requirement.
 */
export function KnockoutEditor({
  field,
  disabled,
  onChange,
}: {
  field: FormField;
  disabled: boolean;
  onChange: (rule: KnockoutRule | undefined) => void;
}) {
  const t = useTranslations("formBuilder");
  const rule = field.knockout;
  if (!knockoutKindFor(field.type)) return null;

  const options = (field.options ?? []).map((o) => o.trim()).filter(Boolean);

  return (
    <div
      className={cn(
        "space-y-2.5 rounded-md border p-2.5",
        rule ? "border-brand/30 bg-brand/5" : "border-dashed border-border",
      )}
    >
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={rule !== undefined}
          disabled={disabled}
          onCheckedChange={(on) => onChange(on ? (defaultRule(field) ?? undefined) : undefined)}
        />
        <ShieldCheck className="size-3.5 text-brand" />
        {t("knockout")}
      </label>
      <p className="text-xs text-muted-foreground">{t("knockoutHint")}</p>

      {rule?.kind === "yes_no" ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-xs text-muted-foreground">{t("mustAnswer")}</span>
          {[true, false].map((expected) => (
            <button
              key={String(expected)}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ kind: "yes_no", expected })}
              className={cn(
                "rounded-md border px-3 py-1 text-xs",
                rule.expected === expected
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border hover:bg-muted/50",
              )}
            >
              {expected ? t("yes") : t("no")}
            </button>
          ))}
        </div>
      ) : null}

      {rule?.kind === "options" ? (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">{t("accepted")}</p>
          {options.length === 0 ? (
            <p className="text-xs text-warning">{t("addOptionsFirst")}</p>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {options.map((option) => (
                <label key={option} className="flex items-center gap-1.5 text-sm">
                  <Checkbox
                    checked={rule.accepted.includes(option)}
                    disabled={disabled}
                    onCheckedChange={(on) =>
                      onChange({
                        kind: "options",
                        accepted: on
                          ? [...rule.accepted, option]
                          : rule.accepted.filter((a) => a !== option),
                      })
                    }
                  />
                  {option}
                </label>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {rule?.kind === "range" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="number"
            inputMode="decimal"
            aria-label={t("min")}
            placeholder={t("min")}
            className="h-8 w-28"
            disabled={disabled}
            defaultValue={rule.min ?? ""}
            onChange={(e) => onChange({ ...rule, min: parseNumber(e.target.value) })}
          />
          <span className="text-xs text-muted-foreground">–</span>
          <Input
            type="number"
            inputMode="decimal"
            aria-label={t("max")}
            placeholder={t("max")}
            className="h-8 w-28"
            disabled={disabled}
            defaultValue={rule.max ?? ""}
            onChange={(e) => onChange({ ...rule, max: parseNumber(e.target.value) })}
          />
          <span className="text-xs text-muted-foreground">{t("rangeHint")}</span>
        </div>
      ) : null}
    </div>
  );
}
