import { z } from "zod";

/**
 * Application forms: field definitions, submission validation, source
 * tracking. Pure — no server imports — so the builder UI, the public page, the
 * submission route and `scripts/apply-form.test.ts` share one definition.
 *
 * Name, email, phone, resume and consent are BUILT IN: always on every form,
 * never stored in the field list, so no edit can remove the fields the rest of
 * the product depends on.
 */

export const FIELD_TYPES = [
  "short_text",
  "long_text",
  "single_select",
  "multi_select",
  "yes_no",
  "number",
  "date",
  "url",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const MAX_FIELDS = 30;
export const MAX_OPTIONS = 30;
const MAX_TEXT = 200;
const MAX_LONG_TEXT = 5000;

const SELECT_TYPES: FieldType[] = ["single_select", "multi_select"];

/**
 * A knockout: the answer a job REQUIRES. A wrong answer counts exactly like an
 * unmet mandatory criterion when the candidate is scored — capped score,
 * "doesn't meet requirements", sorted down, never hidden or auto-rejected.
 *
 * Evaluated by our code from the stored answer, never by the model, and never
 * sent to the applicant's browser (the public page strips it), so the right
 * answer cannot be read from the page source.
 */
export const knockoutSchema = z.discriminatedUnion("kind", [
  /** yes_no: the answer must be this. */
  z.object({ kind: z.literal("yes_no"), expected: z.boolean() }),
  /** single/multi select: the answer (or any one of several) must be one of these. */
  z.object({
    kind: z.literal("options"),
    accepted: z.array(z.string().trim().min(1).max(100)).min(1).max(MAX_OPTIONS),
  }),
  /** number: the answer must fall in this range (either end may be open). */
  z.object({
    kind: z.literal("range"),
    min: z.number().finite().nullable(),
    max: z.number().finite().nullable(),
  }),
]);

export type KnockoutRule = z.infer<typeof knockoutSchema>;

/** Which knockout kind fits which question type. */
export function knockoutKindFor(type: FieldType): KnockoutRule["kind"] | null {
  if (type === "yes_no") return "yes_no";
  if (type === "single_select" || type === "multi_select") return "options";
  if (type === "number") return "range";
  return null;
}

export const formFieldSchema = z
  .object({
    /** Stable key for the answer; never shown. */
    id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
    type: z.enum(FIELD_TYPES),
    label: z.string().trim().min(1, "Every question needs a label.").max(MAX_TEXT),
    helpText: z.string().trim().max(300).optional(),
    required: z.boolean(),
    options: z
      .array(z.string().trim().min(1).max(100))
      .max(MAX_OPTIONS)
      .optional(),
    knockout: knockoutSchema.optional(),
  })
  .superRefine((field, ctx) => {
    const rule = field.knockout;
    if (rule) {
      if (knockoutKindFor(field.type) !== rule.kind) {
        ctx.addIssue({
          code: "custom",
          message: `"${field.label}" cannot be a requirement with this answer type.`,
          path: ["knockout"],
        });
      }
      // An unanswered optional question cannot fail a requirement, so a
      // requirement is always a required question.
      if (!field.required) {
        ctx.addIssue({
          code: "custom",
          message: `"${field.label}" is a requirement, so it must be required.`,
          path: ["required"],
        });
      }
      if (rule.kind === "options") {
        const options = new Set(field.options ?? []);
        if (!rule.accepted.every((a) => options.has(a))) {
          ctx.addIssue({
            code: "custom",
            message: `"${field.label}": the accepted answers must be among its options.`,
            path: ["knockout"],
          });
        }
      }
      if (rule.kind === "range") {
        if (rule.min === null && rule.max === null) {
          ctx.addIssue({
            code: "custom",
            message: `"${field.label}": set a minimum, a maximum, or both.`,
            path: ["knockout"],
          });
        } else if (rule.min !== null && rule.max !== null && rule.min > rule.max) {
          ctx.addIssue({
            code: "custom",
            message: `"${field.label}": the minimum is above the maximum.`,
            path: ["knockout"],
          });
        }
      }
    }

    if (SELECT_TYPES.includes(field.type)) {
      const options = field.options ?? [];
      if (options.length < 2) {
        ctx.addIssue({
          code: "custom",
          message: `"${field.label}" needs at least two options.`,
          path: ["options"],
        });
      }
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
        ctx.addIssue({
          code: "custom",
          message: `"${field.label}" has the same option twice.`,
          path: ["options"],
        });
      }
    }
  });

export type FormField = z.infer<typeof formFieldSchema>;

export const applicationFormSchema = z
  .object({ fields: z.array(formFieldSchema).max(MAX_FIELDS) })
  .superRefine((form, ctx) => {
    const ids = form.fields.map((f) => f.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "Two questions share an id." });
    }
  });

export type ApplicationForm = z.infer<typeof applicationFormSchema>;

export const EMPTY_FORM: ApplicationForm = { fields: [] };

