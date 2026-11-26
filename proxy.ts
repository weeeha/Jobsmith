import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// The hosted pages answer without a session too. Each one is a 404 unless its
// feature is on (lib/hosted/features.ts), so listing them here opens nothing
// on a self-hosted copy.
const PUBLIC_PATHS = [
  "/login",
  "/setup",
  "/signup",
  "/verify-email",
  "/reset-password",
  "/privacy",
  "/terms",
  "/pricing",
];

// A segment match, not pathname.startsWith("/api/auth"): that would also
// treat an unrelated route like "/api/authors" as public.
function isAuthApiPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isPublic = PUBLIC_PATHS.includes(pathname) || isAuthApiPath(pathname);
  if (isPublic) {
    return NextResponse.next();
  }

  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    // Carries the query string too, so a return trip after login lands back
    // on the same filtered/paginated/etc. view, not just the same path.
    loginUrl.searchParams.set("from", pathname + search);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // A cycle that ships a route which must answer without a session adds its
  // matcher exclusion or PUBLIC_PATHS entry and a row in
  // tests/fixtures/no-session-routes.json in the same milestone.
  //
  // api/bridge/ is excluded here, in the matcher, rather than with an early
  // return inside proxy() above: when the proxy runs at all, Next buffers
  // the request body before the route handler ever sees it (capped by
  // proxyClientMaxBodySize, 10 MB by default, silently truncated beyond
  // that), which would corrupt a CLI push long before readJsonCapped gets a
  // chance to enforce its own 4 MB limit correctly. Excluding the path from
  // the matcher means the proxy never runs on it at all, so no buffering
  // and no cookie-based redirect ever happens to a bearer-only request.
  //
  // api/jobs/tick is excluded too: the scheduler calls it with a bearer secret
  // and no cookie, and the route's own check is its only guard.
  //
  // api/billing/webhook is excluded for the same reason as the bridge: the
  // provider signs the exact raw body, which the proxy would buffer, and the
  // provider sends no cookie. The handler's own signature check is its only guard.
  //
  // api/telegram/webhook and api/notify/unsubscribe are excluded the same way: Telegram posts with a
  // secret header and a mail client posts one-click unsubscribe, neither with a cookie, and each route
  // checks its own secret or signed token first.
  //
  // manifest.webmanifest, sw.js, icons/ and offline are excluded for a
  // different reason: a browser fetches the manifest, the worker script and
  // the icons without the session cookie, and the worker's offline fallback
  // page must answer on its own, so a redirect to /login would break install
  // and offline. The `$` anchors keep near-miss paths such as /swx.js or
  // /offline-notes behind the proxy.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/bridge/|manifest\\.webmanifest$|sw\\.js$|icons/|icon\\.svg$|apple-icon\\.png$|offline$|api/health(?:/|$)|api/jobs/tick(?:/|$)|api/billing/webhook(?:/|$)|api/telegram/webhook(?:/|$)|api/notify/unsubscribe(?:/|$)).*)",
  ],
};
