import { NextResponse } from 'next/server'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { and, eq, gt } from 'drizzle-orm'

import { invites, shifts } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

function makeId(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`
}

export async function POST(req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  // The restaurantId is taken from the authenticated profile, NEVER from
  // the request body — that was the source of the IDOR.
  const body = (await req.json()) as {
    shiftId?: string
    freelancerId?: string
  }
  if (!body.shiftId || !body.freelancerId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  // Verify the shift belongs to this restaurant.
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

  const restaurantId = auth.data.restaurant.id
  const shiftId = body.shiftId
  const freelancerId = body.freelancerId
  const now = new Date()

  // If there is already an active invite, do nothing.
  const activeExisting = await db
    .select({ id: invites.id })
    .from(invites)
    .where(
      and(
        eq(invites.shiftId, shiftId),
        eq(invites.freelancerId, freelancerId),
        eq(invites.status, 'sent'),
        gt(invites.expiresAt, now),
      ),
    )
    .limit(1)
  if (activeExisting.length) {
    return NextResponse.json({ ok: true, alreadyInvited: true })
  }

  // Reuse the same row when possible (unique per shift+freelancer).
  const existingAny = await db
    .select({ id: invites.id, status: invites.status })
    .from(invites)
    .where(
      and(eq(invites.shiftId, shiftId), eq(invites.freelancerId, freelancerId)),
    )
    .limit(1)

  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000)

  if (existingAny.length) {
    const row = existingAny[0]
    if (row.status === 'accepted') {
      return NextResponse.json(
        { ok: false, error: 'already_accepted' },
        { status: 409 },
      )
    }
    await db
      .update(invites)
      .set({
        restaurantId,
        status: 'sent',
        expiresAt,
        createdAt: now,
      })
      .where(eq(invites.id, row.id))
    return NextResponse.json({ ok: true, expiresAt })
  }

  const id = makeId('inv')
  await db.insert(invites).values({
    id,
    restaurantId,
    shiftId,
    freelancerId,
    status: 'sent',
    expiresAt,
    createdAt: now,
  })
  return NextResponse.json({ ok: true, expiresAt })
}
