import { NextRequest, NextResponse } from "next/server";
import { UserStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isAuthConfigured, verifyToken, TokenPayload } from "@/lib/auth";
import { AUTH_COOKIE, tokenFromAuthorizationHeader } from "@/lib/auth-cookie";
import { hasPermission, Permission, UserRole } from "@/modules/auth/rbac";

export { AUTH_COOKIE };

export interface AuthenticatedCaller {
  userId: string;
  tenantId: string;
  email: string;
  role: UserRole;
}

export type AuthOutcome =
  | { ok: true; caller: AuthenticatedCaller }
  | { ok: false; response: NextResponse };

export function unauthorized(message = "Authentication required"): AuthOutcome {
  return {
    ok: false,
    response: NextResponse.json({ success: false, error: message }, { status: 401 }),
  };
}

export function forbidden(
  message = "Access denied. Your role does not allow this action."
): AuthOutcome {
  return {
    ok: false,
    response: NextResponse.json({ success: false, error: message }, { status: 403 }),
  };
}

/** Bearer header first (API clients), then the httpOnly session cookie (browser). */
export function extractToken(req: NextRequest): string | null {
  const fromHeader = tokenFromAuthorizationHeader(req.headers.get("authorization"));
  if (fromHeader) return fromHeader;
  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  return cookie && cookie.trim().length > 0 ? cookie.trim() : null;
}

/**
 * Authoritative per-request authorization:
 *  1. A signed, unexpired token must be present.
 *  2. The user behind it must still exist, be ACTIVE, and belong to the tenant
 *     named in the token (a deactivated or moved account loses access at once,
 *     instead of keeping it until the token expires).
 *  3. The caller's role, re-read from the database, must hold `permission`.
 *
 * The returned caller is the only trusted source of tenantId and userId; route
 * handlers must never take those from the request body or query string.
 */
export async function requireAuth(
  req: NextRequest,
  permission?: Permission
): Promise<AuthOutcome> {
  if (!isAuthConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error:
            "Server authentication is not configured. Set JWT_SECRET (min 32 characters) before starting Orqiva.",
        },
        { status: 503 }
      ),
    };
  }

  const token = extractToken(req);
  if (!token) return unauthorized();

  const payload = verifyToken(token);
  if (!payload) return unauthorized("Invalid or expired session");

  const user = await prisma.user
    .findUnique({
      where: { id: payload.userId },
      select: { id: true, tenantId: true, email: true, role: true, status: true },
    })
    .catch(() => null);

  if (!user || user.status !== UserStatus.ACTIVE || user.tenantId !== payload.tenantId) {
    return unauthorized("Invalid or expired session");
  }

  const caller: AuthenticatedCaller = {
    userId: user.id,
    tenantId: user.tenantId,
    email: user.email,
    role: user.role as UserRole,
  };

  if (permission && !hasPermission(caller.role, permission)) {
    return forbidden();
  }

  return { ok: true, caller };
}

/** Second permission gate for handlers that dispatch several actions. */
export function requirePermission(
  caller: AuthenticatedCaller,
  permission: Permission
): AuthOutcome {
  if (!hasPermission(caller.role, permission)) return forbidden();
  return { ok: true, caller };
}
