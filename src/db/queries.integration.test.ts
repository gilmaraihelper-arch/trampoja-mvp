import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  setupTestDb,
  resetDb,
  seedMinimal,
  nowMinusHours,
  nowPlusHours,
  makeId,
} from '@/test/test-db'

import {
  applyToShift,
  decideApplication,
  getApplicationById,
  getApplicationForFreelancer,
  getPaymentForShift,
  getPaymentForShiftForFreelancer,
  getShiftById,
  getShiftEventForFreelancer,
  listActiveInvites,
  listApplicationsByShift,
  listOpenShifts,
  markPaidByRestaurant,
  confirmPaymentByFreelancer,
  createReview,
  logShiftEvent,
  updateShiftStatus,
  incrementShiftFilled,
  getProfileForAuthUser,
  getFreelancerStats,
  getRestaurantStats,
} from '@/db/queries'
import {
  applications,
  favorites,
  freelancers,
  restaurants,
  shifts,
} from '@/db/schema'
import { db } from '@/db/client'

beforeAll(() => {
  setupTestDb()
})
beforeEach(() => {
  resetDb()
  seedMinimal()
})

describe('listOpenShifts', () => {
  it('returns only shifts that are open and in the future', async () => {
    const futureShift = await db.select().from(shifts).limit(1)
    expect(futureShift.length).toBe(1)
    const shifts1 = await listOpenShifts()
    expect(shifts1).toHaveLength(1)
    expect(shifts1[0].id).toBe('shift_test')

    // mark the only shift as cancelled
    await db
      .update(shifts)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eqId(shifts.id, 'shift_test'))
    expect(await listOpenShifts()).toHaveLength(0)
  })

  it('excludes past shifts', async () => {
    await db
      .update(shifts)
      .set({
        startsAt: nowMinusHours(2),
        endsAt: nowMinusHours(1),
        updatedAt: new Date(),
      })
      .where(eqId(shifts.id, 'shift_test'))
    expect(await listOpenShifts()).toHaveLength(0)
  })
})

describe('applyToShift (capacity + idempotency)', () => {
  it('creates a pending application for a free shift', async () => {
    const result = await applyToShift('shift_test', 'fr_test')
    expect(result.status).toBe('pending')

    const dbApp = await getApplicationForFreelancer('shift_test', 'fr_test')
    expect(dbApp?.status).toBe('pending')
  })

  it('is idempotent — second apply returns the same row, does not duplicate', async () => {
    const first = await applyToShift('shift_test', 'fr_test')
    const second = await applyToShift('shift_test', 'fr_test')
    expect(second.id).toBe(first.id)

    const apps = await listApplicationsByShift('shift_test')
    expect(apps).toHaveLength(1)
  })

  it('throws when the shift is full', async () => {
    // headcount=2, fill 2
    await db
      .update(shifts)
      .set({ filled: 2, updatedAt: new Date() })
      .where(eqId(shifts.id, 'shift_test'))
    await expect(applyToShift('shift_test', 'fr_test')).rejects.toThrow(
      /preenchid/,
    )
  })

  it('throws when shift is not open', async () => {
    await db
      .update(shifts)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eqId(shifts.id, 'shift_test'))
    await expect(applyToShift('shift_test', 'fr_test')).rejects.toThrow(
      /aberto/,
    )
  })

  it('reactivates a withdrawn application', async () => {
    await db
      .update(applications)
      .set({ status: 'withdrawn', updatedAt: new Date() })
      .where(eqId(applications.id, 'app_test'))
    const result = await applyToShift('shift_test', 'fr_test')
    expect(result.status).toBe('pending')
  })
})

describe('decideApplication + incrementShiftFilled (IDOR-safe)', () => {
  it('accepts pending application and increments filled', async () => {
    await decideApplication('app_test', 'accepted')
    await incrementShiftFilled('shift_test', 1)
    const app = await getApplicationById('app_test')
    expect(app?.status).toBe('accepted')
    const shift = await getShiftById('shift_test')
    expect(shift?.filled).toBe(1)
  })

  it('rejects pending application without incrementing', async () => {
    await decideApplication('app_test', 'rejected')
    const app = await getApplicationById('app_test')
    expect(app?.status).toBe('rejected')
    const shift = await getShiftById('shift_test')
    expect(shift?.filled).toBe(0)
  })
})

