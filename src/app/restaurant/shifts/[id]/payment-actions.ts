'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { getProfileForAuthUser, markPaidByRestaurant } from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'

export async function restaurantMarkPaidAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const freelancerId = String(formData.get('freelancerId') || '')
  const amountStr = String(formData.get('amountCents') || '0')
  const method = String(formData.get('method') || 'pix') as
    | 'pix'
    | 'cash'
    | 'other'
  if (!shiftId || !freelancerId) {
    redirect(`/restaurant/shifts/${shiftId}?error=invalid_payment`)
  }
  const amountCents = parseInt(amountStr, 10) || 0

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'restaurant') {
    redirect('/auth/login')
  }

  await markPaidByRestaurant(
    shiftId,
    freelancerId,
    profile.row.id,
    amountCents,
    method,
  )
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  revalidatePath('/restaurant/payments')
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath('/me/payments')
  return { ok: true }
}
