import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";

const db = vi.hoisted(() => ({
  users: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return db.users.find((u) => u.id === where.id) ?? null;
      }),
    },
  },
}));

import { requireAuth, extractToken, forbidden, unauthorized } from "@/lib/api-auth";
import { signToken, verifyToken, getJwtSecret, isAuthConfigured, AuthConfigurationError } from "@/lib/auth";

const TEST_SECRET = "unit-test-secret-value-that-is-long-enough-1234";
const LEGACY_DEFAULT = "orqiva-enterprise-super-secret-key-change-in-production-min-32-chars";

function request(headers: Record<string, string> = {}, cookie?: string): NextRequest {
  const req = new NextRequest("http://localhost:3000/api/v1/pos/products", { headers });
  if (cookie) {
    // NextRequest cookie jar is read-only after construction, so build it from the header.
    return new NextRequest("http://localhost:3000/api/v1/pos/products", {
      headers: { ...headers, cookie },
    });
  }
  return req;
}

function activeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-cashier",
    tenantId: "tenant-1",
    email: "cashier@orqiva.io",
    role: "CASHIER",
    status: "ACTIVE",
    ...overrides,
  };
}

beforeAll(() => {
  process.env.JWT_SECRET = TEST_SECRET;
});

beforeEach(() => {
  db.users = [activeUser()];
});

describe("JWT secret handling", () => {
  it("uses the configured secret", () => {
    expect(getJwtSecret()).toBe(TEST_SECRET);
    expect(isAuthConfigured()).toBe(true);
  });

  it("refuses to sign or verify without a secret instead of falling back", () => {
    const saved = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      expect(isAuthConfigured()).toBe(false);
      expect(() => signToken({ userId: "u", tenantId: "t", email: "e", role: "CASHIER" as never })).toThrow(
        AuthConfigurationError
      );
      expect(verifyToken("anything.anything.anything")).toBeNull();
    } finally {
      process.env.JWT_SECRET = saved;
    }
  });

  it("refuses a secret shorter than 32 characters", () => {
    const saved = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "too-short";
    try {
      expect(isAuthConfigured()).toBe(false);
    } finally {
      process.env.JWT_SECRET = saved;
    }
  });

  it("rejects a token signed with the old hardcoded repository secret", () => {
    const forged = jwt.sign(
      { userId: "user-cashier", tenantId: "tenant-1", email: "x@y.z", role: "SUPER_ADMIN" },
      LEGACY_DEFAULT,
      { expiresIn: "8h", algorithm: "HS256" }
    );
    expect(verifyToken(forged)).toBeNull();
  });

  it("rejects unsigned (alg: none) tokens", () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ userId: "user-cashier", tenantId: "tenant-1", role: "SUPER_ADMIN" })
    ).toString("base64url");
    expect(verifyToken(`${header}.${payload}.`)).toBeNull();
  });

  it("accepts a token it signed and keeps the payload", () => {
    const token = signToken({
      userId: "user-cashier",
      tenantId: "tenant-1",
      email: "cashier@orqiva.io",
      role: "CASHIER" as never,
    });
    const payload = verifyToken(token);
    expect(payload?.userId).toBe("user-cashier");
    expect(payload?.role).toBe("CASHIER");
  });
});

describe("extractToken", () => {
  it("prefers the bearer header", () => {
    expect(extractToken(request({ authorization: "Bearer abc.def.ghi" }))).toBe("abc.def.ghi");
  });

  it("falls back to the session cookie", () => {
    expect(extractToken(request({}, "orqiva_token=cookie.token.value"))).toBe("cookie.token.value");
  });

  it("returns null when neither is present", () => {
    expect(extractToken(request())).toBeNull();
  });

  it("ignores a non-bearer authorization scheme", () => {
    expect(extractToken(request({ authorization: "Basic dXNlcjpwYXNz" }))).toBeNull();
  });
});

describe("requireAuth", () => {
  it("rejects a request with no token", async () => {
    const result = await requireAuth(request());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("rejects an invalid token", async () => {
    const result = await requireAuth(request({ authorization: "Bearer not-a-jwt" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("rejects a valid token whose user was deleted", async () => {
    db.users = [];
    const token = signToken({
      userId: "user-cashier",
      tenantId: "tenant-1",
      email: "cashier@orqiva.io",
      role: "CASHIER" as never,
    });
    const result = await requireAuth(request({ authorization: `Bearer ${token}` }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("rejects a valid token for a deactivated account", async () => {
    db.users = [activeUser({ status: "DEACTIVATED" })];
    const token = signToken({
      userId: "user-cashier",
      tenantId: "tenant-1",
      email: "cashier@orqiva.io",
      role: "CASHIER" as never,
    });
    const result = await requireAuth(request({ authorization: `Bearer ${token}` }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("rejects a token whose tenant does not match the stored user", async () => {
    const token = signToken({
      userId: "user-cashier",
      tenantId: "tenant-OTHER",
      email: "cashier@orqiva.io",
      role: "CASHIER" as never,
    });
    const result = await requireAuth(request({ authorization: `Bearer ${token}` }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("uses the database role, so a stale higher role in the token grants nothing", async () => {
    db.users = [activeUser({ role: "CASHIER" })];
    const token = signToken({
      userId: "user-cashier",
      tenantId: "tenant-1",
      email: "cashier@orqiva.io",
      role: "SUPER_ADMIN" as never,
    });
    const result = await requireAuth(request({ authorization: `Bearer ${token}` }), "admin:manage_users");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows a caller whose role holds the permission and returns server-owned identity", async () => {
    db.users = [activeUser({ role: "INVENTORY_MANAGER", tenantId: "tenant-42" })];
    const token = signToken({
      userId: "user-cashier",
      tenantId: "tenant-42",
      email: "inventory@orqiva.io",
      role: "INVENTORY_MANAGER" as never,
    });
    const result = await requireAuth(request({ authorization: `Bearer ${token}` }), "inventory:adjust_stock");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.caller.tenantId).toBe("tenant-42");
      expect(result.caller.userId).toBe("user-cashier");
      expect(result.caller.role).toBe("INVENTORY_MANAGER");
    }
  });
});

describe("response helpers", () => {
  it("builds a 401 and a 403", () => {
    const un = unauthorized();
    const fo = forbidden();
    expect(un.ok).toBe(false);
    expect(fo.ok).toBe(false);
    if (!un.ok) expect(un.response.status).toBe(401);
    if (!fo.ok) expect(fo.response.status).toBe(403);
  });
});
