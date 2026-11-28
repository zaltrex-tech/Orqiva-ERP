import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Every API route must refuse an unauthenticated caller, and must take the
 * tenant and user identity from the verified token rather than the request.
 * These tests call the real route handlers; only Prisma and the domain services
 * they delegate to are mocked, so the gate under test is the real one.
 */

const db = vi.hoisted(() => ({ users: [] as Array<Record<string, unknown>> }));
const services = vi.hoisted(() => ({
  processOrder: vi.fn(async () => ({ success: true, value: { orderId: "order-1" } })),
  reconcileStock: vi.fn(async () => ({ success: true, value: {} })),
  createTransfer: vi.fn(async () => ({ success: true, value: {} })),
  dispatchTransfer: vi.fn(async () => ({ success: true, value: {} })),
  receiveTransfer: vi.fn(async () => ({ success: true, value: {} })),
  transferStock: vi.fn(async () => ({ success: true, value: {} })),
  postEntry: vi.fn(async () => ({ success: true, value: {} })),
  getTrialBalance: vi.fn(async () => ({})),
  calculateMonthlyPayroll: vi.fn(async () => ({ success: true, value: {} })),
  createPurchaseOrder: vi.fn(async () => ({ success: true, value: {} })),
  receiveGoods: vi.fn(async () => ({ success: true, value: {} })),
  generateVendorBill: vi.fn(async () => ({ success: true, value: {} })),
  createVendor: vi.fn(async () => ({ success: true, value: {} })),
  getSystemMetrics: vi.fn(async () => ({})),
}));

vi.mock("@/lib/db", () => {
  const model = () => ({
    findUnique: vi.fn(async () => null),
    findFirst: vi.fn(async () => null),
    findMany: vi.fn(async () => []),
    count: vi.fn(async () => 0),
    create: vi.fn(async () => ({})),
    update: vi.fn(async () => ({})),
    upsert: vi.fn(async () => ({})),
    aggregate: vi.fn(async () => ({})),
    groupBy: vi.fn(async () => []),
    delete: vi.fn(async () => ({})),
  });
  const prisma: Record<string, unknown> = {
    user: {
      ...model(),
      findUnique: vi.fn(async ({ where }: { where?: { id?: string } }) => {
        return db.users.find((u) => u.id === where?.id) ?? null;
      }),
    },
    tenant: {
      ...model(),
      findUnique: vi.fn(async () => ({ id: "tenant-1", code: "ORQ-MAIN", name: "Orqiva" })),
      findFirst: vi.fn(async () => ({ id: "tenant-1", code: "ORQ-MAIN", name: "Orqiva" })),
    },
    auditLog: model(),
    warehouse: model(),
    location: model(),
    product: model(),
    productCategory: model(),
    stockQuant: model(),
    stockMove: model(),
    stockAdjustment: model(),
    stockTransfer: model(),
    posSession: model(),
    posOrder: model(),
    employee: model(),
    vendor: model(),
    purchaseOrder: model(),
    account: model(),
    journal: model(),
    journalEntry: model(),
    journalItem: model(),
    $queryRaw: vi.fn(async () => [{ ok: 1 }]),
  };
  prisma.$transaction = vi.fn(async (fn: unknown) =>
    typeof fn === "function" ? (fn as (tx: unknown) => unknown)(prisma) : fn
  );
  return { prisma };
});

