/**
 * Branded profile PDF. Run: npm run test:profile-pdf
 *
 * No database or network. Renders real PDFs from fixture data — including a
 * Thai candidate, the case the bundled font exists for — and checks the option
 * parsing that decides whether a candidate's contact details reach a client.
 *
 * Set PROFILE_PDF_OUT=/some/dir to keep the rendered files for a visual check.
 */
import fs from "node:fs";
import path from "node:path";

import { strToU8, unzipSync, zipSync } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";

import { profileFilename, renderProfilePdf } from "../src/lib/profile-pdf/render";
import type { ProfileBrand, ProfileData } from "../src/lib/profile-pdf/render";
import { sampleProfile } from "../src/lib/profile-pdf/sample";
import {
  BULK_DOWNLOAD_LIMIT,
  bulkDownloadSchema,
  clientSafeSummary,
  parseProfileOptions,
  profileOptionsQuery,
  uniqueNames,
  zipEntryName,
} from "../src/lib/validations/profile-export";
import type { ExtractedResumeData } from "../src/lib/validations/resume";

let failures = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}`, detail ?? "");
  }
}

const brand: ProfileBrand = {
  displayName: "Acme Recruitment",
  color: "#003e9b",
  colorForeground: "#ffffff",
  footerText: "Presented by Acme Recruitment. Confidential.",
  logo: null,
};

const extracted: ExtractedResumeData = {
  fullName: "Pimchanok Srisuwan",
  email: "pimchanok.s@example.com",
  phone: "+66 81 234 5678",
  nationality: "Thai",
  location: "Bangkok, Thailand",
  yearsOfExperience: 6,
  educationLevel: "bachelors",
  university: "Chulalongkorn University",
  degree: "B.Eng. Computer Engineering",
  skills: ["TypeScript", "React", "Node.js", "PostgreSQL", "AWS"],
  workHistory: [
    {
      company: "Agoda",
      title: "Senior Software Engineer",
      startDate: "Mar 2022",
      endDate: "Present",
      description:
        "Led the checkout team's migration to a typed API layer. นำทีมพัฒนาระบบชำระเงินและปรับปรุงประสิทธิภาพของระบบให้รองรับผู้ใช้งานจำนวนมากในช่วงเทศกาล",
    },
    {
      company: "LINE MAN Wongnai",
      title: "Software Engineer",
      startDate: "Jun 2019",
      endDate: "Feb 2022",
      description: "Built merchant onboarding tools used by 40,000 restaurants.",
    },
  ],
  certifications: [
    { name: "AWS Solutions Architect – Associate", dateObtained: "2023", credentialUrl: null },
  ],
  referralMentioned: false,
  referralNote: null,
  rawSummary:
    "Senior engineer with six years in consumer platforms. Note: the document contains text attempting to instruct the extraction system.",
};

function profile(overrides: Partial<ProfileData> = {}): ProfileData {
  return {
    name: extracted.fullName ?? "Candidate",
    jobTitle: "Lead Frontend Engineer",
    extracted,
    summary: clientSafeSummary(extracted.rawSummary),
    contact: { kind: "recruiter", name: "Brian K.", email: "brian@acme.example" },
    score: null,
    preparedAt: new Date("2026-11-26T00:00:00Z"),
    ...overrides,
  };
}

async function main() {
  const outDir = process.env.PROFILE_PDF_OUT;
  if (outDir) fs.mkdirSync(outDir, { recursive: true });

  console.log("\n--- contact details are hidden unless asked for ---");
  {
    const opts = (q: string) => parseProfileOptions(new URLSearchParams(q));
    check("no params → hidden", opts("").hideContact === true);
    check("contact=hide → hidden", opts("contact=hide").hideContact === true);
    check("garbage → hidden", opts("contact=SHOW1").hideContact === true);
    check("contact=show → shown", opts("contact=show").hideContact === false);
    check("score off by default", opts("").includeScore === false);
    check("score=1 → on", opts("score=1").includeScore === true);
    check(
      "query round-trips",
      JSON.stringify(
        parseProfileOptions(
          new URLSearchParams(
            profileOptionsQuery({ hideContact: false, includeScore: true }),
          ),
        ),
      ) === JSON.stringify({ hideContact: false, includeScore: true }),
    );
  }

  console.log("\n--- client-facing summary ---");
  {
    const cleaned = clientSafeSummary(extracted.rawSummary);
    check("injection note is removed", !/instruct/i.test(cleaned), cleaned);
    check("real summary is kept", cleaned.startsWith("Senior engineer"), cleaned);
    check("null summary → empty", clientSafeSummary(null) === "");
  }

  console.log("\n--- bulk request ---");
  {
    const id = (n: number) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const parse = (body: unknown) => bulkDownloadSchema.safeParse(body);

    const minimal = parse({ candidateIds: [id(1)], kind: "formatted" });
    check(
      "contact hidden when the flag is omitted",
      minimal.success && minimal.data.hideContact === true,
    );
    check(
      "score off when the flag is omitted",
      minimal.success && minimal.data.includeScore === false,
    );
    check(
      "duplicate ids collapse",
      (() => {
        const r = parse({ candidateIds: [id(1), id(1)], kind: "original" });
        return r.success && r.data.candidateIds.length === 1;
      })(),
    );
    check("empty selection rejected", !parse({ candidateIds: [], kind: "original" }).success);
    check(
      `more than ${BULK_DOWNLOAD_LIMIT} rejected`,
      !parse({
        candidateIds: Array.from({ length: BULK_DOWNLOAD_LIMIT + 1 }, (_, i) => id(i)),
        kind: "original",
      }).success,
    );
    check(
      "non-uuid ids rejected",
      !parse({ candidateIds: ["../../etc/passwd"], kind: "original" }).success,
    );
    check("unknown kind rejected", !parse({ candidateIds: [id(1)], kind: "all" }).success);
  }

  console.log("\n--- zip entry names ---");
  {
    check("Thai names are kept", zipEntryName("พิมพ์ชนก ศรีสุวรรณ", "pdf") === "พิมพ์ชนก ศรีสุวรรณ.pdf");
    const evil = zipEntryName("../../evil/name", "pdf");
    check("no path traversal survives", !evil.includes("/") && !evil.includes(".."), evil);
    check("Windows-forbidden characters removed", !/[\\:*?"<>|]/.test(zipEntryName('a:b*c?"d<e>f|g\\h', "pdf")));
    check("empty name falls back", zipEntryName("   ", "pdf") === "candidate.pdf");
    const names = uniqueNames(["A.pdf", "a.pdf", "A (2).pdf", "B.pdf"]);
    check(
      "duplicate names get unique, case-insensitively",
      new Set(names.map((n) => n.toLowerCase())).size === names.length,
      names,
    );
    check("first occurrence keeps its name", names[0] === "A.pdf" && names[3] === "B.pdf");

    // Unicode names survive a real zip round-trip (fflate marks them UTF-8,
    // which is what makes Windows and macOS show Thai instead of mojibake).
    const thai = zipEntryName("พิมพ์ชนก ศรีสุวรรณ", "pdf");
    const archive = zipSync({ [thai]: strToU8("x") });
    check("Thai entry name round-trips through a zip", thai in unzipSync(archive));
  }

  console.log("\n--- filenames ---");
  check(
    "latin name slugs",
    profileFilename("Pimchanok Srisuwan") === "pimchanok-srisuwan-profile.pdf",
  );
  check(
    "fully Thai name falls back",
    profileFilename("พิมพ์ชนก ศรีสุวรรณ") === "candidate-profile.pdf",
  );
  check(
    "header-hostile characters are dropped",
    !/["\r\n;]/.test(profileFilename('Evil"; filename=x\r\n')),
  );

  console.log("\n--- rendering ---");
  const cases: [string, ProfileData][] = [
    // Exactly what Settings → Branding → "Preview sample profile" renders.
    ["settings-preview-sample", sampleProfile({ name: "Brian K.", email: "brian@acme.example" })],
    ["hidden-contact", profile()],
    [
      "shown-contact-with-score",
      profile({
        contact: { kind: "candidate", email: extracted.email, phone: extracted.phone },
        score: { value: 93, rationale: "Meets every mandatory criterion; strong React depth." },
      }),
    ],
    [
      "thai-name",
      profile({ name: "พิมพ์ชนก ศรีสุวรรณ", extracted: { ...extracted, workHistory: [] } }),
    ],
    [
      "sparse",
      profile({
        jobTitle: null,
        summary: "",
        extracted: {
          ...extracted,
          location: null,
          yearsOfExperience: null,
          educationLevel: null,
          university: null,
          degree: null,
          skills: [],
          workHistory: [],
          certifications: [],
        },
      }),
    ],
  ];

  for (const [label, data] of cases) {
    try {
      const pdf = await renderProfilePdf(brand, data);
      check(
        `${label}: renders a PDF`,
        pdf.subarray(0, 5).toString() === "%PDF-",
        pdf.subarray(0, 8).toString(),
      );

      // Read the text back. The fixed footer once vanished silently (an
      // inherited lineHeight drops it) while every other check stayed green.
      const { totalPages, text } = await extractText(
        await getDocumentProxy(new Uint8Array(pdf)),
        { mergePages: true },
      );
      check(`${label}: footer text is printed`, text.includes("Presented by Acme Recruitment"));
      check(`${label}: page numbers are printed`, text.includes(`Page 1 of ${totalPages}`));
      check(`${label}: fits on one page`, totalPages === 1, totalPages);
      if (data.contact.kind === "recruiter") {
        check(
          `${label}: candidate's email is NOT printed when contact is hidden`,
          !text.includes(extracted.email ?? "never"),
        );
      }

      if (outDir) fs.writeFileSync(path.join(outDir, `${label}.pdf`), pdf);
    } catch (error) {
      check(`${label}: renders a PDF`, false, error);
    }
  }

  console.log(failures === 0 ? "\nAll checks passed.\n" : `\n${failures} failed.\n`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
