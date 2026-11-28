import { NextRequest, NextResponse } from "next/server";
import { DoubleEntryEngine } from "@/modules/accounting/double-entry-engine";
import { requireAuth } from "@/lib/api-auth";
import { z } from "zod";

const PostEntrySchema = z.object({
  journalId: z.string(),
  entryNumber: z.string(),
  reference: z.string().optional(),
  narrative: z.string().optional(),
  items: z.array(
    z.object({
      accountId: z.string(),
      label: z.string().optional(),
      debit: z.number().min(0),
      credit: z.number().min(0),
    })
  ).min(2),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "accounting:post_entry");
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const parsed = PostEntrySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, errors: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { journalId, entryNumber, reference, narrative, items } = parsed.data;

    const result = await DoubleEntryEngine.postEntry({
      tenantId: auth.caller.tenantId,
      actorId: auth.caller.userId,
      journalId,
      entryNumber,
      reference,
      narrative,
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
      message: "Journal entry posted. Accounting invariant strictly preserved.",
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errorMsg },
      { status: 500 }
    );
  }
}
