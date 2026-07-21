import { NextResponse } from 'next/server'

import { and, eq, gt } from 'drizzle-orm'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { invites, shifts } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

export async function POST(req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  const body = (await req.json()) as {
    shiftId?: string
    freelancerId?: string
  }
  if (!body.shiftId || !body.freelancerId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  // Verify the shift belongs to this restaurant before mutating.
  const shiftRows = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(
      and(
        eq(shifts.id, body.shiftId),
        eq(shifts.restaurantId, auth.data.restaurant.id),
      ),
    )
    .limit(1)
  if (!shiftRows.length) {
    return NextResponse.json(
      { error: 'shift_not_found_or_not_yours' },
      { status: 404 },
    )
  }

  const now = new Date()
  await db
    .update(invites)
    .set({ status: 'canceled', expiresAt: now })
    .where(
      and(
        eq(invites.restaurantId, auth.data.restaurant.id),
        eq(invites.shiftId, body.shiftId),
        eq(invites.freelancerId, body.freelancerId),
        eq(invites.status, 'sent'),
        gt(invites.expiresAt, now),
      ),
    )

  return NextResponse.json({ ok: true })
}
