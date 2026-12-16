import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { resolveAuthSecret } from "@/lib/auth-secret"
import { resolveDatabaseUrl } from "@/lib/database-url"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      name?: string | null
      email?: string | null
      image?: string | null
      isAdmin: boolean
    }
  }

  interface User {
    isAdmin: boolean
  }
}

const credentialsSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
})

type AuthBundle = ReturnType<typeof NextAuth>

function configuredAdminPassword(): string {
  return process.env.ADMIN_INITIAL_PASSWORD?.trim() ?? ""
}

const loginGuard = globalThis as unknown as {
  loginFailures?: Map<string, { count: number; resetAt: number }>
}

function loginAttemptKey(username: string): string {
  return username.trim().toLowerCase()
}

function loginIsLimited(username: string): boolean {
  const store = (loginGuard.loginFailures ??= new Map())
  const row = store.get(loginAttemptKey(username))
  if (!row) return false
  if (row.resetAt < Date.now()) {
    store.delete(loginAttemptKey(username))
    return false
  }
  return row.count >= 8
}

function noteLoginFailure(username: string) {
  const key = loginAttemptKey(username)
  const store = (loginGuard.loginFailures ??= new Map())
  const now = Date.now()
  const row = store.get(key)
  if (!row || row.resetAt < now) {
    store.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 })
    return
  }
  row.count += 1
}

function clearLoginFailures(username: string) {
  loginGuard.loginFailures?.delete(loginAttemptKey(username))
}

function buildAuth(secret: string): AuthBundle {
  return NextAuth({
    secret,
    trustHost: true,
    providers: [
      Credentials({
        name: "Admin Credentials",
        credentials: {
          username: { label: "Username", type: "text", placeholder: "admin" },
          password: { label: "Password", type: "password" },
        },
        async authorize(credentials) {
          const parsed = credentialsSchema.safeParse(credentials)
          if (!parsed.success) return null

          const { username, password } = parsed.data
          if (loginIsLimited(username)) return null

          const initialPassword = configuredAdminPassword()
          const email = username.includes("@") ? username : "admin@pickpoint.local"

          if (resolveDatabaseUrl() === "") {
            if (initialPassword !== "" && password === initialPassword) {
              clearLoginFailures(username)
              return {
                id: "local-admin",
                email,
                name: "Administrator",
                isAdmin: true,
              }
            }
            noteLoginFailure(username)
            return null
          }

          try {
            const setting = await prisma.appSetting.findUnique({
              where: { key: "admin_password_hash" },
            })

            let isValid = false

            if (setting?.value) {
              isValid = await bcrypt.compare(password, setting.value)
            } else if (initialPassword !== "" && password === initialPassword) {
              const hash = await bcrypt.hash(initialPassword, 10)
              await prisma.appSetting.upsert({
                where: { key: "admin_password_hash" },
                create: { key: "admin_password_hash", value: hash },
                update: { value: hash },
              })
              isValid = true
            }

            if (!isValid) {
              noteLoginFailure(username)
              return null
            }

            clearLoginFailures(username)
            return {
              id: "admin-user",
              email,
              name: "Administrator",
              isAdmin: true,
            }
          } catch {
            console.error("Auth authorize error")
            noteLoginFailure(username)
            return null
          }
        },
      }),
    ],
    session: {
      strategy: "jwt",
      maxAge: 8 * 60 * 60,
    },
    callbacks: {
      async jwt({ token, user }) {
        if (user) {
          token.id = user.id
          token.isAdmin = user.isAdmin === true
        }
        return token
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.id = token.id as string
          session.user.isAdmin = token.isAdmin === true
        }
        return session
      },
    },
  })
}

let bundlePromise: Promise<AuthBundle> | undefined

export function getAuthBundle(): Promise<AuthBundle> {
  bundlePromise ??= resolveAuthSecret().then((secret) => buildAuth(secret))
  return bundlePromise
}

export async function auth() {
  const { auth: getSession } = await getAuthBundle()
  return getSession()
}
