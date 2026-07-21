import { NextResponse } from 'next/server'

import { and, eq, gt, inArray } from 'drizzle-orm'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { invites, shifts } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

function makeId(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`
}

export async function POST(req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  const body = (await req.json()) as {
    shiftId?: string
    freelancerIds?: string[]
  }
  if (!body.shiftId || !body.freelancerIds?.length) {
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
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000)

  const existing = await db
    .select({ freelancerId: invites.freelancerId })
    .from(invites)
    .where(
      and(
        eq(invites.shiftId, shiftId),
        inArray(invites.freelancerId, body.freelancerIds),
        gt(invites.expiresAt, now),
      ),
    )

  const already = new Set(existing.map((e) => e.freelancerId))
  const toCreate = body.freelancerIds.filter((id) => !already.has(id))

  if (!toCreate.length) {
    return NextResponse.json({
      ok: true,
      created: 0,
      skipped: body.freelancerIds.length,
      expiresAt,
    })
  }

  await db
    .insert(invites)
    .values(
      toCreate.map((freelancerId) => ({
        id: makeId('inv'),
        restaurantId,
        shiftId,
        freelancerId,
        status: 'sent',
        expiresAt,
        createdAt: now,
      })),
    )
    .onConflictDoUpdate({
      target: [invites.shiftId, invites.freelancerId],
      set: {
        restaurantId,
        status: 'sent',
        expiresAt,
        createdAt: now,
      },
    })

  return NextResponse.json({
    ok: true,
    created: toCreate.length,
    skipped: body.freelancerIds.length - toCreate.length,
    expiresAt,
  })
}
