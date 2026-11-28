/**
 * Pure access policy shared by the middleware and its tests.
 *
 * Everything is closed by default: a request is allowed only when it is one of
 * the few explicitly public paths, or when it carries a valid session.
 */
export const PUBLIC_API_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/logout",
  "/api/v1/health",
] as const;
export const PUBLIC_PAGE_PATHS = ["/login"] as const;

export type AccessDecision = "allow" | "unauthorized" | "redirect-login";

function matchesPrefix(pathname: string, candidate: string): boolean {
  return pathname === candidate || pathname.startsWith(`${candidate}/`);
}

export function isPublicApiPath(pathname: string): boolean {
  return PUBLIC_API_PATHS.some((candidate) => matchesPrefix(pathname, candidate));
}

export function isPublicPagePath(pathname: string): boolean {
  return PUBLIC_PAGE_PATHS.some((candidate) => matchesPrefix(pathname, candidate));
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

export function decideAccess(pathname: string, authenticated: boolean): AccessDecision {
  const api = isApiPath(pathname);
  if (api && isPublicApiPath(pathname)) return "allow";
  if (!api && isPublicPagePath(pathname)) return "allow";
  if (authenticated) return "allow";
  return api ? "unauthorized" : "redirect-login";
}