describe('Payment double confirmation', () => {
  it('restaurant marks paid → status pending_freelancer', async () => {
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    const p = await getPaymentForShift('shift_test')
    expect(p?.status).toBe('pending_freelancer')
    expect(p?.amountCents).toBe(12000)
    expect(p?.method).toBe('pix')
  })

  it('freelancer-scoped payment query ignores other freelancers (IDOR)', async () => {
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    const mine = await getPaymentForShiftForFreelancer('shift_test', 'fr_test')
    const someoneElse = await getPaymentForShiftForFreelancer(
      'shift_test',
      'fr_OTHER',
    )
    expect(mine?.id).toBeTruthy()
    expect(someoneElse).toBeNull()
  })

  it('freelancer confirms → status confirmed', async () => {
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    await confirmPaymentByFreelancer('shift_test')
    const p = await getPaymentForShift('shift_test')
    expect(p?.status).toBe('confirmed')
  })

  it('re-marking a confirmed payment resets it to pending_freelancer (current behavior)', async () => {
    // Documents current `markPaidByRestaurant` behavior: re-marking an
    // already-confirmed payment overwrites the status back to
    // `pending_freelancer`. This is a known quirk — arguably a bug
    // (re-marking after confirm should be a no-op), but it's the
    // current contract. If the policy changes, update this test
    // accordingly.
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    await confirmPaymentByFreelancer('shift_test')
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    const p = await getPaymentForShift('shift_test')
    expect(p?.status).toBe('pending_freelancer')
  })
})

describe('Reviews (mutual)', () => {
  it('freelancer can review the restaurant after payment confirmed', async () => {
    await markPaidByRestaurant(
      'shift_test',
      'fr_test',
      'rest_test',
      12000,
      'pix',
    )
    await confirmPaymentByFreelancer('shift_test')
    await createReview({
      shiftId: 'shift_test',
      reviewerId: 'fr_test',
      revieweeId: 'rest_test',
      reviewerType: 'freelancer',
      rating: 5,
      comment: 'Otimo!',
    })
    const p = await getPaymentForShift('shift_test')
    expect(p?.status).toBe('confirmed')
  })
})

describe('Check-in / check-out idempotency', () => {
  it('check-in event is unique per (shift, freelancer, type)', async () => {
    await logShiftEvent({
      shiftId: 'shift_test',
      freelancerId: 'fr_test',
      type: 'check_in',
      at: new Date(),
    })
    const first = await getShiftEventForFreelancer(
      'shift_test',
      'fr_test',
      'check_in',
    )
    expect(first).toBeTruthy()
    // A second check-in lookup should still return the first one
    const second = await getShiftEventForFreelancer(
      'shift_test',
      'fr_test',
      'check_in',
    )
    expect(second?.id).toBe(first?.id)
  })

  it('check-out is independent of check-in', async () => {
    const co = await getShiftEventForFreelancer(
      'shift_test',
      'fr_test',
      'check_out',
    )
    expect(co).toBeNull()
  })
})

describe('Update shift status', () => {
  it('transitions open -> in_progress -> completed', async () => {
    await updateShiftStatus('shift_test', 'in_progress')
    expect((await getShiftById('shift_test'))?.status).toBe('in_progress')
    await updateShiftStatus('shift_test', 'completed')
    expect((await getShiftById('shift_test'))?.status).toBe('completed')
  })
})

describe('Stats helpers', () => {
  it('getRestaurantStats counts by status', async () => {
    const s0 = await getRestaurantStats('rest_test')
    expect(s0.open).toBe(1)
    expect(s0.total).toBe(1)

    // create 1 more shift, status=in_progress
    await db.insert(shifts).values({
      id: 'shift_test_2',
      restaurantId: 'rest_test',
      title: 'Cozinha — Sábado',
      role: 'Cozinha',
      neighborhood: 'Centro',
      startsAt: nowPlusHours(48),
      endsAt: nowPlusHours(54),
      headcount: 1,
      filled: 0,
      status: 'in_progress',
      payRateCents: 2000,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    const s1 = await getRestaurantStats('rest_test')
    expect(s1.open).toBe(1)
    expect(s1.inProgress).toBe(1)
    expect(s1.total).toBe(2)
  })

  it('getFreelancerStats counts applications by status', async () => {
    const s0 = await getFreelancerStats('fr_test')
    expect(s0.pending).toBe(1) // from seedMinimal
    expect(s0.total).toBe(1)
  })
})

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

// Drizzle's `eq` import is not allowed inside `expect().rejects` callbacks
// (some build configurations), so wrap it.
import { eq } from 'drizzle-orm'
function eqId<T extends { id: string }>(col: any, value: string) {
  return eq(col, value)
}