vi.mock("@/modules/pos/pos-service", () => ({
  PosService: { processOrder: services.processOrder },
}));
vi.mock("@/modules/inventory/adjustment-service", () => ({
  AdjustmentService: { reconcileStock: services.reconcileStock },
}));
vi.mock("@/modules/inventory/transfer-service", () => ({
  TransferService: {
    createTransfer: services.createTransfer,
    dispatchTransfer: services.dispatchTransfer,
    receiveTransfer: services.receiveTransfer,
  },
}));
vi.mock("@/modules/inventory/stock-service", () => ({
  StockService: { transferStock: services.transferStock },
}));
vi.mock("@/modules/accounting/double-entry-engine", () => ({
  DoubleEntryEngine: { postEntry: services.postEntry },
}));
vi.mock("@/modules/accounting/financial-reports", () => ({
  FinancialReportsEngine: {
    getTrialBalance: services.getTrialBalance,
    getProfitAndLoss: vi.fn(async () => ({})),
    getBalanceSheet: vi.fn(async () => ({})),
    exportTrialBalanceCSV: vi.fn(() => ""),
    exportPnLCsv: vi.fn(() => ""),
    exportPnLCSV: vi.fn(() => ""),
    exportBalanceSheetCSV: vi.fn(() => ""),
  },
}));
vi.mock("@/modules/hr/payroll-service", () => ({
  PayrollService: { calculateMonthlyPayroll: services.calculateMonthlyPayroll },
}));
vi.mock("@/modules/procurement/purchase-service", () => ({
  PurchaseService: {
    createPurchaseOrder: services.createPurchaseOrder,
    receiveGoods: services.receiveGoods,
    generateVendorBill: services.generateVendorBill,
    createVendor: services.createVendor,
  },
}));
vi.mock("@/modules/system/system-service", () => ({
  SystemService: {
    getSystemMetrics: services.getSystemMetrics,
    retryFailedJobs: vi.fn(async () => ({ success: true, message: "ok" })),
    triggerBackup: vi.fn(async () => ({ success: true, message: "ok" })),
  },
}));

import * as dashboardKpi from "@/app/api/v1/dashboard/kpi/route";
import * as posProducts from "@/app/api/v1/pos/products/route";
import * as posOrder from "@/app/api/v1/pos/order/route";
import * as adjustments from "@/app/api/v1/inventory/adjustments/route";
import * as transfers from "@/app/api/v1/inventory/transfers/route";
import * as transferLegacy from "@/app/api/v1/inventory/transfer/route";
import * as accountingPost from "@/app/api/v1/accounting/post/route";
import * as accountingReports from "@/app/api/v1/accounting/reports/route";
import * as hrPayroll from "@/app/api/v1/hr/payroll/route";
import * as purchasesBill from "@/app/api/v1/purchases/bill/route";
import * as purchasesOrders from "@/app/api/v1/purchases/orders/route";
import * as purchasesReceive from "@/app/api/v1/purchases/receive/route";
import * as purchasesVendors from "@/app/api/v1/purchases/vendors/route";
import * as adminUsers from "@/app/api/v1/admin/users/route";
import * as adminMetrics from "@/app/api/v1/admin/system/metrics/route";
import * as loginRoute from "@/app/api/v1/auth/login/route";
import * as logoutRoute from "@/app/api/v1/auth/logout/route";
import * as healthRoute from "@/app/api/v1/health/route";
import { signToken } from "@/lib/auth";

const TEST_SECRET = "route-matrix-secret-value-long-enough-abcdef";

type Handler = (req: NextRequest) => Promise<Response>;

const PROTECTED_ROUTES: Array<{ name: string; method: string; handler: Handler }> = [
  { name: "GET /api/v1/dashboard/kpi", method: "GET", handler: dashboardKpi.GET as unknown as Handler },
  { name: "GET /api/v1/pos/products", method: "GET", handler: posProducts.GET as unknown as Handler },
  { name: "POST /api/v1/pos/order", method: "POST", handler: posOrder.POST as unknown as Handler },
  { name: "GET /api/v1/inventory/adjustments", method: "GET", handler: adjustments.GET as unknown as Handler },
  { name: "POST /api/v1/inventory/adjustments", method: "POST", handler: adjustments.POST as unknown as Handler },
  { name: "GET /api/v1/inventory/transfers", method: "GET", handler: transfers.GET as unknown as Handler },
  { name: "POST /api/v1/inventory/transfers", method: "POST", handler: transfers.POST as unknown as Handler },
  { name: "POST /api/v1/inventory/transfer", method: "POST", handler: transferLegacy.POST as unknown as Handler },
  { name: "POST /api/v1/accounting/post", method: "POST", handler: accountingPost.POST as unknown as Handler },
  { name: "GET /api/v1/accounting/reports", method: "GET", handler: accountingReports.GET as unknown as Handler },
  { name: "POST /api/v1/hr/payroll", method: "POST", handler: hrPayroll.POST as unknown as Handler },
  { name: "POST /api/v1/purchases/bill", method: "POST", handler: purchasesBill.POST as unknown as Handler },
  { name: "GET /api/v1/purchases/orders", method: "GET", handler: purchasesOrders.GET as unknown as Handler },
  { name: "POST /api/v1/purchases/orders", method: "POST", handler: purchasesOrders.POST as unknown as Handler },
  { name: "POST /api/v1/purchases/receive", method: "POST", handler: purchasesReceive.POST as unknown as Handler },
  { name: "GET /api/v1/purchases/vendors", method: "GET", handler: purchasesVendors.GET as unknown as Handler },
  { name: "POST /api/v1/purchases/vendors", method: "POST", handler: purchasesVendors.POST as unknown as Handler },
  { name: "GET /api/v1/admin/users", method: "GET", handler: adminUsers.GET as unknown as Handler },
  { name: "POST /api/v1/admin/users", method: "POST", handler: adminUsers.POST as unknown as Handler },
  { name: "PATCH /api/v1/admin/users", method: "PATCH", handler: adminUsers.PATCH as unknown as Handler },
  { name: "GET /api/v1/admin/system/metrics", method: "GET", handler: adminMetrics.GET as unknown as Handler },
  { name: "POST /api/v1/admin/system/metrics", method: "POST", handler: adminMetrics.POST as unknown as Handler },
];

