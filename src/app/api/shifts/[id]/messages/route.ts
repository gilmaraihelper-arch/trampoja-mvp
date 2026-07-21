import { NextResponse } from 'next/server'

import { db } from '@/db/client'
import { applications, messages, shifts } from '@/db/schema'
import { and, asc, eq, or } from 'drizzle-orm'

import { tryGetAuthUser } from '@/supabase/helpers'
import { getProfileForAuthUser } from '@/db/queries'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: shiftId } = await params

  // Auth: must be signed in
  const user = await tryGetAuthUser()
  if (!user) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  }
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) {
    return NextResponse.json({ error: 'no_profile' }, { status: 403 })
  }

  // Authorization: must be a participant in the shift
  //   - if restaurant: must own the shift
  //   - if freelancer: must have an application (any status) on the shift
  const shift = await db
    .select()
    .from(shifts)
    .where(eq(shifts.id, shiftId))
    .limit(1)
  if (!shift.length) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  if (profile.type === 'restaurant') {
    if (shift[0].restaurantId !== profile.row.id) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 })
    }
  } else {
    const app = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.shiftId, shiftId),
          eq(applications.freelancerId, profile.row.id),
        ),
      )
      .limit(1)
    if (!app.length) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 })
    }
  }

  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.shiftId, shiftId))
    .orderBy(asc(messages.createdAt))
  return NextResponse.json({ messages: rows })
}
