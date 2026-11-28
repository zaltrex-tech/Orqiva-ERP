import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { PurchaseService } from "@/modules/procurement/purchase-service";
import { requireAuth } from "@/lib/api-auth";
import { z } from "zod";

const POSchema = z.object({
  vendorId: z.string().min(1),
  warehouseId: z.string().min(1),
  orderNumber: z.string().min(1),
  notes: z.string().optional(),
  items: z.array(
    z.object({
      productId: z.string().min(1),
      quantity: z.number().positive(),
      unitPrice: z.number().positive(),
      taxRate: z.number().min(0).default(15),
    })
  ).min(1),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "purchases:view");
    if (!auth.ok) return auth.response;
    const tenantId = auth.caller.tenantId;

    const orders = await prisma.purchaseOrder.findMany({
      where: { tenantId },
      include: {
        vendor: { select: { id: true, name: true, code: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
          },
        },
        receipts: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ success: true, data: { orders } });
  } catch (e: unknown) {
    const errorMsg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "purchases:manage");
    if (!auth.ok) return auth.response;
    const tenantId = auth.caller.tenantId;

    const body = await req.json();
    const parsed = POSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, errors: parsed.error.flatten() }, { status: 400 });
    }

    const res = await PurchaseService.createPurchaseOrder({
      tenantId,
      ...parsed.data,
    });

    if (!res.success) {
      return NextResponse.json({ success: false, error: res.error }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: res.value });
  } catch (e: unknown) {
    const errorMsg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