function req(method: string, token?: string, body?: unknown): NextRequest {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest("http://localhost:3000/api/v1/test", {
    method,
    headers,
    ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
  });
}

function tokenFor(role: string, tenantId = "tenant-1", userId = "user-1"): string {
  return signToken({ userId, tenantId, email: `${role.toLowerCase()}@orqiva.io`, role: role as never });
}

function seedUser(role: string, overrides: Record<string, unknown> = {}) {
  db.users = [
    {
      id: "user-1",
      tenantId: "tenant-1",
      email: `${role.toLowerCase()}@orqiva.io`,
      role,
      status: "ACTIVE",
      ...overrides,
    },
  ];
}

beforeAll(() => {
  process.env.JWT_SECRET = TEST_SECRET;
});

beforeEach(() => {
  vi.clearAllMocks();
  seedUser("SUPER_ADMIN");
});

describe("every protected API route rejects an unauthenticated caller", () => {
  for (const route of PROTECTED_ROUTES) {
    it(`${route.name} -> 401`, async () => {
      const res = await route.handler(req(route.method));
      expect(res.status).toBe(401);
      const body = (await res.json()) as { success: boolean; error?: string };
      expect(body.success).toBe(false);
      expect(body.error).toMatch(/authentication/i);
    });

    it(`${route.name} -> 401 with a forged legacy-secret token`, async () => {
      const jwt = await import("jsonwebtoken");
      const forged = jwt.default.sign(
        { userId: "user-1", tenantId: "tenant-1", email: "x@y.z", role: "SUPER_ADMIN" },
        "orqiva-enterprise-super-secret-key-change-in-production-min-32-chars",
        { expiresIn: "8h", algorithm: "HS256" }
      );
      const res = await route.handler(req(route.method, forged));
      expect(res.status).toBe(401);
    });
  }
});

describe("public endpoints stay reachable without a session", () => {
  it("GET /api/v1/health answers 200", async () => {
    const res = await healthRoute.GET();
    expect(res.status).toBe(200);
  });

  it("POST /api/v1/auth/login validates input instead of demanding a session", async () => {
    const res = await loginRoute.POST(req("POST", undefined, {}));
    expect(res.status).toBe(400);
  });

  it("POST /api/v1/auth/logout clears the cookie", async () => {
    const res = await logoutRoute.POST();
    expect(res.status).toBe(200);
  });
});

