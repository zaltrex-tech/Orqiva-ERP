import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import { verifyTokenEdge, isEdgeAuthConfigured } from "@/lib/jwt-edge";

const SECRET = "edge-test-secret-value-that-is-long-enough-999";
const LEGACY_DEFAULT = "orqiva-enterprise-super-secret-key-change-in-production-min-32-chars";

function sign(payload: Record<string, unknown>, secret = SECRET, options: jwt.SignOptions = {}) {
  return jwt.sign(payload, secret, { expiresIn: "8h", algorithm: "HS256", ...options });
}

const basePayload = { userId: "user-1", tenantId: "tenant-1", email: "a@b.c", role: "CASHIER" };

describe("edge token verification (middleware)", () => {
  it("accepts a token signed with the configured secret", async () => {
    const payload = await verifyTokenEdge(sign(basePayload), SECRET);
    expect(payload?.userId).toBe("user-1");
    expect(payload?.tenantId).toBe("tenant-1");
    expect(payload?.role).toBe("CASHIER");
  });

  it("rejects the old hardcoded repository secret", async () => {
    const token = sign({ ...basePayload, role: "SUPER_ADMIN" }, LEGACY_DEFAULT);
    expect(await verifyTokenEdge(token, SECRET)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const token = jwt.sign({ ...basePayload, exp: Math.floor(Date.now() / 1000) - 60 }, SECRET, {
      algorithm: "HS256",
    });
    expect(await verifyTokenEdge(token, SECRET)).toBeNull();
  });

  it("rejects a tampered payload", async () => {
    const [header, , signature] = sign(basePayload).split(".");
    const evilPayload = Buffer.from(
      JSON.stringify({ ...basePayload, role: "SUPER_ADMIN", exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString("base64url");
    expect(await verifyTokenEdge(`${header}.${evilPayload}.${signature}`, SECRET)).toBeNull();
  });

  it("rejects an unsigned alg=none token", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ ...basePayload, exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString("base64url");
    expect(await verifyTokenEdge(`${header}.${payload}.`, SECRET)).toBeNull();
  });

  it("rejects tokens that carry no user or tenant", async () => {
    const token = jwt.sign({ role: "CASHIER" }, SECRET, { expiresIn: "1h", algorithm: "HS256" });
    expect(await verifyTokenEdge(token, SECRET)).toBeNull();
  });

  it("fails closed when the secret is missing or weak", async () => {
    expect(isEdgeAuthConfigured(undefined)).toBe(false);
    expect(isEdgeAuthConfigured("short")).toBe(false);
    expect(await verifyTokenEdge(sign(basePayload), undefined)).toBeNull();
    expect(await verifyTokenEdge(sign(basePayload), "short")).toBeNull();
  });
});
