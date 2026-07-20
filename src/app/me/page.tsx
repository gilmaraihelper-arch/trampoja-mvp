import Link from 'next/link'

import { AppShell } from '@/components/trampoja/app-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/trampoja/empty-state'
import { UserCircle2, FileText, Wallet, Briefcase } from 'lucide-react'

import { db } from '@/db/client'
import {
  applications,
  freelancers,
  restaurants,
  shifts,
  getProfileForAuthUser,
} from '@/db/queries'
import { createClient } from '@/supabase/server'
import { eq, inArray } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import {
  formatBRLPerHour,
  ratingToStars,
  formatDateRange,
} from '@/components/trampoja/format-helpers'
import { ShiftStatusBadge } from '@/components/trampoja/shift-status-badge'

export default async function MePage() {
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) {
    redirect('/auth/login')
  }
  const authUserId = (claims.claims as any).sub as string

  // Tentar achar profile do freelancer. Se nao tiver, mostrar onboarding.
  const profile = await getProfileForAuthUser(authUserId)

  if (!profile || profile.type !== 'freelancer') {
    return (
      <AppShell>
        <div className="flex flex-col gap-6">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              Minha área
            </h1>
            <p className="text-muted-foreground mt-2">
              {profile?.type === 'restaurant'
                ? 'Você está logado como restaurante. Use o menu para acessar o painel do restaurante.'
                : 'Complete seu perfil de freelancer para começar a se candidatar a vagas.'}
            </p>
          </div>
          {!profile && (
            <EmptyState
              icon={UserCircle2}
              title="Bem-vindo!"
              description="Crie seu perfil de freelancer em menos de 2 minutos para começar a se candidatar a turnos em Curitiba."
              actionHref="/onboarding/freelancer"
              actionLabel="Completar perfil"
            />
          )}
          {profile?.type === 'restaurant' && (
            <Button asChild>
              <Link href="/restaurant">Ir para painel do restaurante</Link>
            </Button>
          )}
        </div>
      </AppShell>
    )
  }

  const f = profile.row

  // Buscar candidaturas do freelancer
  const myApps = await db
    .select()
    .from(applications)
    .where(eq(applications.freelancerId, f.id))

  const pendingCount = myApps.filter((a) => a.status === 'pending').length
  const acceptedCount = myApps.filter(
    (a) => a.status === 'accepted' || a.status === 'hired',
  ).length

  // Shifts contratados (hired)
  const hiredShiftIds = myApps
    .filter((a) => a.status === 'hired')
    .map((a) => a.shiftId)
  const hiredShifts = hiredShiftIds.length
    ? await db.select().from(shifts).where(inArray(shifts.id, hiredShiftIds))
    : []

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              Olá, {f.name.split(' ')[0]} 👋
            </h1>
            <p className="text-muted-foreground mt-2">
              Seu painel de freelancer — acompanhe candidaturas e turnos.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-muted-foreground text-sm font-medium">
                Avaliação
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">
                {ratingToStars(f.rating)}
              </p>
              <p className="text-muted-foreground text-xs">
                {f.shiftsCompleted} turnos concluídos
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-muted-foreground text-sm font-medium">
                Confiabilidade
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{f.reliability}%</p>
              <p className="text-muted-foreground text-xs">
                Compareceu e confirmou no prazo
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-muted-foreground text-sm font-medium">
                Candidaturas
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{pendingCount}</p>
              <p className="text-muted-foreground text-xs">
                pendentes • {acceptedCount} aceitas
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Próximos turnos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {hiredShifts.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Nenhum turno agendado. Candidate-se a uma vaga para começar.
                </p>
              ) : (
                hiredShifts.slice(0, 3).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-start justify-between gap-2 rounded-lg border p-3"
                  >
                    <div>
                      <p className="font-medium">{s.title}</p>
                      <p className="text-muted-foreground text-xs">
                        {formatDateRange(s.startsAt, s.endsAt)} •{' '}
                        {s.neighborhood}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-sm font-semibold">
                        {formatBRLPerHour(s.payRateCents)}
                      </span>
                      <ShiftStatusBadge status={s.status} />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Atalhos</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button asChild variant="secondary" className="justify-start">
                <Link href="/me/applications">
                  <Briefcase className="mr-2 h-4 w-4" />
                  Minhas candidaturas ({myApps.length})
                </Link>
              </Button>
              <Button asChild variant="outline" className="justify-start">
                <Link href="/gigs">
                  <FileText className="mr-2 h-4 w-4" />
                  Ver vagas abertas
                </Link>
              </Button>
              <Button asChild variant="outline" className="justify-start">
                <Link href="/me/payments">
                  <Wallet className="mr-2 h-4 w-4" />
                  Pagamentos
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  )
}
