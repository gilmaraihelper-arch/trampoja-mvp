/**
 * Camada de queries centralizadas.
 *
 * Funcoes puras (sem auth) que fazem queries ao DB. Para queries que dependem
 * do user logado, use as variantes com prefixo `forUser` que recebem o
 * auth_user_id como parametro.
 *
 * Retornam dados ja em formato pronto pra UI (valores parseados, datas como Date).
 */

import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import { unstable_noStore as noStore } from 'next/cache'

import { db } from './client'
import {
  applications,
  favorites,
  freelancers,
  invites,
  payments,
  restaurants,
  reviews,
  shiftEvents,
  shifts,
} from './schema'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function genId(prefix: string) {
  // Lightweight unique id; not a real UUID but unique enough for MVP.
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
}

function parseJsonArray(s: string | null | undefined): string[] {
  if (!s) return []
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}

export function shiftRequirements(shift: { requirements: string | null }) {
  return parseJsonArray(shift.requirements)
}

export function freelancerRoles(f: { roles: string | null }) {
  return parseJsonArray(f.roles)
}

export function freelancerBadges(f: { badges: string | null }) {
  return parseJsonArray(f.badges)
}

// ---------------------------------------------------------------------------
// Auth-user resolution
// ---------------------------------------------------------------------------

/**
 * Given a Supabase auth user id, returns the freelancer or restaurant row
 * linked to it (or null if not yet onboarded).
 */
export async function getProfileForAuthUser(authUserId: string) {
  const f = await db
    .select()
    .from(freelancers)
    .where(eq(freelancers.authUserId, authUserId))
    .limit(1)
  if (f.length) return { type: 'freelancer' as const, row: f[0] }

  const r = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.authUserId, authUserId))
    .limit(1)
  if (r.length) return { type: 'restaurant' as const, row: r[0] }

  return null
}

// ---------------------------------------------------------------------------
// Freelancer queries
// ---------------------------------------------------------------------------

export async function getFreelancerById(id: string) {
  const rows = await db
    .select()
    .from(freelancers)
    .where(eq(freelancers.id, id))
    .limit(1)
  return rows[0] ?? null
}

export async function listFreelancers(opts?: {
  city?: string
  minRating?: number
}) {
  let q = db.select().from(freelancers)
  const conds = []
  if (opts?.city) conds.push(eq(freelancers.city, opts.city))
  if (typeof opts?.minRating === 'number')
    conds.push(gte(freelancers.rating, opts.minRating))
  if (conds.length) q = q.where(and(...conds)) as typeof q
  return q.orderBy(desc(freelancers.rating))
}

function gte(column: any, value: number) {
  // Helper to avoid importing gt/lte combinations
  return sql`${column} >= ${value}`
}

// ---------------------------------------------------------------------------
// Restaurant queries
// ---------------------------------------------------------------------------

export async function getRestaurantById(id: string) {
  const rows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, id))
    .limit(1)
  return rows[0] ?? null
}

export async function listRestaurants() {
  return db.select().from(restaurants).orderBy(restaurants.name)
}

// ---------------------------------------------------------------------------
// Shift queries
// ---------------------------------------------------------------------------

export type ShiftWithRestaurant = Awaited<ReturnType<typeof getShiftById>> & {
  restaurant: typeof restaurants.$inferSelect
}

export async function getShiftById(id: string) {
  const rows = await db.select().from(shifts).where(eq(shifts.id, id)).limit(1)
  return rows[0] ?? null
}

export async function getShiftWithRestaurant(id: string) {
  const shift = await getShiftById(id)
  if (!shift) return null
  const r = await getRestaurantById(shift.restaurantId)
  if (!r) return null
  return { ...shift, restaurant: r }
}

