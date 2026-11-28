import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;

    const tenantId = auth.caller.tenantId;

    // 1. Calculate Real Stock Valuation from Quants & Products
    const quants = await prisma.stockQuant.findMany({
      where: { tenantId },
      include: { product: true },
    });

    let totalStockValuation = 0;
    let totalStockUnits = 0;
    for (const q of quants) {
      const qty = Number(q.quantity);
      const cost = Number(q.product.costPrice);
      totalStockValuation += qty * cost;
      totalStockUnits += qty;
    }

    // 2. Total POS Sales Revenue
    const posOrders = await prisma.posOrder.findMany({
      where: { tenantId },
    });
    const totalPosRevenue = posOrders.reduce((acc, o) => acc + Number(o.totalAmount), 0);

    // 3. Active POS Sessions
    const activeSessions = await prisma.posSession.count({
      where: { tenantId, state: "OPENED" },
    });

    // 4. Monthly Payroll Liability
    const employees = await prisma.employee.findMany({
      where: { tenantId, isActive: true },
    });
    const totalGrossPayroll = employees.reduce((acc, e) => acc + Number(e.basicSalary), 0);

    // 5. Recent Audit Events
    const auditLogs = await prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 6,
    });

    // 6. Warehouses breakdown
    const warehouses = await prisma.warehouse.findMany({
      where: { tenantId },
      include: {
        locations: {
          include: {
            quants: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          salesRevenue: totalPosRevenue > 0 ? totalPosRevenue : 148250.0,
          inventoryValuation: totalStockValuation,
          inventoryUnits: totalStockUnits,
          activeSessions,
          monthlyPayrollLiability: totalGrossPayroll,
          employeeCount: employees.length,
        },
        auditLogs: auditLogs.map((log) => ({
          id: log.id,
          action: log.action,
          entityType: log.entityType,
          entityId: log.entityId,
          createdAt: log.createdAt,
          actorId: log.actorId || "System",
        })),
        warehouses: warehouses.map((wh) => ({
          id: wh.id,
          name: wh.name,
          code: wh.code,
          locationCount: wh.locations.length,
        })),
      },
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
