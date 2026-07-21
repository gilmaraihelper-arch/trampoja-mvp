'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { createShift, getProfileForAuthUser } from '@/db/queries'
import { createClient } from '@/supabase/server'

const ROLES = ['Salão', 'Cozinha', 'Bar', 'Caixa', 'Host(ess)'] as const
type Role = (typeof ROLES)[number]

function isRole(v: string): v is Role {
  return (ROLES as readonly string[]).includes(v)
}

export async function createShiftAction(formData: FormData) {
  const title = String(formData.get('title') || '').trim()
  const role = String(formData.get('role') || 'Salão')
  const neighborhood = String(formData.get('neighborhood') || '').trim()
  const address = String(formData.get('address') || '').trim() || null
  const date = String(formData.get('date') || '').trim() // YYYY-MM-DD
  const startTime = String(formData.get('startTime') || '').trim() // HH:MM
  const endTime = String(formData.get('endTime') || '').trim()
  const headcount = parseInt(String(formData.get('headcount') || '1'), 10)
  const payReais = parseFloat(String(formData.get('payReais') || '0'))
  const bonusReais = parseFloat(String(formData.get('bonusReais') || '0'))
  const description = String(formData.get('description') || '').trim() || null
  const dressCode = String(formData.get('dressCode') || '').trim() || null
  const requirements = (formData.getAll('requirements') as string[])
    .map((r) => r.trim())
    .filter(Boolean)

  if (!title || !neighborhood || !date || !startTime || !endTime) {
    redirect(
      `/restaurant/shifts/new?error=${encodeURIComponent('Preencha todos os campos obrigatórios.')}`,
    )
  }
  if (!isRole(role)) {
    redirect(
      `/restaurant/shifts/new?error=${encodeURIComponent('Função inválida.')}`,
    )
  }
  if (!Number.isFinite(headcount) || headcount < 1) {
    redirect(
      `/restaurant/shifts/new?error=${encodeURIComponent('Quantidade de vagas deve ser pelo menos 1.')}`,
    )
  }

  const startsAt = new Date(`${date}T${startTime}:00`)
  const endsAt = new Date(`${date}T${endTime}:00`)
  if (
    Number.isNaN(startsAt.getTime()) ||
    Number.isNaN(endsAt.getTime()) ||
    endsAt <= startsAt
  ) {
    redirect(
      `/restaurant/shifts/new?error=${encodeURIComponent('Horário inválido (o fim precisa ser depois do início).')}`,
    )
  }
  if (startsAt <= new Date()) {
    redirect(
      `/restaurant/shifts/new?error=${encodeURIComponent('A data do plantão precisa ser no futuro.')}`,
    )
  }
  if (!Number.isFinite(payReais) || payReais <= 0) {
    redirect(
      `/restaurant/shifts/new?error=${encodeURIComponent('Informe um valor de taxa-hora maior que zero.')}`,
    )
  }

  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) redirect('/auth/login')
  const authUserId = (claims.claims as any).sub as string
  const profile = await getProfileForAuthUser(authUserId)
  if (!profile || profile.type !== 'restaurant') {
    redirect('/onboarding/restaurant')
  }

  const id = await createShift({
    restaurantId: profile.row.id,
    title,
    role,
    neighborhood,
    address,
    startsAt,
    endsAt,
    headcount,
    filled: 0,
    status: 'open',
    payRateCents: Math.round((Number.isFinite(payReais) ? payReais : 0) * 100),
    bonusCents: Math.round(
      (Number.isFinite(bonusReais) ? bonusReais : 0) * 100,
    ),
    description,
    dressCode,
    requirements: requirements.length ? JSON.stringify(requirements) : null,
  })

  revalidatePath('/restaurant/shifts')
  revalidatePath('/gigs')
  redirect(`/restaurant/shifts/${id}`)
}
