import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.VIDYASARTHI_DESKTOP_BUILD === "1" ? { output: "standalone" as const } : {}),
  serverExternalPackages: ["@napi-rs/canvas", "tesseract.js", "pdfjs-dist"],
  outputFileTracingExcludes: { "/*": ["./storage/**", "./prisma/*.db*"] },
  outputFileTracingIncludes: {
    "/api/files": ["./node_modules/@tesseract.js-data/eng/4.0.0/**/*", "./node_modules/tesseract.js-core/**/*"],
    "/api/integrations/classroom/import": ["./node_modules/@tesseract.js-data/eng/4.0.0/**/*", "./node_modules/tesseract.js-core/**/*"],
    "/api/files/*": ["./node_modules/@tesseract.js-data/eng/4.0.0/**/*", "./node_modules/tesseract.js-core/**/*"],
  },
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-DNS-Prefetch-Control", value: "on" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.openai.com https://generativelanguage.googleapis.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" },
      ],
    }];
  },
};
export default nextConfig;
