import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Wallet } from 'lucide-react'

import { RestaurantShell } from '@/components/trampoja/restaurant-shell'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/trampoja/empty-state'

import { getProfileForAuthUser, listPaymentsForRestaurant } from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import { formatBRL } from '@/components/trampoja/format-helpers'
import { db } from '@/db/client'
import { inArray } from 'drizzle-orm'
import { shifts } from '@/db/schema'

const statusLabel: Record<
  string,
  {
    label: string
    variant: 'default' | 'secondary' | 'outline' | 'destructive'
  }
> = {
  pending_freelancer: { label: 'Aguardando freelancer', variant: 'secondary' },
  pending_restaurant: { label: 'Aguardando você', variant: 'outline' },
  confirmed: { label: 'Confirmado', variant: 'default' },
  disputed: { label: 'Em disputa', variant: 'destructive' },
}

export default async function RestaurantPaymentsPage() {
  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'restaurant')
    redirect('/onboarding/restaurant')

  const payments = await listPaymentsForRestaurant(profile.row.id)
  const shiftIds = Array.from(new Set(payments.map((p) => p.shiftId)))
  const shiftRows = shiftIds.length
    ? await db.select().from(shifts).where(inArray(shifts.id, shiftIds))
    : []
  const byShift = new Map(shiftRows.map((s) => [s.id, s]))

  const totalConfirmed = payments
    .filter((p) => p.status === 'confirmed')
    .reduce((acc, p) => acc + p.amountCents, 0)
  const totalPending = payments
    .filter((p) => p.status !== 'confirmed' && p.status !== 'disputed')
    .reduce((acc, p) => acc + p.amountCents, 0)

  return (
    <RestaurantShell>
      <div className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight">Pagamentos</h1>
        <p className="text-muted-foreground mt-1">
          Marque pagamentos como pagos e acompanhe confirmações dos freelancers.
        </p>
      </div>

      <div className="mb-6 grid gap-3 md:grid-cols-2">
        <Card>
          <CardContent className="pt-6">
            <p className="text-muted-foreground text-xs">Pago</p>
            <p className="text-2xl font-semibold">
              {formatBRL(totalConfirmed)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-muted-foreground text-xs">Pendente</p>
            <p className="text-2xl font-semibold">{formatBRL(totalPending)}</p>
          </CardContent>
        </Card>
      </div>

      {payments.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Nenhum pagamento ainda"
          description="Pagamentos aparecem quando os freelancers concluem turnos."
        />
      ) : (
        <div className="space-y-3">
          {payments.map((p) => {
            const s = byShift.get(p.shiftId)
            const st = statusLabel[p.status] ?? {
              label: p.status,
              variant: 'outline' as const,
            }
            return (
              <Link
                key={p.id}
                href={`/restaurant/shifts/${p.shiftId}`}
                className="block"
              >
                <Card className="hover:border-primary/40 transition">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-1">
                      <p className="font-medium">{s?.title ?? 'Turno'}</p>
                      <p className="text-muted-foreground text-sm">
                        {s?.neighborhood} • {p.method}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-lg font-semibold">
                        {formatBRL(p.amountCents)}
                      </span>
                      <Badge variant={st.variant}>{st.label}</Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </RestaurantShell>
  )
}
