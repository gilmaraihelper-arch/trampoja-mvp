'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { db } from '@/db/client'
import { messages } from '@/db/schema'
import { tryGetAuthUser } from '@/supabase/helpers'
import {
  getProfileForAuthUser,
  getShiftById,
  getApplicationForFreelancer,
} from '@/db/queries'

function genId(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
}

export async function sendMessageAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const body = String(formData.get('body') || '').trim()
  if (!shiftId || !body) return { ok: false, error: 'invalid' }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) return { ok: false, error: 'no_profile' }

  // Authorization: must be a participant in the shift.
  //   - restaurant: must own the shift
  //   - freelancer: must have an application (any status) on the shift
  const shift = await getShiftById(shiftId)
  if (!shift) return { ok: false, error: 'shift_not_found' }
  if (profile.type === 'restaurant') {
    if (shift.restaurantId !== profile.row.id) {
      return { ok: false, error: 'forbidden' }
    }
  } else {
    const app = await getApplicationForFreelancer(shiftId, profile.row.id)
    if (!app) return { ok: false, error: 'forbidden' }
  }

  const id = genId('msg')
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
