'use server'

import { revalidatePath } from 'next/cache'
import bcrypt from 'bcryptjs'
import { SEED_MEDICATIONS, SEED_METADATA } from '@/data/seed-data'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { mapActivity, mapMedication, mapSuggestion } from '@/lib/db-mappers'
import {
  isPublishedApp,
  resolveDatabaseUrl,
  usesExternalInventoryDatabase,
} from '@/lib/database-url'

function isSharedMode(): boolean {
  return process.env.NEXT_PUBLIC_LOCAL_MODE !== 'true'
}

function requireDatabaseUrl(): string {
  const url = resolveDatabaseUrl()
  if (!url) {
    throw new Error(
      'No database is configured. On Render, set DATABASE_URL. To use the existing clinic database on Grok Build, set INVENTORY_DATABASE_URL to that same connection string.'
    )
  }
  return url
}

export async function isSampleInventoryMode(): Promise<boolean> {
  if (!isPublishedApp() || usesExternalInventoryDatabase()) return false
  if (resolveDatabaseUrl() === '') return false
  const count = await prisma.medication.count()
  return count === 0
}

async function requireLiveInventory() {
  if (await isSampleInventoryMode()) {
    throw new Error(
      'These are sample quantities, not the live cabinet. Connect the existing clinic database before changing inventory.'
    )
  }
}

async function requireStaff() {
  const session = await auth()
  if (session?.user?.isStaff !== true && session?.user?.isAdmin !== true) {
    throw new Error('Sign in required')
  }
  return session.user
}

async function requireAdmin() {
  const session = await auth()
  if (!session?.user?.isAdmin) {
    throw new Error('Unauthorized: Admin access required')
  }
  return session.user
}

const suggestionWrites = globalThis as unknown as {
  suggestionWrites?: Map<string, { count: number; resetAt: number }>
}

function suggestionRateLimited(userId: string): boolean {
  const store = (suggestionWrites.suggestionWrites ??= new Map())
  const row = store.get(userId)
  if (!row) return false
  if (row.resetAt < Date.now()) {
    store.delete(userId)
    return false
  }
  return row.count >= 20
}

function noteSuggestionWrite(userId: string) {
  const store = (suggestionWrites.suggestionWrites ??= new Map())
  const now = Date.now()
  const row = store.get(userId)
  if (!row || row.resetAt < now) {
    store.set(userId, { count: 1, resetAt: now + 10 * 60 * 1000 })
    return
  }
  row.count += 1
}

async function getSetting(key: string): Promise<string | undefined> {
  const row = await prisma.appSetting.findUnique({ where: { key } })
  return row?.value
}

async function setSetting(key: string, value: string) {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  })
}

