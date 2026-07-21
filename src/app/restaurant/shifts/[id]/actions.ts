'use server'

import { revalidatePath } from 'next/cache'

import {
  decideApplication,
  getApplicationById,
  getProfileForAuthUser,
  getShiftById,
  incrementShiftFilled,
  updateShiftStatus,
} from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'

async function getAuthedRestaurant() {
  const user = await tryGetAuthUser()
  if (!user) return null
  const profile = await getProfileForAuthUser(user.id)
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

  // Ownership + consistency checks (defense in depth):
  //   1. The shift must belong to this restaurant.
  //   2. The application must exist and belong to that shift.
  const shift = await getShiftById(shiftId)
  if (!shift || shift.restaurantId !== profile.row.id) {
    return { ok: false, error: 'Plantão não encontrado ou não pertence a você' }
  }
  const app = await getApplicationById(applicationId)
  if (!app || app.shiftId !== shiftId) {
    return { ok: false, error: 'Candidatura não pertence a esse plantão' }
  }
  if (app.status !== 'pending') {
    return { ok: false, error: 'Candidatura já decidida' }
  }
  if (decision === 'accepted' && shift.filled >= shift.headcount) {
    return {
      ok: false,
      error: 'Plantão já está com todas as vagas preenchidas',
    }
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
  // Status guard: only allow closing shifts that are in_progress or open.
  if (shift.status !== 'in_progress' && shift.status !== 'open') {
    return {
      ok: false,
      error: `Não é possível fechar um plantão com status "${shift.status}"`,
    }
  }

  await updateShiftStatus(shiftId, 'completed')
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  return { ok: true }
}
