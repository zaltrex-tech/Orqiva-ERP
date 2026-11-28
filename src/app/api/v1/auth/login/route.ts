import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAuthConfigured, signToken } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit";
import { AuditAction, UserStatus } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { z } from "zod";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * Simple in-process throttle. It is intentionally not a full account-lockout
 * system (that needs Redis in a multi-instance deployment), but it stops the
 * trivial "try 10,000 passwords in a loop" attack against a single process.
 */
const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const attemptLog = new Map<string, { count: number; firstAt: number }>();

/** Valid bcrypt hash used to keep unknown-account timing identical to a real check. */
const DUMMY_HASH = bcrypt.hashSync("orqiva-timing-equalizer", 10);

function throttleKey(req: NextRequest, email: string): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || req.headers.get("x-real-ip") || "unknown-ip";
  return `${ip}:${email.toLowerCase()}`;
}

function isThrottled(key: string): boolean {
  const entry = attemptLog.get(key);
  if (!entry) return false;
  if (Date.now() - entry.firstAt > ATTEMPT_WINDOW_MS) {
    attemptLog.delete(key);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function noteFailure(key: string): void {
  if (attemptLog.size > 5000) {
    const cutoff = Date.now() - ATTEMPT_WINDOW_MS;
    for (const [k, v] of attemptLog) {
      if (v.firstAt < cutoff) attemptLog.delete(k);
    }
  }
  const entry = attemptLog.get(key);
  if (!entry || Date.now() - entry.firstAt > ATTEMPT_WINDOW_MS) {
    attemptLog.set(key, { count: 1, firstAt: Date.now() });
    return;
  }
  entry.count += 1;
}

export async function POST(req: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Server authentication is not configured. Set JWT_SECRET (min 32 characters) before starting Orqiva.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, errors: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const key = throttleKey(req, email);

    if (isThrottled(key)) {
      return NextResponse.json(
        { success: false, error: "Too many failed attempts. Try again in a few minutes." },
        { status: 429 }
      );
    }

    // Single-tenant installs resolve the default tenant; multi-tenant routing is
    // a separate concern from authentication and does not widen access here.
    const tenant = await prisma.tenant.findUnique({
      where: { code: "ORQ-MAIN" },
    });

    if (!tenant) {
      return NextResponse.json(
        { success: false, error: "Enterprise tenant not initialized" },
        { status: 404 }
      );
    }

    const user = await prisma.user.findUnique({
      where: {
        tenantId_email: {
          tenantId: tenant.id,
          email,
        },
      },
    });

    // Always run a hash comparison so a missing user and a wrong password take
    // the same time and return the same message.
    const hashToCompare = user?.passwordHash ?? DUMMY_HASH;
    const passwordMatches = await bcrypt.compare(password, hashToCompare);

    if (!user || !passwordMatches) {
      noteFailure(key);
      await recordAuditEvent({
        tenantId: tenant.id,
        actorId: user?.id,
        action: AuditAction.SECURITY_FAILED_AUTH,
        entityType: "User",
        entityId: user?.id ?? email,
        metadata: { email, reason: user ? "BAD_PASSWORD" : "UNKNOWN_ACCOUNT" },
      });
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401 }
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      await recordAuditEvent({
        tenantId: tenant.id,
        actorId: user.id,
        action: AuditAction.SECURITY_FAILED_AUTH,
        entityType: "User",
        entityId: user.id,
        metadata: { email, reason: `ACCOUNT_${user.status}` },
      });
      return NextResponse.json(
        { success: false, error: "This account is not active. Contact your administrator." },
        { status: 403 }
      );
    }

    attemptLog.delete(key);

    const token = signToken({
      userId: user.id,
      tenantId: user.tenantId,
      email: user.email,
      role: user.role,
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await recordAuditEvent({
      tenantId: tenant.id,
      actorId: user.id,
      action: AuditAction.SECURITY_LOGIN,
      entityType: "User",
      entityId: user.id,
      metadata: { email, role: user.role },
    });

    const response = NextResponse.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
        },
        token,
      },
      message: "Authentication successful",
    });

    // Set secure auth cookie
    response.cookies.set("orqiva_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 8, // 8 hours
      path: "/",
    });

    return response;
  } catch (error: unknown) {
    // Never echo internal errors back to an unauthenticated caller.
    console.error("[AUTH] Login failed unexpectedly:", error);
    return NextResponse.json(
      { success: false, error: "Authentication failed. Please try again." },
      { status: 500 }
    );
  }
}
