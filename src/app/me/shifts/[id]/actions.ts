'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import {
  confirmPaymentByFreelancer,
  createReview,
  getApplicationForFreelancer,
  getPaymentForShift,
  getPaymentForShiftForFreelancer,
  getProfileForAuthUser,
  getShiftById,
  getShiftEventForFreelancer,
  logShiftEvent,
  updateShiftStatus,
} from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'

// ===========================================================================
// Check-in / Check-out
//
// Idempotent: re-running check-in on the same shift is a no-op. Status
// guards prevent check-in on cancelled or completed shifts.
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
  if (!app || app.status !== 'hired') {
    return {
      ok: false,
      error: 'Você não está contratado (status hired) para esse turno.',
    }
  }
  const shift = await getShiftById(shiftId)
  if (!shift) return { ok: false, error: 'Plantão não encontrado' }
  if (shift.status !== 'open' && shift.status !== 'in_progress') {
    return {
      ok: false,
      error: `Não é possível fazer check-in com status "${shift.status}"`,
    }
  }
  // Idempotency
  const existing = await getShiftEventForFreelancer(
    shiftId,
    profile.row.id,
    'check_in',
  )
  if (existing) {
    return { ok: true, alreadyCheckedIn: true }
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
  if (!app || app.status !== 'hired') {
    return {
      ok: false,
      error: 'Você não está contratado (status hired) para esse turno.',
    }
  }
  const shift = await getShiftById(shiftId)
  if (!shift) return { ok: false, error: 'Plantão não encontrado' }
  if (shift.status !== 'in_progress') {
    return {
      ok: false,
      error: 'Você precisa fazer check-in antes do check-out',
    }
  }
  // Idempotency
  const existing = await getShiftEventForFreelancer(
    shiftId,
    profile.row.id,
    'check_out',
  )
  if (existing) {
    return { ok: true, alreadyCheckedOut: true }
  }
  // Must have a check-in first
  const checkIn = await getShiftEventForFreelancer(
    shiftId,
    profile.row.id,
    'check_in',
  )
  if (!checkIn) {
    return {
      ok: false,
      error: 'Você precisa fazer check-in antes do check-out',
    }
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
// Payment: freelancer confirms receipt (only after restaurant marked paid)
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

  // Filter by both shift AND freelancer (IDOR protection).
  const existing = await getPaymentForShiftForFreelancer(
    shiftId,
    profile.row.id,
  )
  if (!existing) {
    return {
      ok: false,
      error: 'Restaurante ainda não marcou como pago, ou pagamento não é seu.',
    }
  }
  if (existing.status === 'confirmed') {
    return { ok: false, error: 'Pagamento já confirmado.' }
  }
  if (existing.status === 'disputed') {
    return { ok: false, error: 'Pagamento em disputa.' }
  }
  // Correct flow: only the freelancer side of the double confirmation.
  if (existing.status !== 'pending_freelancer') {
    return {
      ok: false,
      error: 'Aguardando restaurante marcar como pago primeiro.',
    }
  }

  await confirmPaymentByFreelancer(shiftId)
  revalidatePath(`/me/shifts/${shiftId}`)
  revalidatePath('/me/payments')
  revalidatePath('/restaurant/payments')
  return { ok: true }
}

// ===========================================================================
// Reviews (only after payment confirmed; revieweeId derived from the shift)
// ===========================================================================

export async function createReviewAction(formData: FormData) {
  const shiftId = String(formData.get('shiftId') || '')
  const rating = parseInt(String(formData.get('rating') || '0'), 10)
  const comment = String(formData.get('comment') || '').trim() || null
  if (!shiftId || rating < 1 || rating > 5) {
    redirect(`/me/shifts/${shiftId}?error=invalid_review`)
  }

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) {
    redirect(`/me/shifts/${shiftId}?error=no_profile`)
  }

  const payment = await getPaymentForShift(shiftId)
  if (!payment || payment.status !== 'confirmed') {
    redirect(`/me/shifts/${shiftId}?error=payment_not_confirmed`)
  }

  // Derive revieweeId from the payment record, never trust formData.
  // Also verify the reviewer is part of the payment (IDOR protection).
  let revieweeId: string
  if (profile.type === 'freelancer') {
    if (payment.freelancerId !== profile.row.id) {
      redirect(`/me/shifts/${shiftId}?error=not_your_payment`)
    }
    revieweeId = payment.restaurantId
  } else {
    if (payment.restaurantId !== profile.row.id) {
      redirect(`/me/shifts/${shiftId}?error=not_your_payment`)
    }
    revieweeId = payment.freelancerId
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
