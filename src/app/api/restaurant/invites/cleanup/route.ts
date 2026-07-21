import { NextResponse } from 'next/server'

import { and, eq, lt } from 'drizzle-orm'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { invites } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

export async function POST(_req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  const now = new Date()

  // Mark expired invites for THIS restaurant only.
  await db
    .update(invites)
    .set({ status: 'expired' })
    .where(
      and(
        eq(invites.restaurantId, auth.data.restaurant.id),
        lt(invites.expiresAt, now),
      ),
    )

  return NextResponse.json({ ok: true })
}
