'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import {
  confirmPaymentByFreelancer,
  createReview,
  getApplicationForFreelancer,
  getPaymentForShift,
  getProfileForAuthUser,
  logShiftEvent,
  updateShiftStatus,
} from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'

// ===========================================================================
// Check-in / Check-out
// ===========================================================================

export async function checkInAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const lat = String(formData.get('lat') || '')
  const lng = String(formData.get('lng') || '')
  if (!shiftId) return { ok: false, error: 'shiftId required' }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'freelancer') {
    return { ok: false, error: 'Apenas freelancers podem fazer check-in.' }
  }
  const app = await getApplicationForFreelancer(shiftId, profile.row.id)
  if (!app || (app.status !== 'hired' && app.status !== 'accepted')) {
    return { ok: false, error: 'Você não está contratado para esse turno.' }
  }

  await logShiftEvent({
    shiftId,
    freelancerId: profile.row.id,
    type: 'check_in',
    at: new Date(),
    lat: lat ? parseFloat(lat) : null,
    lng: lng ? parseFloat(lng) : null,
  })
  await updateShiftStatus(shiftId, 'in_progress')
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath('/me')
  return { ok: true }
}

export async function checkOutAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const lat = String(formData.get('lat') || '')
  const lng = String(formData.get('lng') || '')
  if (!shiftId) return { ok: false, error: 'shiftId required' }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'freelancer') {
    return { ok: false, error: 'Apenas freelancers podem fazer check-out.' }
  }
  const app = await getApplicationForFreelancer(shiftId, profile.row.id)
  if (!app || (app.status !== 'hired' && app.status !== 'accepted')) {
    return { ok: false, error: 'Você não está contratado para esse turno.' }
  }

  await logShiftEvent({
    shiftId,
    freelancerId: profile.row.id,
    type: 'check_out',
    at: new Date(),
    lat: lat ? parseFloat(lat) : null,
    lng: lng ? parseFloat(lng) : null,
  })
  await updateShiftStatus(shiftId, 'completed')
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath('/me')
  return { ok: true }
}

// ===========================================================================
// Payment: freelancer confirms receipt
// ===========================================================================

export async function freelancerConfirmPaymentAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  if (!shiftId) return { ok: false, error: 'shiftId required' }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'freelancer') {
    return { ok: false, error: 'Acesso restrito a freelancers' }
  }

  const existing = await getPaymentForShift(shiftId)
  if (!existing) {
    return { ok: false, error: 'Restaurante ainda não marcou como pago.' }
  }
  if (existing.status === 'confirmed') {
    return { ok: false, error: 'Pagamento já confirmado.' }
  }
  if (existing.status === 'disputed') {
    return { ok: false, error: 'Pagamento em disputa.' }
  }

  await confirmPaymentByFreelancer(shiftId)
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath('/me/payments')
  revalidatePath('/restaurant/payments')
  return { ok: true }
}

// ===========================================================================
// Reviews
// ===========================================================================

export async function createReviewAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const revieweeId = String(formData.get('revieweeId') || '')
  const rating = parseInt(String(formData.get('rating') || '0'), 10)
  const comment = String(formData.get('comment') || '').trim() || null
  if (!shiftId || !revieweeId || rating < 1 || rating > 5) {
    redirect(`/me/shifts/${shiftId}?error=invalid_review`)
  }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) {
    redirect(`/me/shifts/${shiftId}?error=no_profile`)
  }

  // payment must be confirmed to allow review
  const payment = await getPaymentForShift(shiftId)
  if (!payment || payment.status !== 'confirmed') {
    redirect(`/me/shifts/${shiftId}?error=payment_not_confirmed`)
  }

  const reviewerType =
    profile.type === 'freelancer' ? 'freelancer' : 'restaurant'
  await createReview({
    shiftId,
    reviewerId: profile.row.id,
    revieweeId,
    reviewerType,
    rating,
    comment,
  })
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath(`/restaurant/shifts/${shiftId}`)
  return { ok: true }
}
