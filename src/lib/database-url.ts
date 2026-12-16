/** Connection string for the clinic inventory database.
 * Render sets DATABASE_URL to the external Postgres instance.
 * Grok Build sets DATABASE_URL to the app database, and uses
 * INVENTORY_DATABASE_URL when the owner points this copy at the existing data.
 */
export function resolveDatabaseUrl(): string {
  const external = process.env.INVENTORY_DATABASE_URL?.trim() ?? ""
  if (external !== "") return external
  return process.env.DATABASE_URL?.trim() ?? ""
}

export function isPublishedApp(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== ""
}

export function usesExternalInventoryDatabase(): boolean {
  return (process.env.INVENTORY_DATABASE_URL?.trim() ?? "") !== ""
}
