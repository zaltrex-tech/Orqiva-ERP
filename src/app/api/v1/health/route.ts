import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/**
 * Public liveness probe for load balancers. It reports whether the database is
 * reachable and deliberately exposes no counts, tenant names or configuration.
 */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({
      status: "healthy",
      service: "Orqiva ERP",
      timestamp: new Date().toISOString(),
      database: "connected",
    });
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        service: "Orqiva ERP",
        timestamp: new Date().toISOString(),
        database: "unreachable",
      },
      { status: 503 }
    );
  }
}
