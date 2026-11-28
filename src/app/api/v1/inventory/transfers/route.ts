import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { TransferService } from "@/modules/inventory/transfer-service";
import { requireAuth, requirePermission } from "@/lib/api-auth";
import { z } from "zod";

const CreateTransferSchema = z.object({
  action: z.literal("create").default("create"),
  transferNumber: z.string().min(1),
  sourceLocationId: z.string().min(1),
  destLocationId: z.string().min(1),
  notes: z.string().optional(),
  items: z.array(
    z.object({
      productId: z.string().min(1),
      quantity: z.number().positive(),
    })
  ).min(1),
});

const DispatchTransferSchema = z.object({
  action: z.literal("dispatch"),
  transferId: z.string().min(1),
});

const ReceiveTransferSchema = z.object({
  action: z.literal("receive"),
  transferId: z.string().min(1),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "inventory:view");
    if (!auth.ok) return auth.response;
    const tenantId = auth.caller.tenantId;

    const [transfers, locations, products] = await Promise.all([
      prisma.stockTransfer.findMany({
        where: { tenantId },
        include: {
          sourceLocation: { select: { id: true, name: true, type: true } },
          destLocation: { select: { id: true, name: true, type: true } },
          lines: {
            include: {
              product: { select: { id: true, name: true, sku: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.location.findMany({
        where: { tenantId, type: "INTERNAL" },
        select: { id: true, name: true, type: true },
      }),
      prisma.product.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, sku: true, costPrice: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        transfers,
        locations,
        products,
      },
    });
  } catch (e: unknown) {
    const errorMsg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const tenantId = auth.caller.tenantId;

    const body = await req.json();
    const action = body.action || "create";

    if (action === "create") {
      const allowed = requirePermission(auth.caller, "inventory:create_move");
      if (!allowed.ok) return allowed.response;

      const parsed = CreateTransferSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ success: false, errors: parsed.error.flatten() }, { status: 400 });
      }

      const res = await TransferService.createTransfer({
        tenantId,
        actorId: auth.caller.userId,
        ...parsed.data,
      });

      if (!res.success) {
        return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      }

      return NextResponse.json({ success: true, data: res.value });
    }

    if (action === "dispatch") {
      const allowed = requirePermission(auth.caller, "inventory:validate_move");
      if (!allowed.ok) return allowed.response;

      const parsed = DispatchTransferSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ success: false, errors: parsed.error.flatten() }, { status: 400 });
      }

      const res = await TransferService.dispatchTransfer({
        tenantId,
        actorId: auth.caller.userId,
        transferId: parsed.data.transferId,
      });

      if (!res.success) {
        return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      }

      return NextResponse.json({ success: true, data: res.value });
    }

    if (action === "receive") {
      const allowed = requirePermission(auth.caller, "inventory:validate_move");
      if (!allowed.ok) return allowed.response;

      const parsed = ReceiveTransferSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ success: false, errors: parsed.error.flatten() }, { status: 400 });
      }

      const res = await TransferService.receiveTransfer({
        tenantId,
        actorId: auth.caller.userId,
        transferId: parsed.data.transferId,
      });

      if (!res.success) {
        return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      }

      return NextResponse.json({ success: true, data: res.value });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (e: unknown) {
    const errorMsg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
