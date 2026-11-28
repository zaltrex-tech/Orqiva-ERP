/**
 * Edge-safe HS256 verification (Web Crypto only) for the middleware.
 *
 * The middleware runs before any route handler and cannot use `jsonwebtoken`
 * or Prisma, so it does a signature + expiry check here. Route handlers then
 * re-check the user against the database via `requireAuth`, which stays the
 * authoritative gate; this layer exists so unauthenticated traffic never even
 * reaches a handler or a page.
 */
export interface EdgeTokenPayload {
  userId: string;
  tenantId: string;
  email?: string;
  role: string;
  exp?: number;
  iat?: number;
}

const MIN_SECRET_LENGTH = 32;

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJson(segment: string): Record<string, unknown> | null {
  try {
    const decoded = new TextDecoder().decode(base64UrlToBytes(segment));
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function isEdgeAuthConfigured(secret: string | undefined | null): boolean {
  return typeof secret === "string" && secret.trim().length >= MIN_SECRET_LENGTH;
}

export async function verifyTokenEdge(
  token: string,
  secret: string | undefined | null = process.env.JWT_SECRET
): Promise<EdgeTokenPayload | null> {
  if (!isEdgeAuthConfigured(secret)) return null;
  if (!token || token.split(".").length !== 3) return null;

  const [headerSegment, payloadSegment, signatureSegment] = token.split(".");

  const header = decodeJson(headerSegment);
  if (!header || header.alg !== "HS256") return null;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(secret).trim()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    base64UrlToBytes(signatureSegment) as unknown as BufferSource,
    new TextEncoder().encode(`${headerSegment}.${payloadSegment}`) as unknown as BufferSource
  );
  if (!valid) return null;

  const payload = decodeJson(payloadSegment);
  if (!payload) return null;
  if (typeof payload.userId !== "string" || typeof payload.tenantId !== "string") return null;
  if (typeof payload.role !== "string") return null;
  if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) return null;

  return payload as unknown as EdgeTokenPayload;
}
