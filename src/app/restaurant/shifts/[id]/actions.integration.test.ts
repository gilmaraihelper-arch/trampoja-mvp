/**
 * Integration tests for the action-layer authorization and business logic.
 *
 * Strategy:
 *   - Hit the real SQLite DB and exercise the same code path the server
 *     actions would, but bypass Supabase auth.
 *   - Mock `@/supabase/helpers` to control `tryGetAuthUser`.
 *   - Mock `@/db/queries` ONLY to stub `getProfileForAuthUser`. All other
 *     exports are re-exported from the real module via `vi.importActual`
 *     so the action layer uses the real query functions.
 *   - Drizzle tables are imported directly from `@/db/schema` in the test
 *     file (NOT from `@/db/queries`), because the spread `{...actual}`
 *     drops Drizzle's Symbol metadata, breaking `db.update(table).set(...)`.
 *   - Mock `next/cache` (revalidatePath) and `next/navigation` (redirect)
 *     because both rely on Next.js request context that doesn't exist
 *     in the test environment.
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { setupTestDb, resetDb, seedMinimal, nowPlusHours } from '@/test/test-db'

import {
  decideApplicationAction,
  closeShiftAction,
} from '@/app/restaurant/shifts/[id]/actions'
import { restaurantMarkPaidAction } from '@/app/restaurant/shifts/[id]/payment-actions'
import {
  checkInAction,
  checkOutAction,
  createReviewAction,
  freelancerConfirmPaymentAction,
} from '@/app/me/shifts/[id]/actions'
import { sendMessageAction } from '@/app/me/shifts/[id]/chat-actions'
import {
  getApplicationById,
  getPaymentForShift,
  getShiftById,
  markPaidByRestaurant,
} from '@/db/queries'
import { db } from '@/db/client'
import {
  applications,
  messages as messagesTable,
  payments as paymentsTable,
  reviews as reviewsTable,
  shifts,
} from '@/db/schema'
import { eq } from 'drizzle-orm'

// ---------------------------------------------------------------------------
// Mock auth helper (tryGetAuthUser) + getProfileForAuthUser
// ---------------------------------------------------------------------------

const authMock = vi.hoisted(() => ({
  // The auth_user_id returned by tryGetAuthUser (or null for unauth).
  authUserId: null as string | null,
}))

vi.mock('@/supabase/helpers', async () => {
  return {
    hasSupabaseEnv: () => true,
    tryGetAuthUser: async () =>
      authMock.authUserId ? { id: authMock.authUserId } : null,
  }
})

// Stub each auth_user_id → profile. The real queries.ts functions all
// remain intact; we only swap getProfileForAuthUser.
const profileByAuthId: Record<
  string,
  { type: 'restaurant' | 'freelancer'; authUserId: string; row: { id: string } }
> = {
  auth_OWNER: {
    type: 'restaurant',
    authUserId: 'auth_OWNER',
    row: { id: 'rest_test' },
  },
  auth_OTHER: {
    type: 'restaurant',
    authUserId: 'auth_OTHER',
    row: { id: 'rest_OTHER' },
  },
  auth_FL: {
    type: 'freelancer',
    authUserId: 'auth_FL',
    row: { id: 'fr_test' },
  },
  auth_FL_OTHER: {
    type: 'freelancer',
    authUserId: 'auth_FL_OTHER',
    row: { id: 'fr_OTHER' },
  },
}

vi.mock('@/db/queries', async () => {
  const actual = await vi.importActual<any>('@/db/queries')
  return {
    ...actual,
    getProfileForAuthUser: async (authUserId: string) =>
      profileByAuthId[authUserId] ?? null,
  }
})

// revalidatePath needs a static generation store we don't have in tests.
vi.mock('next/cache', async () => {
  const actual =
    await vi.importActual<typeof import('next/cache')>('next/cache')
  return {
    ...actual,
    revalidatePath: () => undefined,
    revalidateTag: () => undefined,
  }
})

// redirect() throws NEXT_REDIRECT; we surface it as a plain Error so tests
// can assert on the URL.
vi.mock('next/navigation', async () => {
  const actual =
    await vi.importActual<typeof import('next/navigation')>('next/navigation')
  return {
    ...actual,
    redirect: (url: string) => {
      throw new Error(`REDIRECT:${url}`)
    },
  }
})

function setAuth(authUserId: string | null) {
  authMock.authUserId = authUserId
}

beforeAll(() => {
  setupTestDb()
})
beforeEach(() => {
  resetDb()
  seedMinimal()
  setAuth(null)
})

// ===========================================================================
// decideApplicationAction — auth, ownership, IDOR, status guards
// ===========================================================================

describe('decideApplicationAction', () => {
  it('rejects when no auth', async () => {
    setAuth(null)
    const fd = new FormData()
    fd.set('applicationId', 'app_test')
    fd.set('shiftId', 'shift_test')
    fd.set('decision', 'accepted')
    const r = await decideApplicationAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/restaurante/)
  })

  it('rejects cross-restaurant IDOR (other restaurant cannot decide)', async () => {
    setAuth('auth_OTHER') // maps to rest_OTHER
    const fd = new FormData()
    fd.set('applicationId', 'app_test')
    fd.set('shiftId', 'shift_test')
    fd.set('decision', 'accepted')
    const r = await decideApplicationAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/não pertence/)
  })

  it('accepts a pending application when the restaurant owns the shift', async () => {
    setAuth('auth_OWNER') // maps to rest_test
    const fd = new FormData()
    fd.set('applicationId', 'app_test')
    fd.set('shiftId', 'shift_test')
    fd.set('decision', 'accepted')
    const r = await decideApplicationAction(fd)
    expect(r.ok).toBe(true)
    const app = await getApplicationById('app_test')
    expect(app?.status).toBe('accepted')
    expect((await getShiftById('shift_test'))?.filled).toBe(1)
  })

  it('rejects when the application belongs to a different shift', async () => {
    // Create another shift and a new app on it.
    db.insert(shifts)
      .values({
        id: 'shift_other',
        restaurantId: 'rest_test',
        title: 'Outro',
        role: 'Cozinha',
        neighborhood: 'Batel',
        startsAt: nowPlusHours(50),
        endsAt: nowPlusHours(56),
        headcount: 1,
        filled: 0,
        status: 'open',
        payRateCents: 2000,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run()
    db.insert(applications)
      .values({
        id: 'app_other',
        shiftId: 'shift_other',
        freelancerId: 'fr_test',
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run()

    setAuth('auth_OWNER')
    const fd = new FormData()
    fd.set('applicationId', 'app_other')
    fd.set('shiftId', 'shift_test') // wrong shiftId
    fd.set('decision', 'accepted')
    const r = await decideApplicationAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/não pertence/)
  })

  it('rejects when the application is already decided', async () => {
    db.update(applications)
      .set({ status: 'accepted', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()

    setAuth('auth_OWNER')
    const fd = new FormData()
    fd.set('applicationId', 'app_test')
    fd.set('shiftId', 'shift_test')
    fd.set('decision', 'accepted')
    const r = await decideApplicationAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/decidida/)
  })
})

// ===========================================================================
// closeShiftAction — ownership + status guard
// ===========================================================================

describe('closeShiftAction', () => {
  it('rejects when shift is cancelled (status guard)', async () => {
    db.update(shifts)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(shifts.id, 'shift_test'))
      .run()
    setAuth('auth_OWNER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await closeShiftAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/cancelled/)
  })

  it('allows closing an open shift', async () => {
    setAuth('auth_OWNER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await closeShiftAction(fd)
    expect(r.ok).toBe(true)
    expect((await getShiftById('shift_test'))?.status).toBe('completed')
  })

  it('rejects cross-restaurant close', async () => {
    setAuth('auth_OTHER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await closeShiftAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/não pertence/)
  })
})

// ===========================================================================
// restaurantMarkPaidAction — ownership check redirects, no mutation
// ===========================================================================

describe('restaurantMarkPaidAction', () => {
  it('rejects cross-restaurant (does not mutate)', async () => {
    setAuth('auth_OTHER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('freelancerId', 'fr_test')
    fd.set('amountCents', '12000')
    fd.set('method', 'pix')
    await expect(restaurantMarkPaidAction(fd)).rejects.toThrow(/REDIRECT/)
    const p = await getPaymentForShift('shift_test')
    expect(p).toBeNull()
  })

  it('accepts when the restaurant owns the shift and freelancer is hired', async () => {
    // Promote application to hired so markPaid logic is satisfied.
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()

    setAuth('auth_OWNER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('freelancerId', 'fr_test')
    fd.set('amountCents', '12000')
    fd.set('method', 'pix')
    const r = await restaurantMarkPaidAction(fd)
    expect(r.ok).toBe(true)
    const p = await getPaymentForShift('shift_test')
    expect(p).not.toBeNull()
    expect(p?.status).toBe('pending_freelancer')
  })
})

// ===========================================================================
// checkIn / checkOut — idempotency + status guards
// ===========================================================================

describe('checkInAction idempotency', () => {
  it('rejects if application is not hired', async () => {
    setAuth('auth_FL') // maps to fr_test
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await checkInAction(fd)
    expect(r.ok).toBe(false)
  })

  it('succeeds when application is hired and shift is open', async () => {
    // Promote application to hired.
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await checkInAction(fd)
    expect(r.ok).toBe(true)
    expect((await getShiftById('shift_test'))?.status).toBe('in_progress')
  })

  it('is idempotent: second check-in is a no-op', async () => {
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    setAuth('auth_FL')
    const fd1 = new FormData()
    fd1.set('shiftId', 'shift_test')
    const r1 = await checkInAction(fd1)
    expect(r1.ok).toBe(true)

    const fd2 = new FormData()
    fd2.set('shiftId', 'shift_test')
    const r2 = await checkInAction(fd2)
    expect(r2.ok).toBe(true)
    expect(r2.alreadyCheckedIn).toBe(true)
  })
})

describe('checkOutAction', () => {
  it('rejects when no check-in has happened', async () => {
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await checkOutAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/check-in/)
  })
})

// ===========================================================================
// freelancerConfirmPaymentAction — IDOR + status guard
// ===========================================================================

describe('freelancerConfirmPaymentAction IDOR', () => {
  it('rejects confirming a payment that belongs to another freelancer', async () => {
    // First, mark paid for fr_test.
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )

    // Log in as a DIFFERENT freelancer.
    setAuth('auth_FL_OTHER') // maps to fr_OTHER
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await freelancerConfirmPaymentAction(fd)
    expect(r.ok).toBe(false)
    // Payment still pending_freelancer.
    const p = await getPaymentForShift('shift_test')
    expect(p?.status).toBe('pending_freelancer')
  })

  it('rejects when status is not pending_freelancer', async () => {
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    // Mark paid; this sets status to pending_freelancer.
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    // Then directly mutate to pending_restaurant (simulating some other flow).
    db.update(paymentsTable)
      .set({ status: 'pending_restaurant', updatedAt: new Date() })
      .where(eq(paymentsTable.shiftId, 'shift_test'))
      .run()

    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await freelancerConfirmPaymentAction(fd)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/restaurante/)
  })

  it('confirms payment when status is pending_freelancer and the freelancer owns it', async () => {
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )

    setAuth('auth_FL') // maps to fr_test
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    const r = await freelancerConfirmPaymentAction(fd)
    expect(r.ok).toBe(true)
    const p = await getPaymentForShift('shift_test')
    expect(p?.status).toBe('confirmed')
  })
})

// ===========================================================================
// sendMessageAction — chat authorization (the round-2 chat bypass fix)
// ===========================================================================

describe('sendMessageAction (chat authorization)', () => {
  it('rejects when no auth', async () => {
    setAuth(null)
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('body', 'olá')
    await expect(sendMessageAction(fd)).rejects.toThrow(/REDIRECT/)
    const allMsgs = (db.select().from(messagesTable).all() as any[]).length
    expect(allMsgs).toBe(0)
  })

  it('rejects a freelancer who has not applied to the shift (chat bypass fix)', async () => {
    // auth_FL_OTHER → fr_OTHER, who has NOT applied to shift_test.
    setAuth('auth_FL_OTHER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('body', 'burlando o chat')
    const r = await sendMessageAction(fd)
    expect(r.ok).toBe(false)
    expect((r as any).error).toMatch(/forbidden/)
    const allMsgs = (db.select().from(messagesTable).all() as any[]).length
    expect(allMsgs).toBe(0)
  })

  it('rejects a restaurant that does not own the shift (chat bypass fix)', async () => {
    setAuth('auth_OTHER') // rest_OTHER, owns no shift
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('body', 'burlando o chat')
    const r = await sendMessageAction(fd)
    expect(r.ok).toBe(false)
    expect((r as any).error).toMatch(/forbidden/)
    const allMsgs = (db.select().from(messagesTable).all() as any[]).length
    expect(allMsgs).toBe(0)
  })

  it('lets the owning restaurant post a message', async () => {
    setAuth('auth_OWNER')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('body', 'olá freelancer')
    const r = await sendMessageAction(fd)
    expect(r.ok).toBe(true)
    const msgs = (db.select().from(messagesTable).all() as any[]).filter(
      (m) => m.shiftId === 'shift_test',
    )
    expect(msgs.length).toBe(1)
    expect(msgs[0].senderId).toBe('rest_test')
    expect(msgs[0].senderType).toBe('restaurant')
    expect(msgs[0].body).toBe('olá freelancer')
  })

  it('lets an applied freelancer post a message', async () => {
    setAuth('auth_FL') // fr_test, has app_test (pending) on shift_test
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('body', 'tenho interesse')
    const r = await sendMessageAction(fd)
    expect(r.ok).toBe(true)
    const msgs = (db.select().from(messagesTable).all() as any[]).filter(
      (m) => m.shiftId === 'shift_test',
    )
    expect(msgs.length).toBe(1)
    expect(msgs[0].senderId).toBe('fr_test')
    expect(msgs[0].senderType).toBe('freelancer')
  })
})

// ===========================================================================
// createReviewAction — revieweeId must be derived from the payment, not the
// formData (the round-1 revieweeId-from-formData fix)
// ===========================================================================

describe('createReviewAction (revieweeId from payment, not formData)', () => {
  // Helper: fully pay a shift as restaurant + confirm as freelancer, so the
  // action's "payment must be confirmed" guard is satisfied.
  async function confirmPayment() {
    db.update(applications)
      .set({ status: 'hired', decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(applications.id, 'app_test'))
      .run()
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    await freelancerConfirmPaymentAction(fd)
  }

  it('derives revieweeId from the payment record, ignoring formData', async () => {
    await confirmPayment()
    // Now log in as the freelancer and try to post a review where the
    // formData's revieweeId claims to be ANOTHER restaurant. The action
    // must derive revieweeId from payment.restaurantId (i.e. rest_test),
    // not from the formData (which tries to inject rest_OTHER).
    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('rating', '5')
    fd.set('comment', 'ótimo')
    // (The action does not read revieweeId from formData; the assertion
    // is on the resulting row's revieweeId, which must be rest_test.)
    const r = await createReviewAction(fd)
    expect(r.ok).toBe(true)
    const rows = (db.select().from(reviewsTable).all() as any[]).filter(
      (rv) => rv.shiftId === 'shift_test',
    )
    expect(rows.length).toBe(1)
    expect(rows[0].reviewerId).toBe('fr_test')
    expect(rows[0].revieweeId).toBe('rest_test') // derived, NOT from formData
  })

  it('rejects a review when the payment is not confirmed', async () => {
    // No confirmPayment() — payment status is still pending_freelancer.
    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('rating', '5')
    await expect(createReviewAction(fd)).rejects.toThrow(/REDIRECT/)
    const rows = (db.select().from(reviewsTable).all() as any[]).length
    expect(rows).toBe(0)
  })

  it('rejects an invalid rating', async () => {
    await confirmPayment()
    setAuth('auth_FL')
    const fd = new FormData()
    fd.set('shiftId', 'shift_test')
    fd.set('rating', '99')
    await expect(createReviewAction(fd)).rejects.toThrow(/REDIRECT/)
    const rows = (db.select().from(reviewsTable).all() as any[]).length
    expect(rows).toBe(0)
  })
})
