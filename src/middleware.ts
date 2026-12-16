import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

/**
 * Next.js compares a server action's Origin to X-Forwarded-Host.
 * On Grok Build those headers differ for a same-origin request, so inventory
 * saves would be rejected. When the browser says the request is same-origin,
 * align the forwarded host with that Origin. Cross-site requests are left
 * unchanged and the framework still rejects them.
 */
export function middleware(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return NextResponse.next()
  }

  const origin = request.headers.get("origin")
  if (!origin || origin === "null") {
    return NextResponse.next()
  }

  try {
    const originHost = new URL(origin).host
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set("x-forwarded-host", originHost)
    return NextResponse.next({ request: { headers: requestHeaders } })
  } catch {
    return NextResponse.next()
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