async function loadAllSettings(): Promise<Record<string, string>> {
  const rows = await prisma.appSetting.findMany()
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

export type SharedBackendStatus = {
  mode: 'local' | 'shared'
  connected: boolean
  error?: string
  databaseConfigured: boolean
  sampleData: boolean
  externalDatabase: boolean
}

export async function getSharedBackendStatus(): Promise<SharedBackendStatus> {
  await requireStaff()
  if (!isSharedMode()) {
    return {
      mode: 'local',
      connected: true,
      databaseConfigured: false,
      sampleData: false,
      externalDatabase: false,
    }
  }

  const databaseConfigured = resolveDatabaseUrl() !== ''
  if (!databaseConfigured) {
    return {
      mode: 'shared',
      connected: false,
      databaseConfigured: false,
      sampleData: false,
      externalDatabase: false,
      error:
        'No database is configured. On Render, set DATABASE_URL. To use the existing clinic database on Grok Build, set INVENTORY_DATABASE_URL to that same connection string.',
    }
  }

  try {
    requireDatabaseUrl()
    await prisma.$queryRaw`SELECT 1`
    const sampleData = await isSampleInventoryMode()
    return {
      mode: 'shared',
      connected: true,
      databaseConfigured: true,
      sampleData,
      externalDatabase: usesExternalInventoryDatabase(),
    }
  } catch {
    console.error('Database connection check failed')
    return {
      mode: 'shared',
      connected: false,
      databaseConfigured: true,
      sampleData: false,
      externalDatabase: usesExternalInventoryDatabase(),
      error:
        'Cannot connect to Postgres. On Render, check DATABASE_URL. To keep the existing clinic data on Grok Build, set INVENTORY_DATABASE_URL to that same connection string.',
    }
  }
}

export async function refreshInventoryData() {
  await requireStaff()
  if (!isSharedMode()) return null

  requireDatabaseUrl()
  const sampleData = await isSampleInventoryMode()
  if (sampleData) {
    return {
      medications: SEED_MEDICATIONS,
      activity: [],
      suggestions: [],
      totalSlots: 90,
      dataAsOf: SEED_METADATA.dataAsOf,
      sampleData: true,
    }
  }

  await seedDatabaseIfEmpty()

  const [medications, activity, suggestions, settings] = await Promise.all([
    prisma.medication.findMany({ orderBy: { name: 'asc' } }),
    prisma.activityLog.findMany({ orderBy: { timestamp: 'desc' } }),
    prisma.suggestion.findMany({ orderBy: { requestedAt: 'desc' } }),
    loadAllSettings(),
  ])

  return {
    medications: medications.map(mapMedication),
    activity: activity.map(mapActivity),
    suggestions: suggestions.map(mapSuggestion),
    totalSlots: parseInt(settings.total_slots || '90', 10),
    dataAsOf: settings.data_as_of || SEED_METADATA.dataAsOf,
    sampleData: false,
  }
}

export async function getMedications() {
  await requireStaff()
  if (!isSharedMode()) return SEED_MEDICATIONS
  requireDatabaseUrl()
  const rows = await prisma.medication.findMany({ orderBy: { name: 'asc' } })
  return rows.map(mapMedication)
}

export async function getActivityLog() {
  await requireStaff()
  if (!isSharedMode()) return []
  requireDatabaseUrl()
  const rows = await prisma.activityLog.findMany({ orderBy: { timestamp: 'desc' } })
  return rows.map(mapActivity)
}

export async function getSuggestions() {
  await requireStaff()
  if (!isSharedMode()) return []
  requireDatabaseUrl()
  const rows = await prisma.suggestion.findMany({ orderBy: { requestedAt: 'desc' } })
  return rows.map(mapSuggestion)
}

export async function getAppSettings() {
  await requireStaff()
  if (!isSharedMode()) {
    return { totalSlots: 90, dataAsOf: SEED_METADATA.dataAsOf }
  }
  requireDatabaseUrl()
  const settings = await loadAllSettings()
  return {
    totalSlots: parseInt(settings.total_slots || '90', 10),
    dataAsOf: settings.data_as_of || SEED_METADATA.dataAsOf,
  }
}

export async function addMedication(data: {
  ndc: string
  name: string
  strength: string
  size: string
  class: string
  categories: string[]
  qty: number
  lowQty: number
  highQty: number
  machine: number
  drawer: string
  row: number
  cost?: number
}) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()

  const id = `${data.ndc}-${data.machine}${data.drawer}${data.row}`
  const existing = await prisma.medication.findUnique({ where: { id } })
  if (existing) {
    throw new Error('A medication with this NDC and location already exists.')
  }

  await prisma.medication.create({
    data: {
      id,
      ndc: data.ndc,
      name: data.name,
      strength: data.strength,
      size: data.size,
      class: data.class,
      categories: data.categories,
      qty: data.qty,
      lowQty: data.lowQty,
      highQty: data.highQty,
      machine: data.machine,
      drawer: data.drawer,
      row: data.row,
      cost: data.cost ?? 0,
    },
  })

  await setSetting('data_as_of', new Date().toISOString())
  revalidatePath('/')
  return true
}

