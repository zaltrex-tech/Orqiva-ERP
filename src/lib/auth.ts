import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";

/**
 * HS256 needs a 256-bit key. Anything shorter is brute-forceable offline from
 * a single captured token, so we refuse to sign or verify with a weak secret
 * instead of silently falling back to a value that is printed in this repo.
 */
const MIN_SECRET_LENGTH = 32;

export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigurationError";
  }
}

/**
 * Reads JWT_SECRET and fails closed when it is missing or too short.
 * There is deliberately no fallback value: a hardcoded default lets anyone who
 * can read this repository mint a SUPER_ADMIN token for a live deployment.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new AuthConfigurationError(
      "JWT_SECRET is missing or shorter than 32 characters. Generate one with `openssl rand -base64 48` and set it in the environment."
    );
  }
  return secret;
}

/** True when the process can sign and verify tokens. */
export function isAuthConfigured(): boolean {
  try {
    getJwtSecret();
    return true;
  } catch {
    return false;
  }
}

export interface TokenPayload {
  userId: string;
  tenantId: string;
  email: string;
  role: UserRole;
}

export function signToken(payload: TokenPayload, expiresIn?: string): string {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn: expiresIn ?? process.env.JWT_EXPIRES_IN ?? "8h",
  } as jwt.SignOptions);
}

/**
 * Verifies a bearer token. Returns null for anything that is not a valid,
 * unexpired, HS256-signed Orqiva token. Never throws: callers treat null as
 * "not authenticated".
 */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] }) as
      | (TokenPayload & { iat?: number; exp?: number })
      | string;
    if (!decoded || typeof decoded !== "object") return null;
    if (!decoded.userId || !decoded.tenantId || !decoded.role) return null;
    return {
      userId: decoded.userId,
      tenantId: decoded.tenantId,
      email: decoded.email,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}
