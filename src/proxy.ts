import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session-token";

/**
 * Erste Verteidigungslinie: Ohne gültige Session gibt es nur /login und /api/health.
 * (Seiten, Server Actions und API-Routen prüfen zusätzlich selbst – Defense in Depth.)
 */
const PUBLIC = ["/login", "/api/health", "/s", "/api/share/open"];

/**
 * CSP mit Nonce pro Anfrage: Nur Skripte mit dieser Nonce (und von ihnen nachgeladene) laufen.
 * Eingeschleuste Inline-Skripte werden blockiert. 'wasm-unsafe-eval' braucht Argon2 (WebAssembly),
 * connect-src 'self' verhindert Datenabfluss per fetch an fremde Server.
 */
function buildCsp(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

function withCsp(req: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);

  // Server Actions laufen unter JEDEM Seitenpfad (Header "Next-Action"). Öffentliche Pfade, die
  // z. B. Pangolin ohne SSO durchlässt (/s/*), dürfen deshalb nur lesen – sonst wäre die
  // Login-Action von außen am SSO vorbei erreichbar.
  const isAction = req.headers.has("next-action");
  const readOnlyPublic = isPublic && pathname !== "/login" && pathname !== "/api/share/open";
  if (readOnlyPublic && (isAction || !["GET", "HEAD"].includes(req.method))) {
    return new NextResponse(null, { status: 403 });
  }
  if (pathname === "/api/share/open" && (isAction || req.method !== "POST")) {
    return new NextResponse(null, { status: 405 });
  }

  if (!session && !isPublic) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname !== "/" ? `?next=${encodeURIComponent(pathname + search)}` : "";
    return NextResponse.redirect(url);
  }
  // Kein Redirect /login → / hier: Das JWT kann gültig, die Sitzung serverseitig aber widerrufen sein
  // (z. B. nach Neustart). Die Login-Seite prüft das selbst – sonst entstünde eine Redirect-Schleife.
  return withCsp(req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
