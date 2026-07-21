import { NextResponse } from 'next/server'

import { db } from '@/db/client'
import { ensureDbReady } from '@/db/init'
import { favorites } from '@/db/schema'
import { requireRestaurant } from '@/supabase/api-auth'

function makeId(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`
}

export async function POST(req: Request) {
  await ensureDbReady()
  const auth = await requireRestaurant()
  if (!auth.ok) return auth.response

  const body = (await req.json()) as {
    freelancerId?: string
  }
  if (!body.freelancerId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  // restaurantId comes from auth, NEVER from body.
  const id = makeId('fav')
  await db
    .insert(favorites)
    .values({
      id,
      restaurantId: auth.data.restaurant.id,
      freelancerId: body.freelancerId,
      createdAt: new Date(),
    })
    .onConflictDoNothing()

  return NextResponse.json({ ok: true })
}
