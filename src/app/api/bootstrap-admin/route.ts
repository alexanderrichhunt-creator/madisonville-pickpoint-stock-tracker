import { NextResponse } from "next/server"
import { auth } from "@/auth"
import {
  seedDatabaseIfEmpty,
  ensureAdminUser,
  refreshInventoryData,
} from "@/lib/actions"
import { prisma } from "@/lib/prisma"
import { isPublishedApp, resolveDatabaseUrl, usesExternalInventoryDatabase } from "@/lib/database-url"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.isAdmin) {
      return NextResponse.json(
        { success: false, error: "Admin sign-in required." },
        { status: 401 }
      )
    }

    if (resolveDatabaseUrl() === "") {
      return NextResponse.json(
        {
          success: false,
          error: "No database is configured.",
        },
        { status: 500 }
      )
    }

    await prisma.$queryRaw`SELECT 1`

    if (isPublishedApp()) {
      const count = await prisma.medication.count()
      const sampleData = count === 0 && !usesExternalInventoryDatabase()
      return NextResponse.json({
        success: !sampleData,
        sampleData,
        medicationCount: count,
        message: sampleData
          ? "Live clinic data is still in the external Postgres database. Set INVENTORY_DATABASE_URL to that connection string. Nothing was written."
          : "Database is reachable. Nothing was written.",
      })
    }

    const seeded = await seedDatabaseIfEmpty()
    await ensureAdminUser()
    const data = await refreshInventoryData()

    return NextResponse.json({
      success: true,
      message: "Bootstrap complete.",
      seeded,
      medicationCount: data?.medications.length ?? 0,
      sampleData: data?.sampleData ?? false,
    })
  } catch {
    console.error("Bootstrap failed")
    return NextResponse.json(
      { success: false, error: "Failed to bootstrap" },
      { status: 500 }
    )
  }
}
