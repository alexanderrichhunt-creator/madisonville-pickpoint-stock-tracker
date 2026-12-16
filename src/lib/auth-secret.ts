import { randomBytes } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { resolveDatabaseUrl } from "@/lib/database-url"

const cache = globalThis as unknown as { authSecret?: string }

/** Session signing key. Prefer the host env so existing Render sessions stay valid.
 * Otherwise create one and keep it in Postgres. Never log the value.
 */
export async function resolveAuthSecret(): Promise<string> {
  const fromEnv = process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim() || ""
  if (fromEnv !== "") return fromEnv
  if (cache.authSecret) return cache.authSecret

  if (resolveDatabaseUrl() === "") {
    cache.authSecret = randomBytes(32).toString("base64url")
    return cache.authSecret
  }

  const existing = await prisma.appSetting.findUnique({ where: { key: "auth_secret" } })
  if (existing?.value) {
    cache.authSecret = existing.value
    return existing.value
  }

  const created = randomBytes(32).toString("base64url")
  try {
    await prisma.appSetting.create({ data: { key: "auth_secret", value: created } })
    cache.authSecret = created
    return created
  } catch {
    const again = await prisma.appSetting.findUnique({ where: { key: "auth_secret" } })
    if (again?.value) {
      cache.authSecret = again.value
      return again.value
    }
    throw new Error("Could not store the session secret.")
  }
}