export async function listOpenShifts(opts?: { city?: string; role?: string }) {
  // Mark as dynamic because we use new Date() below; Next.js 16 with
  // cacheComponents requires this for any time-dependent queries.
  noStore()
  const conds = [eq(shifts.status, 'open'), gt(shifts.startsAt, new Date())]
  if (opts?.role) conds.push(eq(shifts.role, opts.role))
  const rows = await db
    .select()
    .from(shifts)
    .where(and(...conds))
    .orderBy(shifts.startsAt)
  // Hydrate restaurants
  const restIds = Array.from(new Set(rows.map((r) => r.restaurantId)))
  const rs = restIds.length
    ? await db
        .select()
        .from(restaurants)
        .where(inArray(restaurants.id, restIds))
    : []
  const byId = new Map(rs.map((r) => [r.id, r]))
  return rows.map((s) => ({ ...s, restaurant: byId.get(s.restaurantId)! }))
}

export async function listShiftsByRestaurant(restaurantId: string) {
  return db
    .select()
    .from(shifts)
    .where(eq(shifts.restaurantId, restaurantId))
    .orderBy(desc(shifts.startsAt))
}

export async function listShiftsByFreelancer(freelancerId: string) {
  // Shifts the freelancer has been hired for (via applications status=hired)
  const hired = await db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.freelancerId, freelancerId),
        eq(applications.status, 'hired'),
      ),
    )
  const shiftIds = hired.map((a) => a.shiftId)
  if (!shiftIds.length) return []
  return db
    .select()
    .from(shifts)
    .where(inArray(shifts.id, shiftIds))
    .orderBy(desc(shifts.startsAt))
}

export async function createShift(
  input: Omit<typeof shifts.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>,
) {
  const id = genId('sh')
  const now = new Date()
  await db.insert(shifts).values({
    ...input,
    id,
    createdAt: now,
    updatedAt: now,
  } as typeof shifts.$inferInsert)
  return id
}

export async function updateShiftStatus(
  id: string,
  status: 'open' | 'in_progress' | 'completed' | 'cancelled',
) {
  await db
    .update(shifts)
    .set({ status, updatedAt: new Date() })
    .where(eq(shifts.id, id))
}

export async function incrementShiftFilled(id: string, delta = 1) {
  await db
    .update(shifts)
    .set({
      filled: sql`${shifts.filled} + ${delta}`,
      updatedAt: new Date(),
    })
    .where(eq(shifts.id, id))
}

// ---------------------------------------------------------------------------
// Application queries
// ---------------------------------------------------------------------------

