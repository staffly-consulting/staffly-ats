/**
 * Branding validation. Run: npm run test:branding
 *
 * Pure — no network, no database. Covers the two boundaries that take client
 * input: the text/color form, and the logo file sniff.
 */
import {
  DEFAULT_BRAND_COLOR,
  brandingSchema,
  readableTextOn,
  sniffLogoType,
} from "../src/lib/validations/branding";

let failures = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}`, detail ?? "");
  }
}

console.log("\n--- form input ---");
{
  const ok = brandingSchema.safeParse({
    displayName: "  Acme Recruitment  ",
    color: "#0A7CFF",
    footerText: "Confidential.",
  });
  check("valid input parses", ok.success, ok.error?.issues);
  check(
    "display name is trimmed",
    ok.success && ok.data.displayName === "Acme Recruitment",
  );
  check("color is lowercased", ok.success && ok.data.color === "#0a7cff");

  const blank = brandingSchema.safeParse({
    displayName: "   ",
    color: null,
    footerText: "",
  });
  check(
    "blank text becomes null (cleared == never set)",
    blank.success &&
      blank.data.displayName === null &&
      blank.data.footerText === null,
  );

  for (const bad of ["red", "#fff", "#12345g", "0a7cff", "#0a7cff;"]) {
    check(
      `rejects color ${JSON.stringify(bad)}`,
      !brandingSchema.safeParse({
        displayName: null,
        color: bad,
        footerText: null,
      }).success,
    );
  }

  check(
    "rejects an over-long footer",
    !brandingSchema.safeParse({
      displayName: null,
      color: null,
      footerText: "x".repeat(201),
    }).success,
  );
}

console.log("\n--- logo sniffing ---");
{
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]);
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">');
  const gif = new TextEncoder().encode("GIF89a");

  check("PNG is accepted", sniffLogoType(png)?.extension === "png");
  check("JPEG is accepted", sniffLogoType(jpeg)?.extension === "jpg");
  check("SVG is refused", sniffLogoType(svg) === null);
  check("GIF is refused", sniffLogoType(gif) === null);
  check("empty is refused", sniffLogoType(new Uint8Array()) === null);
}

console.log("\n--- readable text on brand color ---");
{
  check("white on the default navy", readableTextOn(DEFAULT_BRAND_COLOR) === "#ffffff");
  check("black on pale yellow", readableTextOn("#fff3a0") === "#000000");
  check("white on black", readableTextOn("#000000") === "#ffffff");
  check("black on white", readableTextOn("#ffffff") === "#000000");
}

console.log(failures === 0 ? "\nAll checks passed.\n" : `\n${failures} failed.\n`);
process.exit(failures === 0 ? 0 : 1);
