import { NextRequest, NextResponse } from "next/server";
import { PurchaseService } from "@/modules/procurement/purchase-service";
import { requireAuth } from "@/lib/api-auth";
import { z } from "zod";

const ReceiveSchema = z.object({
  purchaseOrderId: z.string().min(1),
  locationId: z.string().min(1),
  receiptNumber: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(
    z.object({
      productId: z.string().min(1),
      quantityReceived: z.number().positive(),
      unitCost: z.number().positive(),
    })
  ).min(1),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "purchases:manage");
    if (!auth.ok) return auth.response;
    const tenantId = auth.caller.tenantId;

    const body = await req.json();
    const parsed = ReceiveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, errors: parsed.error.flatten() }, { status: 400 });
    }

    const res = await PurchaseService.receiveGoods({
      tenantId,
      actorId: auth.caller.userId,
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