export async function getApplicationForFreelancer(
  shiftId: string,
  freelancerId: string,
) {
  const rows = await db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.shiftId, shiftId),
        eq(applications.freelancerId, freelancerId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function getApplicationById(id: string) {
  const rows = await db
    .select()
    .from(applications)
    .where(eq(applications.id, id))
    .limit(1)
  return rows[0] ?? null
}

export async function getPaymentForShiftForFreelancer(
  shiftId: string,
  freelancerId: string,
) {
  const rows = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.shiftId, shiftId),
        eq(payments.freelancerId, freelancerId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function getShiftEventForFreelancer(
  shiftId: string,
  freelancerId: string,
  type:
    | 'check_in'
    | 'check_out'
    | 'no_show'
    | 'completion_confirmed'
    | 'cancelled',
) {
  const rows = await db
    .select()
    .from(shiftEvents)
    .where(
      and(
        eq(shiftEvents.shiftId, shiftId),
        eq(shiftEvents.freelancerId, freelancerId),
        eq(shiftEvents.type, type),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function listApplicationsByShift(shiftId: string) {
  const apps = await db
    .select()
    .from(applications)
    .where(eq(applications.shiftId, shiftId))
    .orderBy(desc(applications.createdAt))
  const flIds = Array.from(new Set(apps.map((a) => a.freelancerId)))
  const fs = flIds.length
    ? await db.select().from(freelancers).where(inArray(freelancers.id, flIds))
    : []
  const byId = new Map(fs.map((f) => [f.id, f]))
  return apps.map((a) => ({ ...a, freelancer: byId.get(a.freelancerId)! }))
}

export async function listApplicationsByFreelancer(freelancerId: string) {
  const apps = await db
    .select()
    .from(applications)
    .where(eq(applications.freelancerId, freelancerId))
    .orderBy(desc(applications.createdAt))
  const shIds = Array.from(new Set(apps.map((a) => a.shiftId)))
  const ss = shIds.length
    ? await db.select().from(shifts).where(inArray(shifts.id, shIds))
    : []
  const rsIds = Array.from(new Set(ss.map((s) => s.restaurantId)))
  const rs = rsIds.length
    ? await db.select().from(restaurants).where(inArray(restaurants.id, rsIds))
    : []
  const shById = new Map(ss.map((s) => [s.id, s]))
  const rById = new Map(rs.map((r) => [r.id, r]))
  return apps
    .map((a) => {
      const s = shById.get(a.shiftId)
      if (!s) return null
      return { ...a, shift: s, restaurant: rById.get(s.restaurantId)! }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
}

export async function applyToShift(
  shiftId: string,
  freelancerId: string,
  message?: string,
) {
  // Load the shift to verify capacity + status before applying.
  const shift = await getShiftById(shiftId)
  if (!shift) {
    throw new Error('Plantão não encontrado')
  }
  if (shift.status !== 'open') {
    throw new Error('Plantão não está aberto para candidaturas')
  }
  if (shift.filled >= shift.headcount) {
    throw new Error('Plantão já está com todas as vagas preenchidas')
  }

  // Idempotent: if an application exists, return it.
  const existing = await getApplicationForFreelancer(shiftId, freelancerId)
  if (existing) {
    if (existing.status === 'withdrawn' || existing.status === 'rejected') {
      const now = new Date()
      await db
        .update(applications)
        .set({
          status: 'pending',
          message: message ?? null,
          decidedAt: null,
          updatedAt: now,
        })
        .where(eq(applications.id, existing.id))
      return {
        ...existing,
        status: 'pending' as const,
        message: message ?? null,
      }
    }
    return existing
  }
  const id = genId('app')
  const now = new Date()
  await db.insert(applications).values({
    id,
    shiftId,
    freelancerId,
    status: 'pending',
    message: message ?? null,
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    shiftId,
    freelancerId,
    status: 'pending' as const,
    message: message ?? null,
    decidedAt: null,
    createdAt: now,
    updatedAt: now,
  }
}

export async function decideApplication(
  applicationId: string,
  decision: 'accepted' | 'rejected',
) {
  const now = new Date()
  await db
    .update(applications)
    .set({ status: decision, decidedAt: now, updatedAt: now })
    .where(eq(applications.id, applicationId))
}

// ---------------------------------------------------------------------------
// Shift events (check-in / check-out)
// ---------------------------------------------------------------------------

export async function logShiftEvent(
  input: Omit<typeof shiftEvents.$inferInsert, 'id' | 'createdAt'>,
) {
  const id = genId('ev')
  const now = new Date()
  await db.insert(shiftEvents).values({
    ...input,
    id,
    createdAt: now,
  } as typeof shiftEvents.$inferInsert)
  return id
}

export async function getShiftEvents(shiftId: string, freelancerId: string) {
  return db
    .select()
    .from(shiftEvents)
    .where(
      and(
        eq(shiftEvents.shiftId, shiftId),
        eq(shiftEvents.freelancerId, freelancerId),
      ),
    )
    .orderBy(desc(shiftEvents.at))
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export async function getPaymentForShift(shiftId: string) {
  const rows = await db
    .select()
    .from(payments)
    .where(eq(payments.shiftId, shiftId))
    .limit(1)
  return rows[0] ?? null
}

export async function listPaymentsForFreelancer(freelancerId: string) {
  return db
    .select()
    .from(payments)
    .where(eq(payments.freelancerId, freelancerId))
    .orderBy(desc(payments.createdAt))
}

export async function listPaymentsForRestaurant(restaurantId: string) {
  return db
    .select()
    .from(payments)
    .where(eq(payments.restaurantId, restaurantId))
    .orderBy(desc(payments.createdAt))
}

export async function markPaidByRestaurant(
  shiftId: string,
  freelancerId: string,
  restaurantId: string,
  amountCents: number,
  method: 'pix' | 'cash' | 'other' = 'pix',
) {
  const existing = await getPaymentForShift(shiftId)
  const now = new Date()
  if (existing) {
    await db
      .update(payments)
      .set({
        amountCents,
        method,
        status: 'pending_freelancer',
        markedPaidByRestaurantAt: now,
        updatedAt: now,
      })
      .where(eq(payments.id, existing.id))
    return existing.id
  }
  const id = genId('pay')
  await db.insert(payments).values({
    id,
    shiftId,
    freelancerId,
    restaurantId,
    amountCents,
    bonusCents: 0,
    currency: 'BRL',
    method,
    status: 'pending_freelancer',
    markedPaidByRestaurantAt: now,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

export async function confirmPaymentByFreelancer(shiftId: string) {
  const existing = await getPaymentForShift(shiftId)
  if (!existing) return null
  const now = new Date()
  await db
    .update(payments)
    .set({
      status: 'confirmed',
      confirmedByFreelancerAt: now,
      updatedAt: now,
    })
    .where(eq(payments.id, existing.id))
  return existing.id
}

export async function disputePayment(shiftId: string, reason: string) {
  const existing = await getPaymentForShift(shiftId)
  if (!existing) return null
  const now = new Date()
  await db
    .update(payments)
    .set({
      status: 'disputed',
      disputedAt: now,
      disputeReason: reason,
      updatedAt: now,
    })
    .where(eq(payments.id, existing.id))
  return existing.id
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

export async function getReviewForShift(shiftId: string, reviewerId: string) {
  const rows = await db
    .select()
    .from(reviews)
    .where(
      and(eq(reviews.shiftId, shiftId), eq(reviews.reviewerId, reviewerId)),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function listReviewsForReviewee(revieweeId: string) {
  return db
    .select()
    .from(reviews)
    .where(eq(reviews.revieweeId, revieweeId))
    .orderBy(desc(reviews.createdAt))
}

export async function createReview(
  input: Omit<typeof reviews.$inferInsert, 'id' | 'createdAt'>,
) {
  const id = genId('rev')
  const now = new Date()
  await db.insert(reviews).values({
    ...input,
    id,
    createdAt: now,
  })
  return id
}

// ---------------------------------------------------------------------------
// Stats (for dashboards)
// ---------------------------------------------------------------------------

export async function getRestaurantStats(restaurantId: string) {
  const all = await db
    .select()
    .from(shifts)
    .where(eq(shifts.restaurantId, restaurantId))
  const open = all.filter((s) => s.status === 'open').length
  const inProgress = all.filter((s) => s.status === 'in_progress').length
  const completed = all.filter((s) => s.status === 'completed').length
  return { open, inProgress, completed, total: all.length }
}

export async function getFreelancerStats(freelancerId: string) {
  const apps = await db
    .select()
    .from(applications)
    .where(eq(applications.freelancerId, freelancerId))
  const pending = apps.filter((a) => a.status === 'pending').length
  const accepted = apps.filter(
    (a) => a.status === 'accepted' || a.status === 'hired',
  ).length
  const rejected = apps.filter((a) => a.status === 'rejected').length
  return { pending, accepted, rejected, total: apps.length }
}

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

export async function isFavorite(restaurantId: string, freelancerId: string) {
  const rows = await db
    .select()
    .from(favorites)
    .where(
      and(
        eq(favorites.restaurantId, restaurantId),
        eq(favorites.freelancerId, freelancerId),
      ),
    )
    .limit(1)
  return rows.length > 0
}

export async function listFavoritesByRestaurant(restaurantId: string) {
  const favs = await db
    .select()
    .from(favorites)
    .where(eq(favorites.restaurantId, restaurantId))
  const ids = favs.map((f) => f.freelancerId)
  if (!ids.length) return []
  return db.select().from(freelancers).where(inArray(freelancers.id, ids))
}

// ---------------------------------------------------------------------------
// Invites (kept for backwards compat with existing API routes)
// ---------------------------------------------------------------------------

export async function listActiveInvites(restaurantId: string) {
  return db
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.restaurantId, restaurantId),
        eq(invites.status, 'sent'),
        gt(invites.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(invites.createdAt))
}

// Re-export tables for convenience (so pages can import from '@/db/queries')
export {
  applications,
  favorites,
  freelancers,
  invites,
  payments,
  restaurants,
  reviews,
  shiftEvents,
  shifts,
  messages,
} from './schema'
export { db } from './client'