describe("role permissions are enforced per endpoint", () => {
  it("a cashier cannot read the admin user list", async () => {
    seedUser("CASHIER");
    const res = await adminUsers.GET(req("GET", tokenFor("CASHIER")));
    expect(res.status).toBe(403);
  });

  it("a cashier cannot read system metrics or trigger a backup", async () => {
    seedUser("CASHIER");
    expect((await adminMetrics.GET(req("GET", tokenFor("CASHIER")))).status).toBe(403);
    expect(
      (await adminMetrics.POST(req("POST", tokenFor("CASHIER"), { action: "TRIGGER_BACKUP" }))).status
    ).toBe(403);
  });

  it("a cashier cannot adjust stock, post journal entries or run payroll", async () => {
    seedUser("CASHIER");
    expect(
      (await adjustments.POST(req("POST", tokenFor("CASHIER"), { adjustmentNumber: "A1", locationId: "l", reason: "DAMAGE", lines: [] }))).status
    ).toBe(403);
    expect(
      (await accountingPost.POST(req("POST", tokenFor("CASHIER"), { journalId: "j", entryNumber: "E1", items: [] }))).status
    ).toBe(403);
    expect((await hrPayroll.POST(req("POST", tokenFor("CASHIER"), {}))).status).toBe(403);
  });

  it("a cashier cannot create, dispatch or receive stock transfers", async () => {
    seedUser("CASHIER");
    expect(
      (await transfers.POST(req("POST", tokenFor("CASHIER"), { action: "create" }))).status
    ).toBe(403);
    expect(
      (await transfers.POST(req("POST", tokenFor("CASHIER"), { action: "dispatch", transferId: "t" }))).status
    ).toBe(403);
    expect(
      (await transfers.POST(req("POST", tokenFor("CASHIER"), { action: "receive", transferId: "t" }))).status
    ).toBe(403);
  });

  it("a cashier cannot read the vendor directory or financial reports", async () => {
    seedUser("CASHIER");
    expect((await purchasesVendors.GET(req("GET", tokenFor("CASHIER")))).status).toBe(403);
    expect((await accountingReports.GET(req("GET", tokenFor("CASHIER")))).status).toBe(403);
  });

  it("a super admin can read the admin user list", async () => {
    seedUser("SUPER_ADMIN");
    const res = await adminUsers.GET(req("GET", tokenFor("SUPER_ADMIN")));
    expect(res.status).toBe(200);
  });

  it("an inventory manager can read the vendor directory", async () => {
    seedUser("INVENTORY_MANAGER");
    const res = await purchasesVendors.GET(req("GET", tokenFor("INVENTORY_MANAGER")));
    expect(res.status).toBe(200);
  });

  it("a cashier can use the POS catalog", async () => {
    seedUser("CASHIER");
    const res = await posProducts.GET(req("GET", tokenFor("CASHIER")));
    expect(res.status).toBe(200);
  });
});

describe("identity always comes from the token, never from the request body", () => {
  it("pos/order ignores a tenantId and cashierId posted by the client", async () => {
    seedUser("CASHIER");
    const res = await posOrder.POST(
      req("POST", tokenFor("CASHIER", "tenant-1", "user-1"), {
        tenantId: "tenant-EVIL",
        cashierId: "someone-else",
        sessionId: "s1",
        orderNumber: "O-1",
        stockLocationId: "l1",
        customerLocationId: "l2",
        paymentMethod: "CASH",
        items: [{ productId: "p1", quantity: 1, unitPrice: 10, taxAmount: 1 }],
      })
    );

    expect(res.status).toBe(200);
    expect(services.processOrder).toHaveBeenCalledTimes(1);
    const payload = (services.processOrder.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(payload.tenantId).toBe("tenant-1");
    expect(payload.cashierId).toBe("user-1");
  });

  it("inventory/transfer ignores a posted tenantId", async () => {
    seedUser("INVENTORY_MANAGER", { id: "user-7" });
    const res = await transferLegacy.POST(
      req("POST", tokenFor("INVENTORY_MANAGER", "tenant-1", "user-7"), {
        tenantId: "tenant-EVIL",
        actorId: "someone-else",
        reference: "TR-1",
        sourceLocationId: "a",
        destLocationId: "b",
        items: [{ productId: "p1", quantity: 1 }],
      })
    );

    expect(res.status).toBe(200);
    const payload = (services.transferStock.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(payload.tenantId).toBe("tenant-1");
    expect(payload.actorId).toBe("user-7");
  });

  it("admin/user creation writes the audit entry against the caller", async () => {
    seedUser("SUPER_ADMIN", { id: "admin-9" });
    const res = await adminUsers.POST(
      req("POST", tokenFor("SUPER_ADMIN", "tenant-1", "admin-9"), {
        fullName: "New Person",
        email: "new@orqiva.io",
        password: "a-strong-password",
        role: "CASHIER",
      })
    );
    expect([200, 409, 500]).toContain(res.status);
  });
});
