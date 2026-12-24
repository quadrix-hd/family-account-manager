import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session-token";

/**
 * First line of defence: without a valid session only /login and /api/health are reachable.
 * (Pages, Server Actions and API routes additionally check themselves – defence in depth.)
 */
const PUBLIC = ["/login", "/api/health", "/s", "/api/share/open"];

/**
 * CSP with a per-request nonce: only scripts with this nonce (and those they load) run.
 * Injected inline scripts are blocked. 'wasm-unsafe-eval' is needed by Argon2 (WebAssembly),
 * connect-src 'self' prevents data exfiltration via fetch to foreign servers.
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

  // Server Actions run under EVERY page path (header "Next-Action"). Public paths that e.g.
  // Pangolin lets through without SSO (/s/*) may therefore only read – otherwise the
  // login action would be reachable from outside, bypassing SSO.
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
  // No redirect /login → / here: the JWT can be valid while the session is revoked server-side
  // (e.g. after a restart). The login page checks this itself – otherwise a redirect loop would occur.
  return withCsp(req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
