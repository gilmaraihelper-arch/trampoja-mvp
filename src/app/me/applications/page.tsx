import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Briefcase, ArrowRight } from 'lucide-react'

import { AppShell } from '@/components/trampoja/app-shell'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/trampoja/empty-state'

import {
  getProfileForAuthUser,
  listApplicationsByFreelancer,
} from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import {
  formatDateRange,
  formatBRLPerHour,
} from '@/components/trampoja/format-helpers'

const statusLabels: Record<
  string,
  {
    label: string
    variant: 'default' | 'secondary' | 'outline' | 'destructive'
  }
> = {
  pending: { label: 'Aguardando restaurante', variant: 'secondary' },
  accepted: { label: 'Aceita', variant: 'default' },
  rejected: { label: 'Recusada', variant: 'destructive' },
  withdrawn: { label: 'Cancelada por você', variant: 'outline' },
  hired: { label: 'Confirmada', variant: 'default' },
}

export default async function MyApplicationsPage() {
  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) redirect('/onboarding/freelancer')
  if (profile.type !== 'freelancer') redirect('/me')

  const apps = await listApplicationsByFreelancer(profile.row.id)

  return (
    <AppShell>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Minhas candidaturas
          </h1>
          <p className="text-muted-foreground mt-1">
            Acompanhe o status das vagas para as quais você se candidatou.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/gigs">
            Ver mais vagas
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>

      {apps.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="Você ainda não se candidatou a nenhuma vaga"
          description="Explore as vagas abertas e candidate-se em um clique."
          actionHref="/gigs"
          actionLabel="Ver vagas abertas"
        />
      ) : (
        <div className="space-y-3">
          {apps.map((a) => {
            const s = statusLabels[a.status] ?? {
              label: a.status,
              variant: 'outline' as const,
            }
            return (
              <Link key={a.id} href={`/gigs/${a.shiftId}`} className="block">
                <Card className="hover:border-primary/40 transition">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-1">
                      <p className="font-medium">{a.shift.title}</p>
                      <p className="text-muted-foreground text-sm">
                        {a.restaurant.name} • {a.shift.neighborhood}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {formatDateRange(a.shift.startsAt, a.shift.endsAt)} •{' '}
                        {formatBRLPerHour(a.shift.payRateCents)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant={s.variant}>{s.label}</Badge>
                      <span className="text-muted-foreground text-xs">
                        {a.decidedAt
                          ? `Decidida ${new Date(a.decidedAt).toLocaleDateString('pt-BR')}`
                          : `Enviada ${new Date(a.createdAt).toLocaleDateString('pt-BR')}`}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </AppShell>
  )
}
