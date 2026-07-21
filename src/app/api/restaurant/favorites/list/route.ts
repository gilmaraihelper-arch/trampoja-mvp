import { NextResponse } from 'next/server'

import { eq } from 'drizzle-orm'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { favorites } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

export async function GET(_req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  const rows = await db
    .select()
    .from(favorites)
    .where(eq(favorites.restaurantId, auth.data.restaurant.id))

  return NextResponse.json({ ok: true, favorites: rows })
}