/** Reads a Json column back; anything malformed is treated as no extra fields. */
export function parseApplicationForm(value: unknown): ApplicationForm {
  const result = applicationFormSchema.safeParse(value);
  return result.success ? result.data : EMPTY_FORM;
}

export const formTemplateSchema = z.object({
  name: z.string().trim().min(1, "Give the template a name.").max(80),
  form: applicationFormSchema,
});

/* -------------------------------------------------------------------------- */
/* Submission                                                                  */
/* -------------------------------------------------------------------------- */

/** The built-in fields every applicant fills in. */
export const applicantSchema = z.object({
  name: z.string().trim().min(1, "Enter your full name.").max(MAX_TEXT),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(254),
  phone: z
    .string()
    .trim()
    .min(6, "Enter a valid phone number.")
    .max(30)
    .regex(/^[0-9+()\-.\s]+$/, "Enter a valid phone number."),
  consent: z.literal(true, {
    error: "Please agree to the processing of your data to apply.",
  }),
});

export type Applicant = z.infer<typeof applicantSchema>;

export type AnswerValue = string | string[] | number | boolean | null;

/** One stored answer, labelled as the applicant saw it. */
export interface StoredAnswer {
  fieldId: string;
  label: string;
  type: FieldType;
  value: AnswerValue;
  /**
   * The requirement in force WHEN THEY APPLIED. Snapshotted so editing the
   * form later never re-judges people who answered the old question.
   */
  knockout?: KnockoutRule;
}

/** The field as the applicant's browser may see it: no knockout rule. */
export type PublicFormField = Omit<FormField, "knockout">;

export function toPublicField(field: FormField): PublicFormField {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { knockout, ...rest } = field;
  return rest;
}

export function evaluateKnockout(rule: KnockoutRule, value: AnswerValue): boolean {
  if (value === null) return false;
  switch (rule.kind) {
    case "yes_no":
      return value === rule.expected;
    case "options":
      return Array.isArray(value)
        ? value.some((v) => rule.accepted.includes(v))
        : typeof value === "string" && rule.accepted.includes(value);
    case "range":
      return (
        typeof value === "number" &&
        (rule.min === null || value >= rule.min) &&
        (rule.max === null || value <= rule.max)
      );
  }
}

/** An answer as plain text, for the export and the details panel. */
export function formatAnswer(value: AnswerValue): string {
  if (value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  return String(value);
}

/** "Yes" / "Morning or Night" / "between 1 and 5" — the required answer, in words. */
export function describeRequirement(rule: KnockoutRule): string {
  switch (rule.kind) {
    case "yes_no":
      return rule.expected ? "Yes" : "No";
    case "options":
      return rule.accepted.map((a) => `"${a}"`).join(" or ");
    case "range":
      if (rule.min !== null && rule.max !== null) return `between ${rule.min} and ${rule.max}`;
      return rule.min !== null ? `at least ${rule.min}` : `at most ${rule.max}`;
  }
}

export interface KnockoutResult {
  fieldId: string;
  label: string;
  met: boolean;
  rationale: string;
}

/**
 * The knockout verdicts for a candidate, from their stored answers. Fed into
 * scoring as mandatory criteria. Pure and deterministic.
 */
export function knockoutResults(answers: StoredAnswer[]): KnockoutResult[] {
  return answers
    .filter((answer) => answer.knockout)
    .map((answer) => {
      const rule = answer.knockout as KnockoutRule;
      const met = evaluateKnockout(rule, answer.value);
      const given = formatAnswer(answer.value);
      return {
        fieldId: answer.fieldId,
        label: answer.label,
        met,
        rationale: met
          ? `Answered "${given}" on the application, which meets the requirement (${describeRequirement(rule)}).`
          : `Answered "${given}" on the application; this job requires ${describeRequirement(rule)}.`,
      };
    });
}

/** Reads `Candidate.applicationAnswers` back; anything malformed is dropped. */
export function parseStoredAnswers(value: unknown): StoredAnswer[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is StoredAnswer => {
    if (typeof entry !== "object" || entry === null) return false;
    const answer = entry as StoredAnswer;
    if (typeof answer.fieldId !== "string" || typeof answer.label !== "string") {
      return false;
    }
    return (
      answer.knockout === undefined ||
      knockoutSchema.safeParse(answer.knockout).success
    );
  });
}

