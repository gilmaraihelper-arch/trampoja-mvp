import Link from 'next/link'

import { RestaurantShell } from '@/components/trampoja/restaurant-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/trampoja/empty-state'
import { Store } from 'lucide-react'

import { getProfileForAuthUser, getRestaurantStats } from '@/db/queries'
import { createClient } from '@/supabase/server'
import { redirect } from 'next/navigation'

export default async function RestaurantHomePage() {
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) {
    redirect('/auth/login')
  }
  const authUserId = (claims.claims as any).sub as string
  const profile = await getProfileForAuthUser(authUserId)

  if (!profile || profile.type !== 'restaurant') {
    return (
      <RestaurantShell>
        <div className="flex flex-col gap-6">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              Painel do restaurante
            </h1>
            <p className="text-muted-foreground mt-2">
              {profile?.type === 'freelancer'
                ? 'Você está logado como freelancer. Use o menu para ir ao seu painel.'
                : 'Complete o perfil do seu restaurante para começar a publicar plantões.'}
            </p>
          </div>
          {!profile && (
            <EmptyState
              icon={Store}
              title="Bem-vindo!"
              description="Crie o perfil do seu restaurante em 2 minutos. CNPJ, endereço, tipo de cozinha — só o básico."
              actionHref="/onboarding/restaurant"
              actionLabel="Completar perfil do restaurante"
            />
          )}
        </div>
      </RestaurantShell>
    )
  }

  const r = profile.row
  const stats = await getRestaurantStats(r.id)

  return (
    <RestaurantShell>
      <div className="grid gap-10 lg:grid-cols-[1.1fr_.9fr] lg:items-start">
        <section className="via-background relative overflow-hidden rounded-3xl border bg-gradient-to-br from-orange-50 to-emerald-50/60 px-6 py-8 md:px-10">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage:
                'linear-gradient(#000 1px, transparent 1px), linear-gradient(90deg, #000 1px, transparent 1px)',
              backgroundSize: '72px 72px',
            }}
          />

          <div className="relative">
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
              {r.name}
            </h1>
            <p className="text-muted-foreground mt-2 max-w-2xl">
              {r.neighborhood ? `${r.neighborhood}, ` : ''}
              {r.city}
              {r.description ? ` — ${r.description}` : ''}
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="px-7">
                <Link href="/restaurant/shifts">Plantões</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="px-7">
                <Link href="/restaurant/shifts/new">Criar plantão</Link>
              </Button>
            </div>
          </div>
        </section>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Resumo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span>Plantões abertos</span>
              <span className="font-medium">{stats.open}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Em andamento</span>
              <span className="font-medium">{stats.inProgress}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Concluídos</span>
              <span className="font-medium">{stats.completed}</span>
            </div>
            <div className="flex items-center justify-between border-t pt-3">
              <span className="font-medium">Total</span>
              <span className="font-semibold">{stats.total}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </RestaurantShell>
  )
}
