import { NextResponse } from 'next/server'

import { and, eq } from 'drizzle-orm'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { invites } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

export async function GET(req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  // Always scope to the authenticated restaurant; never trust a query param.
  const { searchParams } = new URL(req.url)
  const shiftId = searchParams.get('shiftId')

  const rows = shiftId
    ? await db
        .select()
        .from(invites)
        .where(
          and(
            eq(invites.restaurantId, auth.data.restaurant.id),
            eq(invites.shiftId, shiftId),
          ),
        )
    : await db
        .select()
        .from(invites)
        .where(eq(invites.restaurantId, auth.data.restaurant.id))

  return NextResponse.json({ ok: true, invites: rows })
}
