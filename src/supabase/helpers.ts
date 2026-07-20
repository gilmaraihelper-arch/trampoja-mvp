/**
 * Helpers que lidam graciosamente com a falta de env vars do Supabase.
 *
 * Em dev local, sem .env.local, queremos que as paginas ainda renderizem
 * (mostrando dados publicos como vagas), apenas comecam a exigir login
 * quando o Supabase estiver configurado.
 */

import { createClient } from './server'

export type MaybeClaims = {
  sub: string
  email?: string
  [k: string]: unknown
} | null

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  )
}

/**
 * Tenta pegar o user logado. Retorna null se:
 * - env vars nao configuradas
 * - usuario nao logado
 * - qualquer erro do Supabase
 *
 * NUNCA lanca. Use em server components que precisam do user, sem
 * quebrar a pagina se o Supabase nao estiver configurado.
 */
export async function tryGetAuthUser(): Promise<{
  id: string
  email?: string
} | null> {
  if (!hasSupabaseEnv()) return null
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getClaims()
    if (!data?.claims) return null
    return { id: (data.claims as any).sub, email: (data.claims as any).email }
  } catch {
    return null
  }
}
