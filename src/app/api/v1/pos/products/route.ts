import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "pos:process_sale");
    if (!auth.ok) return auth.response;

    const tenantId = auth.caller.tenantId;

    // Fetch active POS session
    const session = await prisma.posSession.findFirst({
      where: { tenantId, state: "OPENED" },
      include: { cashier: true },
    });

    // Fetch default stock location
    const defaultStockLoc = await prisma.location.findFirst({
      where: { tenantId, type: "INTERNAL" },
    });

    // Fetch default customer location
    const defaultCustLoc = await prisma.location.findFirst({
      where: { tenantId, type: "CUSTOMER" },
    });

    // Fetch products with their stock quants in the branch
    const products = await prisma.product.findMany({
      where: { tenantId, isActive: true },
      include: {
        category: true,
        quants: {
          where: { locationId: defaultStockLoc?.id },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      success: true,
      data: {
        session: session
          ? {
              id: session.id,
              sessionNumber: session.sessionNumber,
              cashierId: session.cashierId,
              cashierName: session.cashier.fullName,
              openingBalance: Number(session.openingBalance),
              totalSales: Number(session.totalSales),
            }
          : null,
        locations: {
          stockLocationId: defaultStockLoc?.id || "",
          customerLocationId: defaultCustLoc?.id || "",
        },
        products: products.map((p) => {
          const quant = p.quants[0];
          const onHand = quant ? Number(quant.quantity) - Number(quant.reservedQuantity) : 0;
          return {
            id: p.id,
            sku: p.sku,
            name: p.name,
            category: p.category.name,
            price: Number(p.sellingPrice),
            costPrice: Number(p.costPrice),
            taxRate: Number(p.taxRate),
            stockAvailable: onHand,
          };
        }),
      },
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
