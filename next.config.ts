import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Points the plugin at our request config. Language comes from the signed-in
// account rather than a URL segment, so there is no locale middleware and no
// `[locale]` route group — see src/i18n/request.ts.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // The profile PDF reads its fonts from disk at render time; file tracing
  // cannot see a path built at runtime, so name them explicitly.
  outputFileTracingIncludes: {
    "/api/candidates/[id]/profile": ["./src/assets/fonts/*.ttf"],
    "/api/branding/preview": ["./src/assets/fonts/*.ttf"],
    "/api/candidates/download": ["./src/assets/fonts/*.ttf"],
  },
  experimental: {
    serverActions: {
      // Default is 1 MB, which a 1 MB logo plus multipart overhead exceeds.
      // The logo action enforces its own 1 MB cap on the file itself.
      bodySizeLimit: "2mb",
    },
  },
};

export default withNextIntl(nextConfig);
