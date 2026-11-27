/**
 * Application form rules. Run: npm run test:apply-form
 *
 * Pure — no network, no database. Everything here guards a public endpoint:
 * the payload comes from anyone on the internet, so each check is written as
 * the input an attacker or a careless applicant would send.
 */
import {
  applicantSchema,
  applicationFormSchema,
  evaluateKnockout,
  knockoutResults,
  parseStoredAnswers,
  toPublicField,
  isApplyLinkSource,
  isValidApplySlug,
  makeApplySlug,
  normalizeSource,
  parseApplicationForm,
  sniffResumeType,
  validateAnswers,
  type ApplicationForm,
} from "../src/lib/validations/application-form";

let failures = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}`, detail ?? "");
  }
}

const form: ApplicationForm = {
  fields: [
    { id: "years", type: "number", label: "Years of React", required: true },
    {
      id: "shift",
      type: "single_select",
      label: "Preferred shift",
      required: true,
      options: ["Morning", "Night"],
    },
    {
      id: "langs",
      type: "multi_select",
      label: "Languages",
      required: false,
      options: ["Thai", "English", "Chinese"],
    },
    { id: "relocate", type: "yes_no", label: "Can relocate?", required: true },
    { id: "portfolio", type: "url", label: "Portfolio", required: false },
    { id: "start", type: "date", label: "Start date", required: false },
  ],
};

console.log("\n--- form definitions ---");
check("valid form parses", applicationFormSchema.safeParse(form).success);
check(
  "select with one option rejected",
  !applicationFormSchema.safeParse({
    fields: [{ id: "a", type: "single_select", label: "A", required: true, options: ["x"] }],
  }).success,
);
check(
  "duplicate option rejected",
  !applicationFormSchema.safeParse({
    fields: [{ id: "a", type: "single_select", label: "A", required: true, options: ["Yes", "yes"] }],
  }).success,
);
check(
  "duplicate field ids rejected",
  !applicationFormSchema.safeParse({
    fields: [
      { id: "a", type: "short_text", label: "A", required: true },
      { id: "a", type: "short_text", label: "B", required: true },
    ],
  }).success,
);
check(
  "blank label rejected",
  !applicationFormSchema.safeParse({
    fields: [{ id: "a", type: "short_text", label: "  ", required: true }],
  }).success,
);
check("malformed column reads as no fields", parseApplicationForm({ junk: 1 }).fields.length === 0);
check("null column reads as no fields", parseApplicationForm(null).fields.length === 0);

console.log("\n--- answers ---");
{
  const good = validateAnswers(form, {
    years: "4",
    shift: "Night",
    langs: ["Thai", "English"],
    relocate: false,
    portfolio: "https://example.com",
    injected: "<script>",
  });
  check("valid answers accepted", good.ok, good);
  if (good.ok) {
    check("number coerced", good.answers.find((a) => a.fieldId === "years")?.value === 4);
    check("false is an answer, not blank", good.answers.find((a) => a.fieldId === "relocate")?.value === false);
    check("unknown keys are dropped", !good.answers.some((a) => a.fieldId === "injected"));
    check("answers carry their labels", good.answers[0].label === "Years of React");
    check("optional blank stored as null", good.answers.find((a) => a.fieldId === "start")?.value === null);
  }

  const base = { years: 1, shift: "Morning", relocate: true };
  check("missing required rejected", !validateAnswers(form, { shift: "Morning", relocate: true }).ok);
  check("option not on the list rejected", !validateAnswers(form, { ...base, shift: "Weekend" }).ok);
  check("multi-select stray option rejected", !validateAnswers(form, { ...base, langs: ["Klingon"] }).ok);
  check("javascript: url rejected", !validateAnswers(form, { ...base, portfolio: "javascript:alert(1)" }).ok);
  check("non-number rejected", !validateAnswers(form, { ...base, years: "lots" }).ok);
  check("bad date rejected", !validateAnswers(form, { ...base, start: "next week" }).ok);
}

console.log("\n--- applicant ---");
{
  const ok = applicantSchema.safeParse({
    name: " Somchai R. ",
    email: " Somchai@Example.COM ",
    phone: "+66 81-234-5678",
    consent: true,
  });
  check("valid applicant", ok.success, ok.error?.issues);
  check("email lowercased (duplicate check relies on it)", ok.success && ok.data.email === "somchai@example.com");
  check("consent is mandatory", !applicantSchema.safeParse({ name: "A", email: "a@b.co", phone: "0812345678", consent: false }).success);
  check("letters in phone rejected", !applicantSchema.safeParse({ name: "A", email: "a@b.co", phone: "call me", consent: true }).success);
}

console.log("\n--- source tracking ---");
check("missing → direct", normalizeSource(null) === "direct");
check("lowercased", normalizeSource("LinkedIn") === "linkedin");
check("junk stripped", normalizeSource("<script>alert(1)</script>") === "scriptalert1script");
check("spaces become dashes", normalizeSource("Job Fair 2026") === "job-fair-2026");
check("length capped", normalizeSource("x".repeat(100)).length === 40);
check("'email' cannot be impersonated", normalizeSource("email") === "direct");
check("email source is not an apply-link source", !isApplyLinkSource("email"));
check("null source is not an apply-link source", !isApplyLinkSource(null));
check("linkedin is an apply-link source", isApplyLinkSource("linkedin"));

console.log("\n--- resume sniffing ---");
const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0]);
check("PDF accepted", sniffResumeType(bytes(0x25, 0x50, 0x44, 0x46))?.extension === "pdf");
check("DOCX accepted", sniffResumeType(bytes(0x50, 0x4b, 0x03, 0x04))?.extension === "docx");
check("DOC accepted", sniffResumeType(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1))?.extension === "doc");
check("EXE refused", sniffResumeType(bytes(0x4d, 0x5a)) === null);
check("HTML refused", sniffResumeType(new TextEncoder().encode("<html>")) === null);

console.log("\n--- knockout requirements ---");
{
  const field = (extra: object) =>
    applicationFormSchema.safeParse({ fields: [{ id: "k", label: "K", required: true, ...extra }] }).success;

  check("yes/no knockout valid", field({ type: "yes_no", knockout: { kind: "yes_no", expected: true } }));
  check(
    "knockout must be required",
    !field({ type: "yes_no", required: false, knockout: { kind: "yes_no", expected: true } }),
  );
  check(
    "knockout kind must match the type",
    !field({ type: "short_text", knockout: { kind: "yes_no", expected: true } }),
  );
  check(
    "accepted answers must be real options",
    !field({ type: "single_select", options: ["A", "B"], knockout: { kind: "options", accepted: ["C"] } }),
  );
  check("open-ended range needs one end", !field({ type: "number", knockout: { kind: "range", min: null, max: null } }));
  check("inverted range rejected", !field({ type: "number", knockout: { kind: "range", min: 5, max: 1 } }));

  check("yes/no: right answer passes", evaluateKnockout({ kind: "yes_no", expected: true }, true));
  check("yes/no: wrong answer fails", !evaluateKnockout({ kind: "yes_no", expected: true }, false));
  check("options: single pass", evaluateKnockout({ kind: "options", accepted: ["Night"] }, "Night"));
  check("options: multi passes on any match", evaluateKnockout({ kind: "options", accepted: ["Thai"] }, ["English", "Thai"]));
  check("options: multi fails on none", !evaluateKnockout({ kind: "options", accepted: ["Thai"] }, ["English"]));
  check("range: inside passes", evaluateKnockout({ kind: "range", min: 2, max: null }, 3));
  check("range: below fails", !evaluateKnockout({ kind: "range", min: 2, max: null }, 1));
  check("blank always fails", !evaluateKnockout({ kind: "yes_no", expected: false }, null));

  const knockoutForm: ApplicationForm = {
    fields: [
      { id: "nights", type: "yes_no", label: "Nights?", required: true, knockout: { kind: "yes_no", expected: true } },
      { id: "note", type: "short_text", label: "Note", required: false },
    ],
  };
  const stored = validateAnswers(knockoutForm, { nights: false });
  check("answers snapshot the rule in force", stored.ok && stored.answers[0].knockout?.kind === "yes_no");
  check("non-knockout answers carry no rule", stored.ok && stored.answers[1].knockout === undefined);
  const results = stored.ok ? knockoutResults(stored.answers) : [];
  check("one knockout result, failed", results.length === 1 && results[0].met === false, results);
  check("rationale names the requirement", results[0]?.rationale.includes("requires Yes"), results[0]?.rationale);

  const pub = toPublicField(knockoutForm.fields[0]);
  check("the public page never receives the rule", !("knockout" in pub));

  check("malformed stored answers are dropped", parseStoredAnswers([{ junk: 1 }, null, "x"]).length === 0);
  check(
    "a stored answer with a corrupt rule is dropped",
    parseStoredAnswers([{ fieldId: "a", label: "A", type: "yes_no", value: true, knockout: { kind: "nope" } }]).length === 0,
  );
}

console.log("\n--- slugs ---");
const slug = makeApplySlug("Senior Developer (Bangkok)", "k3x9q2");
check("readable slug", slug === "senior-developer-bangkok-k3x9q2", slug);
check("Thai title falls back", makeApplySlug("นักพัฒนา", "abc123") === "apply-abc123");
check("generated slugs are valid", isValidApplySlug(slug));
check("path traversal is not a valid slug", !isValidApplySlug("../admin"));

console.log(failures === 0 ? "\nAll checks passed.\n" : `\n${failures} failed.\n`);
process.exit(failures === 0 ? 0 : 1);
