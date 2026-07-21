/**
 * Helpers de auth compartilhados para API routes e actions.
 *
 * Padroniza o padrao:
 *   - user logado?
 *   - tem profile de restaurante/freelancer?
 *   - profile e dono do recurso sendo acessado?
 *
 * Retorna um discriminated union { ok, response? } para que o caller
 * retorne a response apropriada (401/403) e aborte cedo, sem repetir
 * boilerplate de try/catch em cada rota.
 */

import { NextResponse } from 'next/server'

import { db } from '@/db/client'
import { applications, freelancers, restaurants, shifts } from '@/db/schema'
import { and, eq } from 'drizzle-orm'

import { getProfileForAuthUser } from '@/db/queries'
import { tryGetAuthUser } from './helpers'

export type AuthSuccess<T> = { ok: true; data: T }
export type AuthFailure = {
  ok: false
  response: NextResponse
}

/**
 * Requer autenticacao. Retorna 401 se nao logado.
 */
export async function requireAuth(): Promise<
  AuthSuccess<{ authUserId: string }> | AuthFailure
> {
  const user = await tryGetAuthUser()
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'unauthenticated' },
        { status: 401 },
      ),
    }
  }
  return { ok: true, data: { authUserId: user.id } }
}

/**
 * Requer que o user logado seja um restaurante. Retorna 401/403 conforme o caso.
 */
export async function requireRestaurant(): Promise<
  | AuthSuccess<{
      authUserId: string
      restaurant: typeof restaurants.$inferSelect
    }>
  | AuthFailure
> {
  const auth = await requireAuth()
  if (!auth.ok) return auth

  const profile = await getProfileForAuthUser(auth.data.authUserId)
  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'no_profile' }, { status: 403 }),
    }
  }
  if (profile.type !== 'restaurant') {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'not_a_restaurant' },
        { status: 403 },
      ),
    }
  }
  return {
    ok: true,
    data: { authUserId: auth.data.authUserId, restaurant: profile.row },
  }
}

/**
 * Requer que o restaurante logado seja dono do shift.
 * Retorna 401/403/404 conforme o caso.
 */
export async function requireShiftOwnership(
  shiftId: string,
): Promise<
  | AuthSuccess<{
      restaurant: typeof restaurants.$inferSelect
      shift: typeof shifts.$inferSelect
    }>
  | AuthFailure
> {
  const auth = await requireRestaurant()
  if (!auth.ok) return auth

  const shift = await db
    .select()
    .from(shifts)
    .where(eq(shifts.id, shiftId))
    .limit(1)
  if (!shift.length) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'shift_not_found' },
        { status: 404 },
      ),
    }
  }
  if (shift[0].restaurantId !== auth.data.restaurant.id) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'not_your_shift' }, { status: 403 }),
    }
  }
  return {
    ok: true,
    data: { restaurant: auth.data.restaurant, shift: shift[0] },
  }
}

/**
 * Requer que o user seja participante do shift:
 *   - restaurante dono do turno, ou
 *   - freelancer com application (qualquer status) no turno
 */
export async function requireShiftParticipation(
  shiftId: string,
): Promise<
  | AuthSuccess<
      | { role: 'restaurant'; restaurant: typeof restaurants.$inferSelect }
      | { role: 'freelancer'; freelancer: typeof freelancers.$inferSelect }
    >
  | AuthFailure
> {
  const auth = await requireAuth()
  if (!auth.ok) return auth

  const profile = await getProfileForAuthUser(auth.data.authUserId)
  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'no_profile' }, { status: 403 }),
    }
  }

  const shiftRows = await db
    .select()
    .from(shifts)
    .where(eq(shifts.id, shiftId))
    .limit(1)
  if (!shiftRows.length) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'not_found' }, { status: 404 }),
    }
  }
  const shift = shiftRows[0]

  if (profile.type === 'restaurant') {
    if (shift.restaurantId !== profile.row.id) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'forbidden' }, { status: 403 }),
      }
    }
    return { ok: true, data: { role: 'restaurant', restaurant: profile.row } }
  }

  // Freelancer: must have an application (any status) on the shift
  const app = await db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.shiftId, shiftId),
        eq(applications.freelancerId, profile.row.id),
      ),
    )
    .limit(1)
  if (!app.length) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'forbidden' }, { status: 403 }),
    }
  }
  return { ok: true, data: { role: 'freelancer', freelancer: profile.row } }
}
