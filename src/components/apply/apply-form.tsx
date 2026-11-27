"use client";

import { useState } from "react";

import { CheckCircle2, Loader2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  MAX_RESUME_UPLOAD_BYTES,
  type PublicFormField,
} from "@/lib/validations/application-form";

/**
 * The applicant's form. Strings arrive pre-translated from the server page,
 * because the app's own i18n follows a signed-in user and an applicant has
 * none.
 *
 * Validation here is for the applicant's convenience only — the route
 * re-validates everything against the job's form.
 */

export interface ApplyLabels {
  name: string;
  email: string;
  phone: string;
  resume: string;
  resumeHint: string;
  consent: string;
  required: string;
  optional: string;
  choose: string;
  yes: string;
  no: string;
  submit: string;
  submitting: string;
  successTitle: string;
  successBody: string;
  errors: Record<
    | "required"
    | "email"
    | "fileType"
    | "fileSize"
    | "duplicate"
    | "closed"
    | "notResume"
    | "rateLimited"
    | "invalid"
    | "server",
    string
  >;
}

type Answer = string | string[] | boolean;
const ACCEPT = ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function FieldLabel({
  htmlFor,
  text,
  required,
  labels,
}: {
  htmlFor?: string;
  text: string;
  required: boolean;
  labels: ApplyLabels;
}) {
  return (
    <Label htmlFor={htmlFor} className="text-sm font-medium">
      {text}
      <span className="ml-1 text-xs font-normal text-muted-foreground">
        {required ? `(${labels.required})` : `(${labels.optional})`}
      </span>
    </Label>
  );
}

export function ApplyForm({
  slug,
  source,
  language,
  fields,
  labels,
  brandColor,
  brandForeground,
}: {
  slug: string;
  source: string;
  language: "en" | "th";
  fields: PublicFormField[];
  labels: ApplyLabels;
  brandColor: string;
  brandForeground: string;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [resume, setResume] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  function setAnswer(id: string, value: Answer) {
    setAnswers((current) => ({ ...current, [id]: value }));
  }

  function localCheck(): string | null {
    if (!name.trim() || !email.trim() || !phone.trim() || !resume || !consent) {
      return labels.errors.required;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return labels.errors.email;
    if (resume.size > MAX_RESUME_UPLOAD_BYTES) return labels.errors.fileSize;
    if (!/\.(pdf|docx?)$/i.test(resume.name)) return labels.errors.fileType;
    for (const field of fields) {
      const value = answers[field.id];
      const blank =
        value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
      if (field.required && blank) return labels.errors.required;
    }
    return null;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = localCheck();
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const body = new FormData();
      body.set("name", name);
      body.set("email", email);
      body.set("phone", phone);
      body.set("consent", consent ? "true" : "false");
      body.set("answers", JSON.stringify(answers));
      body.set("source", source);
      body.set("lang", language);
      body.set("resume", resume as File);

      const response = await fetch(`/api/apply/${slug}`, { method: "POST", body });
      if (response.ok) {
        setDone(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        code?: keyof ApplyLabels["errors"];
        error?: string;
      } | null;
      const message = data?.code ? labels.errors[data.code] : labels.errors.server;
      // For a validation failure, the server's detail names the field.
      setError(data?.code === "invalid" && data.error ? `${message} ${data.error}` : message);
    } catch {
      setError(labels.errors.server);
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <CheckCircle2 className="mx-auto size-10 text-success" />
        <h2 className="mt-3 text-lg font-semibold">{labels.successTitle}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{labels.successBody}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="space-y-1.5">
        <FieldLabel htmlFor="apply-name" text={labels.name} required labels={labels} />
        <Input id="apply-name" autoComplete="name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel htmlFor="apply-email" text={labels.email} required labels={labels} />
          <Input id="apply-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="apply-phone" text={labels.phone} required labels={labels} />
          <Input id="apply-phone" type="tel" autoComplete="tel" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="apply-resume" text={labels.resume} required labels={labels} />
        <label
          htmlFor="apply-resume"
          className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border p-4 text-sm hover:bg-muted/40"
        >
          <Upload className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 truncate">{resume ? resume.name : labels.resumeHint}</span>
        </label>
        <input
          id="apply-resume"
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => setResume(e.target.files?.[0] ?? null)}
        />
      </div>

      {fields.map((field) => {
        const id = `apply-${field.id}`;
        const value = answers[field.id];
        return (
          <div key={field.id} className="space-y-1.5">
            <FieldLabel
              htmlFor={field.type === "multi_select" || field.type === "yes_no" ? undefined : id}
              text={field.label}
              required={field.required}
              labels={labels}
            />
            {field.helpText ? <p className="text-xs text-muted-foreground">{field.helpText}</p> : null}

            {field.type === "short_text" || field.type === "url" || field.type === "number" || field.type === "date" ? (
              <Input
                id={id}
                type={field.type === "short_text" ? "text" : field.type}
                inputMode={field.type === "number" ? "decimal" : undefined}
                value={(value as string) ?? ""}
                onChange={(e) => setAnswer(field.id, e.target.value)}
              />
            ) : field.type === "long_text" ? (
              <Textarea id={id} rows={4} maxLength={5000} value={(value as string) ?? ""} onChange={(e) => setAnswer(field.id, e.target.value)} />
            ) : field.type === "single_select" ? (
              <select
                id={id}
                value={(value as string) ?? ""}
                onChange={(e) => setAnswer(field.id, e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="">{labels.choose}</option>
                {field.options?.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : field.type === "multi_select" ? (
              <div className="space-y-2">
                {field.options?.map((option) => {
                  const list = Array.isArray(value) ? value : [];
                  return (
                    <label key={option} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={list.includes(option)}
                        onCheckedChange={(on) =>
                          setAnswer(field.id, on ? [...list, option] : list.filter((o) => o !== option))
                        }
                      />
                      {option}
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="flex gap-2">
                {[true, false].map((choice) => (
                  <button
                    key={String(choice)}
                    type="button"
                    onClick={() => setAnswer(field.id, choice)}
                    className={cn(
                      "rounded-md border px-4 py-1.5 text-sm",
                      value === choice ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted/50",
                    )}
                  >
                    {choice ? labels.yes : labels.no}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <label className="flex items-start gap-2 text-sm leading-relaxed">
        <Checkbox className="mt-0.5" checked={consent} onCheckedChange={(on) => setConsent(on === true)} />
        <span>{labels.consent}</span>
      </label>

      {error ? (
        <p role="alert" className="rounded-lg border border-danger/25 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={submitting}
        className="w-full"
        style={{ backgroundColor: brandColor, color: brandForeground }}
      >
        {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
        {submitting ? labels.submitting : labels.submit}
      </Button>
    </form>
  );
}