function answerSchema(field: FormField): z.ZodType<AnswerValue> {
  const blank = (value: unknown) =>
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0);

  let schema: z.ZodType<AnswerValue>;
  switch (field.type) {
    case "short_text":
      schema = z.string().trim().max(MAX_TEXT);
      break;
    case "long_text":
      schema = z.string().trim().max(MAX_LONG_TEXT);
      break;
    case "url":
      // http(s) only: these render as links for the recruiter, and zod's url()
      // alone accepts `javascript:` — a click-to-run payload in our own UI.
      schema = z
        .string()
        .trim()
        .max(500)
        .url("Enter a full link, starting with https://")
        .refine((value) => /^https?:\/\//i.test(value), "Enter a full link, starting with https://");
      break;
    case "date":
      schema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");
      break;
    case "number":
      schema = z.coerce.number().finite();
      break;
    case "yes_no":
      schema = z.boolean();
      break;
    case "single_select":
      schema = z.enum((field.options ?? [""]) as [string, ...string[]]);
      break;
    case "multi_select":
      schema = z
        .array(z.enum((field.options ?? [""]) as [string, ...string[]]))
        .max(MAX_OPTIONS);
      break;
  }

  return z.unknown().transform((value, ctx): AnswerValue => {
    if (blank(value)) {
      if (field.required) {
        ctx.addIssue({ code: "custom", message: `"${field.label}" is required.` });
        return z.NEVER;
      }
      return null;
    }
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({
        code: "custom",
        message: `${field.label}: ${parsed.error.issues[0]?.message ?? "invalid answer"}`,
      });
      return z.NEVER;
    }
    return parsed.data;
  });
}

/**
 * Validates raw answers against THIS job's form and returns them labelled for
 * storage. Keys not on the form are dropped, never stored: the applicant
 * controls the payload, and an unexpected key is not data we asked for.
 */
export function validateAnswers(
  form: ApplicationForm,
  raw: Record<string, unknown>,
): { ok: true; answers: StoredAnswer[] } | { ok: false; error: string } {
  const answers: StoredAnswer[] = [];
  for (const field of form.fields) {
    const result = answerSchema(field).safeParse(raw[field.id]);
    if (!result.success) {
      return { ok: false, error: result.error.issues[0]?.message ?? "Invalid answer." };
    }
    answers.push({
      fieldId: field.id,
      label: field.label,
      type: field.type,
      value: result.data,
      ...(field.knockout ? { knockout: field.knockout } : {}),
    });
  }
  return { ok: true, answers };
}

/* -------------------------------------------------------------------------- */
/* Source tracking                                                             */
/* -------------------------------------------------------------------------- */

export const EMAIL_SOURCE = "email";
export const DIRECT_SOURCE = "direct";

/**
 * `?source=` (or `utm_source=`) → a stored value. Lowercase, `[a-z0-9_-]`,
 * at most 40 characters, "direct" when absent. The value comes from a URL
 * anyone can edit, so it is reduced to something safe to filter and display.
 */
export function normalizeSource(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .toLowerCase()
    .trim()
    .replace(/[\s.]+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  // "email" is reserved for the inbox, so a link cannot impersonate it.
  if (!cleaned || cleaned === EMAIL_SOURCE) return DIRECT_SOURCE;
  return cleaned;
}

/** True for candidates who applied through an apply link. */
export function isApplyLinkSource(source: string | null | undefined): boolean {
  return source !== null && source !== undefined && source !== EMAIL_SOURCE;
}

/** Display label for a source value. */
export function sourceLabel(source: string): string {
  const known: Record<string, string> = {
    email: "Email",
    direct: "Direct link",
    linkedin: "LinkedIn",
    facebook: "Facebook",
    jobsdb: "JobsDB",
    jobthai: "JobThai",
    website: "Website",
    line: "LINE",
  };
  return known[source] ?? source.replace(/[-_]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** The presets offered by the share dialog. */
export const SOURCE_PRESETS = ["linkedin", "facebook", "jobsdb", "jobthai", "line", "website"] as const;

/* -------------------------------------------------------------------------- */
/* Resume upload                                                               */
/* -------------------------------------------------------------------------- */

/**
 * 4 MB, not the inbox's 10: an upload arrives in the request body, and
 * serverless hosts cap request bodies at about 4.5 MB.
 */
export const MAX_RESUME_UPLOAD_BYTES = 4 * 1024 * 1024;

export type ResumeFileType = { extension: "pdf" | "docx" | "doc"; contentType: string };

/** Identifies a resume by magic bytes, never by the client's filename or MIME. */
export function sniffResumeType(bytes: Uint8Array): ResumeFileType | null {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46])) {
    return { extension: "pdf", contentType: "application/pdf" };
  }
  // DOCX is a ZIP container.
  if (starts([0x50, 0x4b, 0x03, 0x04])) {
    return {
      extension: "docx",
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }
  // Legacy .doc is an OLE compound file.
  if (starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return { extension: "doc", contentType: "application/msword" };
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Slugs and ids                                                               */
/* -------------------------------------------------------------------------- */

/** `senior-developer-k3x9q2`: readable, and not guessable from the title. */
export function makeApplySlug(title: string, random: string): string {
  const base =
    title
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/[\s-]+/g, "-")
      .slice(0, 40)
      .replace(/-$/, "") || "apply";
  return `${base}-${random}`;
}

export function isValidApplySlug(slug: string): boolean {
  return /^[a-z0-9-]{3,60}$/.test(slug);
}
