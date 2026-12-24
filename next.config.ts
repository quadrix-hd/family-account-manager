import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Content-Security-Policy mit Nonce wird pro Anfrage in src/proxy.ts gesetzt
  // Wird von Browsern nur bei HTTPS-Antworten beachtet
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  // Komplett dynamische, authentifizierte Admin-App: Caching passiert gezielt im
  // Datenlayer (src/lib/baserow/repository.ts), nicht über Cache Components.
  cacheComponents: false,
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    // Avatar-/Logo-Uploads bis 5 MB (+ Formularanteil) über Server Actions
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
