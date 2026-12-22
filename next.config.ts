import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * CSP: connect-src 'self' verhindert, dass eingeschleuster Code entschlüsselte Daten an fremde
 * Server schickt. 'wasm-unsafe-eval' braucht Argon2 (WebAssembly), 'unsafe-inline' braucht Next.js
 * für Inline-Bootstrap-Skripte (ohne Nonce-Infrastruktur).
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Im Dev-Modus (HMR/eval) nur die Basisregeln
  { key: "Content-Security-Policy", value: isProd ? csp : "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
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
