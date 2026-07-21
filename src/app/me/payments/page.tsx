import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Wallet } from 'lucide-react'

import { AppShell } from '@/components/trampoja/app-shell'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/trampoja/empty-state'

import { getProfileForAuthUser, listPaymentsForFreelancer } from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import { formatBRL } from '@/components/trampoja/format-helpers'
import { db } from '@/db/client'
import { eq, inArray } from 'drizzle-orm'
import { shifts } from '@/db/schema'

const statusLabel: Record<
  string,
  {
    label: string
    variant: 'default' | 'secondary' | 'outline' | 'destructive'
  }
> = {
  pending_freelancer: { label: 'Aguardando você', variant: 'secondary' },
  pending_restaurant: { label: 'Aguardando restaurante', variant: 'outline' },
  confirmed: { label: 'Confirmado', variant: 'default' },
  disputed: { label: 'Em disputa', variant: 'destructive' },
}

export default async function MyPaymentsPage() {
  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile) redirect('/onboarding/freelancer')
  if (profile.type !== 'freelancer') redirect('/me')

  const payments = await listPaymentsForFreelancer(profile.row.id)
  const shiftIds = Array.from(new Set(payments.map((p) => p.shiftId)))
  const shiftRows = shiftIds.length
    ? await db.select().from(shifts).where(inArray(shifts.id, shiftIds))
    : []
  const byShift = new Map(shiftRows.map((s) => [s.id, s]))

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight">Pagamentos</h1>
        <p className="text-muted-foreground mt-1">
          Acompanhe os pagamentos dos turnos que você concluiu.
        </p>
      </div>

      {payments.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Você ainda não tem pagamentos"
          description="Os pagamentos aparecem aqui depois que o restaurante marca como pago."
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
                href={`/me/shifts/${p.shiftId}`}
                className="block"
              >
                <Card className="hover:border-primary/40 transition">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-1">
                      <p className="font-medium">{s?.title ?? 'Turno'}</p>
                      <p className="text-muted-foreground text-sm">
                        {s?.neighborhood} • {p.method}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {p.createdAt
                          ? new Date(p.createdAt).toLocaleDateString('pt-BR')
                          : ''}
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
    </AppShell>
  )
}
