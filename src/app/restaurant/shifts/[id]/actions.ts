'use server'

import { revalidatePath } from 'next/cache'

import {
  decideApplication,
  getProfileForAuthUser,
  incrementShiftFilled,
  updateShiftStatus,
} from '@/db/queries'
import { createClient } from '@/supabase/server'

export async function decideApplicationAction(formData: FormData) {
  const applicationId = String(formData.get('applicationId') || '')
  const decision = String(formData.get('decision') || '') as
    | 'accepted'
    | 'rejected'
  const shiftId = String(formData.get('shiftId') || '')
  if (!applicationId || (decision !== 'accepted' && decision !== 'rejected')) {
    return { ok: false, error: 'Parâmetros inválidos' }
  }

  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) return { ok: false, error: 'Não autenticado' }
  const authUserId = (claims.claims as any).sub as string
  const profile = await getProfileForAuthUser(authUserId)
  if (!profile || profile.type !== 'restaurant') {
    return { ok: false, error: 'Acesso restrito a restaurantes' }
  }

  await decideApplication(applicationId, decision)
  if (decision === 'accepted') {
    await incrementShiftFilled(shiftId, 1)
  }
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  revalidatePath('/gigs')
  return { ok: true }
}

export async function closeShiftAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  if (!shiftId) return { ok: false, error: 'shiftId required' }
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) return { ok: false, error: 'Não autenticado' }
  const profile = await getProfileForAuthUser(
    (claims.claims as any).sub as string,
  )
  if (!profile || profile.type !== 'restaurant')
    return { ok: false, error: 'Acesso restrito a restaurantes' }
  await updateShiftStatus(shiftId, 'completed')
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  return { ok: true }
}
