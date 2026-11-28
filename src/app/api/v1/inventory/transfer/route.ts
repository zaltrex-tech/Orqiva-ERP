import { NextRequest, NextResponse } from "next/server";
import { StockService } from "@/modules/inventory/stock-service";
import { requireAuth } from "@/lib/api-auth";
import { z } from "zod";

const TransferSchema = z.object({
  reference: z.string(),
  sourceLocationId: z.string(),
  destLocationId: z.string(),
  items: z.array(
    z.object({
      productId: z.string(),
      quantity: z.number().positive(),
    })
  ),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "inventory:create_move");
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const parsed = TransferSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, errors: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { reference, sourceLocationId, destLocationId, items } = parsed.data;

    const result = await StockService.transferStock({
      tenantId: auth.caller.tenantId,
      actorId: auth.caller.userId,
      reference,
      sourceLocationId,
      destLocationId,
      items,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result.value,
      message: "Stock transfer verified and committed under row lock.",
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errorMsg },
      { status: 500 }
    );
  }
}
