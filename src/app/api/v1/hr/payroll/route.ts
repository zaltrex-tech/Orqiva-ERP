import { NextRequest, NextResponse } from "next/server";
import { PayrollService } from "@/modules/hr/payroll-service";
import { requireAuth } from "@/lib/api-auth";
import { z } from "zod";

const PayrollRunSchema = z.object({
  taxRatePercent: z.number().min(0).max(100).default(10.0),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, "hr:process_payroll");
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => ({}));
    const parsed = PayrollRunSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, errors: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { taxRatePercent } = parsed.data;
    const result = await PayrollService.calculateMonthlyPayroll(
      auth.caller.tenantId,
      auth.caller.userId,
      taxRatePercent
    );

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result.value,
      message: "Monthly payroll calculated and recorded in audit log.",
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errorMsg },
      { status: 500 }
    );
  }
}
