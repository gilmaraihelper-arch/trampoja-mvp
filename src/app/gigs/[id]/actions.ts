'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { applyToShift, getProfileForAuthUser } from '@/db/queries'
import { createClient } from '@/supabase/server'

export async function applyAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const message = String(formData.get('message') || '').trim() || undefined
  if (!shiftId) {
    return { ok: false, error: 'shiftId required' }
  }

  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) {
    redirect(`/auth/login?next=/gigs/${shiftId}`)
  }
  const authUserId = (claims.claims as any).sub as string

  const profile = await getProfileForAuthUser(authUserId)
  if (!profile) {
    redirect('/onboarding/freelancer')
  }
  if (profile.type !== 'freelancer') {
    return { ok: false, error: 'Você precisa estar logado como freelancer' }
  }

  try {
    await applyToShift(shiftId, profile.row.id, message)
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Erro ao se candidatar',
    }
  }
  revalidatePath(`/gigs/${shiftId}`)
  revalidatePath('/me/applications')
  return { ok: true }
}
