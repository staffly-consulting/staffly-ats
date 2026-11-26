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

import { profileFilename, renderProfilePdf } from "../src/lib/profile-pdf/render";
import type { ProfileBrand, ProfileData } from "../src/lib/profile-pdf/render";
import { sampleProfile } from "../src/lib/profile-pdf/sample";
import {
  clientSafeSummary,
  parseProfileOptions,
  profileOptionsQuery,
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
      if (outDir) fs.writeFileSync(path.join(outDir, `${label}.pdf`), pdf);
    } catch (error) {
      check(`${label}: renders a PDF`, false, error);
    }
  }

  console.log(failures === 0 ? "\nAll checks passed.\n" : `\n${failures} failed.\n`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
