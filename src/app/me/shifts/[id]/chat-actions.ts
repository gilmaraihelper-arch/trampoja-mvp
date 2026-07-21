'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db } from '@/db/client'
import { messages } from '@/db/schema'
import { tryGetAuthUser } from '@/supabase/helpers'
import { getProfileForAuthUser } from '@/db/queries'

export async function sendMessageAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const body = String(formData.get('body') || '').trim()
  if (!shiftId || !body) return { ok: false, error: 'invalid' }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) return { ok: false, error: 'no profile' }

  const id = `msg_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
  const now = new Date()
  await db.insert(messages).values({
    id,
    shiftId,
    senderId: profile.row.id,
    senderType: profile.type,
    body: body.slice(0, 1000),
    createdAt: now,
  })
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  return { ok: true }
}
