/**
 * Shared auth constants. Kept dependency-free so the Edge middleware can import
 * it without pulling in Prisma or jsonwebtoken.
 */
export const AUTH_COOKIE = "orqiva_token";

/** Pulls a bearer token out of an Authorization header value, if present. */
export function tokenFromAuthorizationHeader(header: string | null | undefined): string | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (!/^bearer\s+/i.test(trimmed)) return null;
  const token = trimmed.replace(/^bearer\s+/i, "").trim();
  return token.length > 0 ? token : null;
}
