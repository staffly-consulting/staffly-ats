// Explicit, not left to the automatic JSX runtime: this file is also compiled
// by tsx for `scripts/profile-pdf.test.ts`, which uses the classic transform.
import * as React from "react";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import { PROFILE_FONT } from "@/lib/profile-pdf/fonts";
import type { ExtractedResumeData } from "@/lib/validations/resume";

/**
 * The branded candidate profile: one fixed layout for every candidate, so a
 * client comparing five profiles compares candidates, not resume designs.
 *
 * Everything printed comes from `extractedData`, never from the original file.
 * Nationality is deliberately absent: it is not a fact a client needs to judge
 * a candidate, and printing it invites exactly the discrimination the
 * extraction step refuses to infer it for.
 */

export interface ProfileBrand {
  displayName: string;
  color: string;
  colorForeground: string;
  footerText: string | null;
  logo: { data: Buffer; format: "png" | "jpg" } | null;
}

export interface ProfileData {
  name: string;
  jobTitle: string | null;
  extracted: ExtractedResumeData;
  /** Already cleaned for a client audience. */
  summary: string;
  contact:
    | { kind: "candidate"; email: string | null; phone: string | null }
    | { kind: "recruiter"; name: string; email: string };
  score: { value: number; rationale: string | null } | null;
  preparedAt: Date;
}

const EDUCATION_LABELS: Record<string, string> = {
  high_school: "High school",
  bachelors: "Bachelor's degree",
  masters: "Master's degree",
  phd: "PhD",
  other: "Other qualification",
};

const INK = "#1f2937";
const MUTED = "#6b7280";
const RULE = "#e5e7eb";

const styles = StyleSheet.create({
  page: {
    fontFamily: PROFILE_FONT,
    fontSize: 10,
    // No lineHeight, anywhere. On the Page (or any container) it makes
    // @react-pdf/renderer silently drop the fixed footer's text — footer line
    // and page numbers vanish — and on individual Text it compounds with
    // Sarabun's already generous natural line spacing into near double
    // spacing. The font's own spacing reads well; `profile-pdf.test.ts`
    // checks the footer is actually printed.
    color: INK,
    paddingBottom: 56,
  },
  band: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 40,
    paddingVertical: 14,
  },
  logoBox: {
    backgroundColor: "#ffffff",
    borderRadius: 3,
    padding: 4,
  },
  logo: { height: 28, maxWidth: 140, objectFit: "contain" },
  bandName: { fontSize: 11, fontWeight: 600 },
  body: { paddingHorizontal: 40, paddingTop: 22 },
  name: { fontSize: 22, fontWeight: 600, lineHeight: 1.2 },
  headline: { fontSize: 11, color: MUTED, marginTop: 3 },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 8,
    color: MUTED,
    fontSize: 9.5,
  },
  metaItem: { marginRight: 14 },
  contactBox: {
    marginTop: 12,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 3,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: RULE,
    fontSize: 9.5,
  },
  section: { marginTop: 18 },
  sectionTitle: {
    fontSize: 10,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    paddingBottom: 4,
    marginBottom: 8,
    borderBottomWidth: 1.5,
  },
  entry: { marginBottom: 10 },
  entryHead: { flexDirection: "row", justifyContent: "space-between" },
  entryTitle: { fontWeight: 600, flexShrink: 1, paddingRight: 8 },
  entryDates: { color: MUTED, fontSize: 9 },
  entrySub: { color: MUTED },
  entryText: { marginTop: 2 },
  skills: { flexDirection: "row", flexWrap: "wrap" },
  skill: {
    fontSize: 9,
    borderWidth: 1,
    borderColor: RULE,
    borderRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    marginRight: 5,
    marginBottom: 5,
  },
  scoreRow: { flexDirection: "row", alignItems: "flex-start" },
  scoreValue: { fontSize: 18, fontWeight: 600, marginRight: 12 },
  footer: {
    position: "absolute",
    left: 40,
    right: 40,
    bottom: 22,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: MUTED,
    borderTopWidth: 1,
    borderTopColor: RULE,
    paddingTop: 6,
  },
  footerText: { flexShrink: 1, paddingRight: 12 },
});

function dateRange(start: string | null, end: string | null): string {
  if (start && end) return `${start} – ${end}`;
  return start ?? end ?? "";
}

