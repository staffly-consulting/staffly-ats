import type { ProfileData } from "@/lib/profile-pdf/document";
import type { ExtractedResumeData } from "@/lib/validations/resume";

/**
 * A fictional candidate for previewing the profile layout.
 *
 * Used by the Branding settings preview and by `scripts/profile-pdf.test.ts`,
 * so what an admin previews is exactly what the tests render. Every name,
 * company and contact detail here is invented.
 */
export const SAMPLE_EXTRACTED: ExtractedResumeData = {
  fullName: "Pimchanok Srisuwan",
  email: "pimchanok.s@example.com",
  phone: "+66 81 234 5678",
  nationality: null,
  location: "Bangkok, Thailand",
  yearsOfExperience: 6,
  educationLevel: "bachelors",
  university: "Chulalongkorn University",
  degree: "B.Eng. Computer Engineering",
  skills: ["TypeScript", "React", "Node.js", "PostgreSQL", "AWS", "Team leadership"],
  workHistory: [
    {
      company: "Northwind Commerce",
      title: "Senior Software Engineer",
      startDate: "Mar 2022",
      endDate: "Present",
      description:
        "Leads the checkout team of five. Moved payments onto a typed API layer, cutting failed orders by 30% during peak sales. นำทีมพัฒนาระบบชำระเงินให้รองรับผู้ใช้งานจำนวนมากในช่วงเทศกาล",
    },
    {
      company: "Bluebird Delivery",
      title: "Software Engineer",
      startDate: "Jun 2019",
      endDate: "Feb 2022",
      description:
        "Built the merchant onboarding tools used by 40,000 restaurants.",
    },
  ],
  certifications: [
    {
      name: "AWS Solutions Architect – Associate",
      dateObtained: "2023",
      credentialUrl: null,
    },
  ],
  referralMentioned: false,
  referralNote: null,
  rawSummary:
    "Senior engineer with six years in consumer platforms, most recently leading a payments team. Strong in TypeScript and React, with hands-on AWS experience.",
};

export function sampleProfile(
  recruiter: { name: string; email: string },
  overrides: Partial<ProfileData> = {},
): ProfileData {
  return {
    name: SAMPLE_EXTRACTED.fullName ?? "Sample Candidate",
    jobTitle: "Lead Frontend Engineer",
    extracted: SAMPLE_EXTRACTED,
    summary: SAMPLE_EXTRACTED.rawSummary,
    contact: { kind: "recruiter", ...recruiter },
    score: null,
    preparedAt: new Date(),
    ...overrides,
  };
}
