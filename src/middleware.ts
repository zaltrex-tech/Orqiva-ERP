import { NextRequest, NextResponse } from "next/server";
import { decideAccess } from "@/lib/access-policy";
import { AUTH_COOKIE, tokenFromAuthorizationHeader } from "@/lib/auth-cookie";
import { verifyTokenEdge } from "@/lib/jwt-edge";

/**
 * Closes the whole app by default. Pages redirect to /login, API calls get 401.
 * Only /api/v1/auth/login, /api/v1/health and /login itself are public.
 *
 * This is the outer layer: route handlers still call requireAuth() and check the
 * user against the database, so a request that slips past the middleware (for
 * example a deactivated account holding a still-valid token) is still refused.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const token =
    tokenFromAuthorizationHeader(req.headers.get("authorization")) ??
    req.cookies.get(AUTH_COOKIE)?.value ??
    null;

  const payload = token ? await verifyTokenEdge(token) : null;
  const decision = decideAccess(pathname, Boolean(payload));

  if (decision === "allow") {
    return NextResponse.next();
  }

  if (decision === "unauthorized") {
    return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff|woff2|ttf|otf)$).*)",
  ],
};