function Section({
  title,
  color,
  children,
}: {
  title: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      {/* Keeps a heading from being stranded at the bottom of a page. */}
      <Text style={[styles.sectionTitle, { borderBottomColor: color }]} minPresenceAhead={40}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function ProfileDocument({
  brand,
  profile,
}: {
  brand: ProfileBrand;
  profile: ProfileData;
}) {
  const { extracted } = profile;
  const latest = extracted.workHistory[0];
  const headline = latest
    ? `${latest.title} · ${latest.company}`
    : profile.jobTitle
      ? `Candidate for ${profile.jobTitle}`
      : null;

  const meta = [
    extracted.location,
    extracted.yearsOfExperience !== null
      ? `${extracted.yearsOfExperience} ${extracted.yearsOfExperience === 1 ? "year" : "years"} experience`
      : null,
    profile.jobTitle && latest ? `Put forward for ${profile.jobTitle}` : null,
  ].filter((item): item is string => Boolean(item));

  const education = [
    extracted.degree,
    extracted.university,
    extracted.educationLevel ? EDUCATION_LABELS[extracted.educationLevel] : null,
  ].filter((item): item is string => Boolean(item));

  return (
    <Document
      title={`${profile.name} — ${brand.displayName}`}
      author={brand.displayName}
      creator={brand.displayName}
      producer="Staffly"
    >
      <Page size="A4" style={styles.page}>
        <View
          style={[styles.band, { backgroundColor: brand.color }]}
          fixed
        >
          {brand.logo ? (
            <View style={styles.logoBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- PDF Image has no alt */}
              <Image style={styles.logo} src={brand.logo} />
            </View>
          ) : (
            <View />
          )}
          <Text style={[styles.bandName, { color: brand.colorForeground }]}>
            {brand.displayName}
          </Text>
        </View>

        <View style={styles.body}>
          <Text style={styles.name}>{profile.name}</Text>
          {headline ? <Text style={styles.headline}>{headline}</Text> : null}

          {meta.length > 0 ? (
            <View style={styles.metaRow}>
              {meta.map((item) => (
                <Text key={item} style={styles.metaItem}>
                  {item}
                </Text>
              ))}
            </View>
          ) : null}

          <View style={styles.contactBox}>
            {profile.contact.kind === "recruiter" ? (
              <Text>
                Represented by {profile.contact.name} · {profile.contact.email}
              </Text>
            ) : (
              <Text>
                {[profile.contact.email, profile.contact.phone]
                  .filter(Boolean)
                  .join("  ·  ") || "No contact details on file"}
              </Text>
            )}
          </View>

          {profile.score ? (
            <Section title="Match assessment" color={brand.color}>
              <View style={styles.scoreRow}>
                <Text style={[styles.scoreValue, { color: brand.color }]}>
                  {profile.score.value}/100
                </Text>
                {profile.score.rationale ? (
                  <Text style={{ flex: 1 }}>{profile.score.rationale}</Text>
                ) : null}
              </View>
            </Section>
          ) : null}

          {profile.summary ? (
            <Section title="Summary" color={brand.color}>
              <Text>{profile.summary}</Text>
            </Section>
          ) : null}

          {extracted.workHistory.length > 0 ? (
            <Section title="Experience" color={brand.color}>
              {extracted.workHistory.map((role, index) => (
                <View key={index} style={styles.entry} wrap={false}>
                  <View style={styles.entryHead}>
                    <Text style={styles.entryTitle}>{role.title}</Text>
                    <Text style={styles.entryDates}>
                      {dateRange(role.startDate, role.endDate)}
                    </Text>
                  </View>
                  <Text style={styles.entrySub}>{role.company}</Text>
                  {role.description ? (
                    <Text style={styles.entryText}>{role.description}</Text>
                  ) : null}
                </View>
              ))}
            </Section>
          ) : null}

          {education.length > 0 ? (
            <Section title="Education" color={brand.color}>
              {extracted.degree ? (
                <Text style={styles.entryTitle}>{extracted.degree}</Text>
              ) : null}
              <Text style={styles.entrySub}>
                {[
                  extracted.university,
                  extracted.educationLevel
                    ? EDUCATION_LABELS[extracted.educationLevel]
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </Section>
          ) : null}

          {extracted.skills.length > 0 ? (
            <Section title="Skills" color={brand.color}>
              <View style={styles.skills}>
                {extracted.skills.map((skill) => (
                  <Text key={skill} style={styles.skill}>
                    {skill}
                  </Text>
                ))}
              </View>
            </Section>
          ) : null}

          {extracted.certifications.length > 0 ? (
            <Section title="Certifications" color={brand.color}>
              {extracted.certifications.map((cert, index) => (
                <View key={index} style={styles.entryHead}>
                  <Text style={styles.entryTitle}>{cert.name}</Text>
                  {cert.dateObtained ? (
                    <Text style={styles.entryDates}>{cert.dateObtained}</Text>
                  ) : null}
                </View>
              ))}
            </Section>
          ) : null}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {brand.footerText ??
              `Prepared by ${brand.displayName} on ${profile.preparedAt.toISOString().slice(0, 10)}`}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