export async function updateMedication(data: {
  id: string
  ndc: string
  name: string
  strength: string
  size: string
  class: string
  categories: string[]
  qty: number
  lowQty: number
  highQty: number
  machine: number
  drawer: string
  row: number
  cost?: number
}) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()

  await prisma.medication.update({
    where: { id: data.id },
    data: {
      ndc: data.ndc,
      name: data.name,
      strength: data.strength,
      size: data.size,
      class: data.class,
      categories: data.categories,
      qty: data.qty,
      lowQty: data.lowQty,
      highQty: data.highQty,
      machine: data.machine,
      drawer: data.drawer,
      row: data.row,
      cost: data.cost ?? 0,
    },
  })

  await setSetting('data_as_of', new Date().toISOString())
  revalidatePath('/')
  return true
}

export async function deleteMedication(id: string) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()

  await prisma.activityLog.deleteMany({ where: { medicationId: id } })
  await prisma.medication.delete({ where: { id } })
  await setSetting('data_as_of', new Date().toISOString())
  revalidatePath('/')
  return true
}

export async function dispense(medicationId: string, qty: number) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()

  const med = await prisma.medication.findUnique({ where: { id: medicationId } })
  if (!med || qty <= 0 || qty > med.qty) {
    throw new Error('Invalid dispense quantity or medication not found')
  }

  const remainingQty = med.qty - qty

  await prisma.$transaction([
    prisma.medication.update({
      where: { id: medicationId },
      data: { qty: remainingQty },
    }),
    prisma.activityLog.create({
      data: {
        medicationId,
        drugName: med.name,
        ndc: med.ndc,
        qtyDispensed: qty,
        remainingQty,
      },
    }),
  ])

  await setSetting('data_as_of', new Date().toISOString())
  revalidatePath('/')
  return true
}

export async function updateTotalSlots(newTotal: number) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()
  if (!Number.isFinite(newTotal) || newTotal < 1 || newTotal > 500) {
    throw new Error('Total slots must be between 1 and 500.')
  }
  await setSetting('total_slots', Math.floor(newTotal).toString())
  revalidatePath('/')
  return true
}

export async function addSuggestion(data: {
  name: string
  strength: string
  ndc?: string
  suggestedCount?: number
  notes?: string
  requestedBy?: string
}) {
  const user = await requireStaff()
  requireDatabaseUrl()
  await requireLiveInventory()
  if (suggestionRateLimited(user.id)) {
    throw new Error('Too many suggestions were sent. Try again in a few minutes.')
  }

  const name = data.name?.trim() ?? ''
  const strength = data.strength?.trim() ?? ''
  if (name.length < 1 || name.length > 200) {
    throw new Error('Medication name is required.')
  }
  if (strength.length < 1 || strength.length > 120) {
    throw new Error('Strength is required.')
  }
  const ndc = data.ndc?.trim() || undefined
  const notes = data.notes?.trim() || undefined
  const requestedBy = data.requestedBy?.trim() || undefined
  if ((ndc?.length ?? 0) > 32) throw new Error('NDC is too long.')
  if ((notes?.length ?? 0) > 2000) throw new Error('Notes are too long.')
  if ((requestedBy?.length ?? 0) > 120) throw new Error('Name is too long.')
  const suggestedCount = data.suggestedCount
  if (
    suggestedCount != null &&
    (!Number.isFinite(suggestedCount) || suggestedCount < 0 || suggestedCount > 100000)
  ) {
    throw new Error('Suggested count is invalid.')
  }

  const existingCount = await prisma.suggestion.count()
  if (existingCount >= 200) {
    throw new Error('The suggestion list is full. An admin can remove old requests.')
  }

  await prisma.suggestion.create({
    data: {
      name,
      strength,
      ndc,
      suggestedCount,
      notes,
      requestedBy,
    },
  })
  noteSuggestionWrite(user.id)
  revalidatePath('/')
  return true
}

export async function deleteSuggestion(id: string) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()
  await prisma.suggestion.delete({ where: { id } })
  revalidatePath('/')
  return true
}

