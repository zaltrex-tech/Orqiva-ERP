import { describe, it, expect } from "vitest";
import { decideAccess, isApiPath, isPublicApiPath, isPublicPagePath } from "@/lib/access-policy";

describe("middleware access policy", () => {
  it("lets the login page and the public API through", () => {
    expect(decideAccess("/login", false)).toBe("allow");
    expect(decideAccess("/api/v1/auth/login", false)).toBe("allow");
    expect(decideAccess("/api/v1/auth/logout", false)).toBe("allow");
    expect(decideAccess("/api/v1/health", false)).toBe("allow");
  });

  it("redirects an anonymous page visit to /login", () => {
    expect(decideAccess("/", false)).toBe("redirect-login");
    expect(decideAccess("/admin/users", false)).toBe("redirect-login");
    expect(decideAccess("/pos", false)).toBe("redirect-login");
  });

  it("answers 401 for an anonymous API call", () => {
    expect(decideAccess("/api/v1/pos/products", false)).toBe("unauthorized");
    expect(decideAccess("/api/v1/admin/users", false)).toBe("unauthorized");
    expect(decideAccess("/api/v1/inventory/transfers", false)).toBe("unauthorized");
  });

  it("allows everything with a valid session", () => {
    expect(decideAccess("/", true)).toBe("allow");
    expect(decideAccess("/admin/users", true)).toBe("allow");
    expect(decideAccess("/api/v1/admin/users", true)).toBe("allow");
  });

  it("does not treat a lookalike path as public", () => {
    expect(decideAccess("/api/v1/auth/login-as-someone", false)).toBe("unauthorized");
    expect(decideAccess("/login/help", false)).toBe("allow"); // nested page under /login is public by prefix
    expect(isPublicApiPath("/api/v1/auth/login")).toBe(true);
    expect(isPublicApiPath("/api/v1/auth/loginX")).toBe(false);
    expect(isPublicPagePath("/login")).toBe(true);
    expect(isApiPath("/api/v1/anything")).toBe(true);
    expect(isApiPath("/dashboard")).toBe(false);
  });
});
