import { NextResponse } from 'next/server'

import { db } from '@/db/client'
import { messages } from '@/db/schema'
import { asc, eq } from 'drizzle-orm'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.shiftId, id))
    .orderBy(asc(messages.createdAt))
  return NextResponse.json({ messages: rows })
}
