import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Plus, ArrowRight } from 'lucide-react'

import { RestaurantShell } from '@/components/trampoja/restaurant-shell'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/trampoja/empty-state'

import { getProfileForAuthUser, listShiftsByRestaurant } from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import {
  formatBRLPerHour,
  formatDateRange,
} from '@/components/trampoja/format-helpers'
import { ShiftStatusBadge } from '@/components/trampoja/shift-status-badge'

export default async function RestaurantShiftsPage() {
  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) redirect('/onboarding/restaurant')
  if (profile.type !== 'restaurant') redirect('/restaurant')

  const shifts = await listShiftsByRestaurant(profile.row.id)

  return (
    <RestaurantShell>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Plantões</h1>
          <p className="text-muted-foreground mt-1">
            {shifts.length} plantões publicados
          </p>
        </div>
        <Button asChild>
          <Link href="/restaurant/shifts/new">
            <Plus className="mr-2 h-4 w-4" />
            Criar plantão
          </Link>
        </Button>
      </div>

      {shifts.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="Você ainda não publicou nenhum plantão"
          description="Crie seu primeiro plantão em menos de 2 minutos. Candidaturas chegam em tempo real."
          actionHref="/restaurant/shifts/new"
          actionLabel="Criar primeiro plantão"
        />
      ) : (
        <div className="space-y-3">
          {shifts.map((s) => (
            <Link
              key={s.id}
              href={`/restaurant/shifts/${s.id}`}
              className="block"
            >
              <Card className="hover:border-primary/40 transition">
                <CardContent className="flex items-center justify-between gap-4 p-4">
                  <div className="space-y-1">
                    <p className="font-medium">{s.title}</p>
                    <p className="text-muted-foreground text-sm">
                      {s.neighborhood} • {s.role}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {formatDateRange(s.startsAt, s.endsAt)} •{' '}
                      {formatBRLPerHour(s.payRateCents)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col items-end gap-1">
                      <ShiftStatusBadge status={s.status} />
                      <Badge variant="outline" className="text-[10px]">
                        {s.filled}/{s.headcount} preenchidas
                      </Badge>
                    </div>
                    <ArrowRight className="text-muted-foreground h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </RestaurantShell>
  )
}
