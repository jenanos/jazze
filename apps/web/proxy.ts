import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/login/verify", "/api/auth"];

// MCP clients authenticate with a bearer token and never have an Auth.js
// cookie, so these paths must reach their route handlers. "Public" here only
// means the proxy lets the request through — every one of these routes runs
// its own full authentication.
//
// The trailing slash on "/api/oauth/" matters: `startsWith` would otherwise
// also match an unrelated path such as "/api/oauthfoo".
const MCP_PUBLIC_PATHS = ["/api/oauth/", "/.well-known/"];

// Upload links authenticate with the token in the path (ADR 0004), so that
// Claude Code or an assistant's sandbox can upload with curl and no cookie.
const TOKEN_PUBLIC_PATHS = ["/api/upload-links/"];
const EXACT_PUBLIC_PATHS = ["/api/mcp"];

// The PWA shell. Browsers fetch the manifest without cookies, and the service
// worker script and its offline page must load even when the session has run
// out, so these are served to everyone. None of them hold user data.
const PWA_PUBLIC_PATHS = ["/manifest.webmanifest", "/sw.js", "/offline.html"];

export function isPublicPathname(pathname: string) {
  return (
    EXACT_PUBLIC_PATHS.includes(pathname) ||
    PWA_PUBLIC_PATHS.includes(pathname) ||
    PUBLIC_PATHS.some((path) => pathname.startsWith(path)) ||
    MCP_PUBLIC_PATHS.some((path) => pathname.startsWith(path)) ||
    TOKEN_PUBLIC_PATHS.some((path) => pathname.startsWith(path))
  );
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isPublicPathname(pathname)) return NextResponse.next();

  // Only check for session cookie presence here (edge-compatible).
  // Full session validation + role checks happen server-side via auth().
  const hasSession =
    req.cookies.has("authjs.session-token") ||
    req.cookies.has("__Secure-authjs.session-token");

  if (!hasSession) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.webp$|.*\\.png$|.*\\.jpg$|.*\\.svg$).*)",
  ],
};