export async function importInventory(data: unknown[], dataAsOf?: string) {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()

  if (!Array.isArray(data)) {
    throw new Error('Invalid inventory file format.')
  }

  const records = data.filter(
    (item): item is Record<string, unknown> =>
      typeof item === 'object' && item !== null
  )
  if (records.length > 500) {
    throw new Error('Import is limited to 500 medications.')
  }

  await prisma.$transaction([
    prisma.activityLog.deleteMany(),
    prisma.medication.deleteMany(),
    prisma.medication.createMany({
      data: records.map((item) => ({
        id: String(item.id),
        ndc: String(item.ndc),
        name: String(item.name),
        strength: String(item.strength),
        size: String(item.size),
        class: String(item.class || 'Uncontrolled'),
        categories: Array.isArray(item.categories) ? (item.categories as string[]) : [],
        qty: Number(item.qty ?? 0),
        lowQty: Number(item.lowQty ?? 10),
        highQty: Number(item.highQty ?? 10),
        machine: Number(item.machine ?? 1),
        drawer: String(item.drawer ?? 'A'),
        row: Number(item.row ?? 1),
        cost: Number(item.cost ?? 0),
      })),
    }),
  ])

  await setSetting('data_as_of', dataAsOf ?? new Date().toISOString())
  revalidatePath('/')
  return true
}

export async function resetToSeed() {
  await requireAdmin()
  requireDatabaseUrl()
  await requireLiveInventory()

  await prisma.$transaction([
    prisma.activityLog.deleteMany(),
    prisma.suggestion.deleteMany(),
    prisma.medication.deleteMany(),
    prisma.medication.createMany({
      data: SEED_MEDICATIONS.map((m) => ({
        id: m.id,
        ndc: m.ndc,
        name: m.name,
        strength: m.strength,
        size: m.size,
        class: m.class,
        categories: m.categories,
        qty: m.qty,
        lowQty: m.lowQty,
        highQty: m.highQty,
        machine: m.machine,
        drawer: m.drawer,
        row: m.row,
        cost: m.cost,
      })),
    }),
  ])

  await setSetting('total_slots', '90')
  await setSetting('data_as_of', SEED_METADATA.dataAsOf)
  revalidatePath('/')
  return true
}

export async function seedDatabaseIfEmpty() {
  await requireStaff()
  requireDatabaseUrl()
  // A published app without the existing clinic database must not invent stock.
  if (isPublishedApp() && !usesExternalInventoryDatabase()) return false
  const count = await prisma.medication.count()
  if (count > 0) return false

  await prisma.$transaction([
    prisma.activityLog.deleteMany(),
    prisma.suggestion.deleteMany(),
    prisma.medication.createMany({
      data: SEED_MEDICATIONS.map((m) => ({
        id: m.id,
        ndc: m.ndc,
        name: m.name,
        strength: m.strength,
        size: m.size,
        class: m.class,
        categories: m.categories,
        qty: m.qty,
        lowQty: m.lowQty,
        highQty: m.highQty,
        machine: m.machine,
        drawer: m.drawer,
        row: m.row,
        cost: m.cost,
      })),
    }),
  ])

  await setSetting('total_slots', '90')
  await setSetting('data_as_of', SEED_METADATA.dataAsOf)
  return true
}

export async function ensureAdminUser() {
  await requireAdmin()
  if (!isSharedMode()) return true
  requireDatabaseUrl()
  if (await isSampleInventoryMode()) return false

  const initialPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim() ?? ''
  const hash = await getSetting('admin_password_hash')

  if (!hash && initialPassword !== '') {
    await setSetting('admin_password_hash', await bcrypt.hash(initialPassword, 10))
  }

  const adminEmail = 'admin@pickpoint.local'
  const existing = await prisma.user.findUnique({ where: { email: adminEmail } })
  if (!existing) {
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: 'Administrator',
        isAdmin: true,
      },
    })
  }

  return true
}
