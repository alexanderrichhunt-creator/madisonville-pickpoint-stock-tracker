import { NextRequest } from "next/server"
import { getAuthBundle } from "@/auth"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  const { handlers } = await getAuthBundle()
  return handlers.GET(request)
}

export async function POST(request: NextRequest) {
  const { handlers } = await getAuthBundle()
  return handlers.POST(request)
}
