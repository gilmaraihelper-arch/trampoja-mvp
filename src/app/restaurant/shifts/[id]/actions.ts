'use server'

import { revalidatePath } from 'next/cache'

import {
  decideApplication,
  getApplicationForFreelancer,
  getProfileForAuthUser,
  getShiftById,
  incrementShiftFilled,
  updateShiftStatus,
} from '@/db/queries'
import { createClient } from '@/supabase/server'

async function getAuthedRestaurant() {
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) return null
  const profile = await getProfileForAuthUser(
    (claims.claims as any).sub as string,
  )
  if (!profile || profile.type !== 'restaurant') return null
  return profile
}

export async function decideApplicationAction(formData: FormData) {
  const applicationId = String(formData.get('applicationId') || '')
  const decision = String(formData.get('decision') || '') as
    | 'accepted'
    | 'rejected'
  const shiftId = String(formData.get('shiftId') || '')
  if (!applicationId || (decision !== 'accepted' && decision !== 'rejected')) {
    return { ok: false, error: 'Parâmetros inválidos' }
  }

  const profile = await getAuthedRestaurant()
  if (!profile) return { ok: false, error: 'Acesso restrito a restaurantes' }

  // Ownership check: this restaurant must own the shift being decided on.
  const shift = await getShiftById(shiftId)
  if (!shift || shift.restaurantId !== profile.row.id) {
    return { ok: false, error: 'Plantão não encontrado ou não pertence a você' }
  }
  // Also: the application must belong to this shift (defense in depth).
  const app = await getApplicationForFreelancer(shiftId, '')
  // We need a different lookup — query applications by id directly.
  // For now, sanity-check the freelancerId matches the shift; the
  // decideApplication query is by id+decision, so if the id exists
  // for a different shift we'd already be in trouble. Add a fetch:
  const { db } = await import('@/db/client')
  const { applications } = await import('@/db/schema')
  const { eq } = await import('drizzle-orm')
  const appRow = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1)
  if (!appRow.length || appRow[0].shiftId !== shiftId) {
    return { ok: false, error: 'Candidatura não pertence a esse plantão' }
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

  const profile = await getAuthedRestaurant()
  if (!profile) return { ok: false, error: 'Acesso restrito a restaurantes' }

  const shift = await getShiftById(shiftId)
  if (!shift || shift.restaurantId !== profile.row.id) {
    return { ok: false, error: 'Plantão não encontrado ou não pertence a você' }
  }

  await updateShiftStatus(shiftId, 'completed')
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  return { ok: true }
}
