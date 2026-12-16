import { execSync } from "node:child_process"

const url = process.env.DATABASE_URL?.trim() ?? ""
if (url === "") {
  console.log("apply-schema: DATABASE_URL is unset, skipping")
  process.exit(0)
}

// Push the Prisma schema to the platform or Render database.
// INVENTORY_DATABASE_URL is a runtime pointer at the existing clinic database
// and is not migrated from this build.
execSync("npx prisma db push", {
  stdio: "inherit",
  env: process.env,
})
