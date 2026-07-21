import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft, Users, Wallet, Calendar, MapPin } from 'lucide-react'

import { RestaurantShell } from '@/components/trampoja/restaurant-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

import {
  getProfileForAuthUser,
  getShiftById,
  listApplicationsByShift,
  shiftRequirements,
} from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import { db } from '@/db/client'
import { messages } from '@/db/schema'
import { asc, eq } from 'drizzle-orm'
import {
  formatBRL,
  formatBRLPerHour,
  formatDateRange,
} from '@/components/trampoja/format-helpers'
import { ShiftStatusBadge } from '@/components/trampoja/shift-status-badge'
import { CandidatesList } from './candidates-list'
import type { ChatMessage } from '@/app/me/shifts/[id]/chat-panel'

export default async function RestaurantShiftDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'restaurant')
    redirect('/onboarding/restaurant')

  const shift = await getShiftById(id)
  if (!shift || shift.restaurantId !== profile.row.id) notFound()

  const apps = await listApplicationsByShift(id)
  const reqs = shiftRequirements(shift)
  const pendingCount = apps.filter((a) => a.status === 'pending').length
  const acceptedCount = apps.filter(
    (a) => a.status === 'accepted' || a.status === 'hired',
  ).length

  // Load chat messages for this shift
  const chatRows = await db
    .select()
    .from(messages)
    .where(eq(messages.shiftId, id))
    .orderBy(asc(messages.createdAt))
  const chatMessages: ChatMessage[] = chatRows.map((m) => ({
    id: m.id,
    senderId: m.senderId,
    senderType: m.senderType as 'freelancer' | 'restaurant',
    body: m.body,
    createdAt: new Date(m.createdAt).toISOString(),
  }))

  // Compute the default payment amount from the real shift duration.
  const shiftHours = Math.max(
    1,
    Math.round(
      (new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime()) /
        3600000,
    ),
  )
  const defaultAmountCents =
    shift.payRateCents * shiftHours + (shift.bonusCents ?? 0)

  return (
    <RestaurantShell>
      <div className="mb-6 flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link href="/restaurant/shifts">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar
          </Link>
        </Button>
        <ShiftStatusBadge status={shift.status} />
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-4 md:col-span-2">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              {shift.title}
            </h1>
            <p className="text-muted-foreground mt-1">
              {shift.role} • {shift.neighborhood}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">Candidaturas</p>
                <p className="text-2xl font-semibold">{apps.length}</p>
                <p className="text-muted-foreground text-xs">
                  {pendingCount} pendentes
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">Aprovados</p>
                <p className="text-2xl font-semibold">{acceptedCount}</p>
                <p className="text-muted-foreground text-xs">
                  de {shift.headcount} vagas
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">Preenchidas</p>
                <p className="text-2xl font-semibold">
                  {shift.filled}/{shift.headcount}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Candidatos</CardTitle>
            </CardHeader>
            <CardContent>
              <CandidatesList
                shiftId={id}
                applications={apps as any}
                defaultAmountCents={defaultAmountCents}
                chatMessages={chatMessages}
                myRestaurantId={profile.row.id}
              />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Detalhes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <Calendar className="text-muted-foreground h-4 w-4" />
                <span>{formatDateRange(shift.startsAt, shift.endsAt)}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="text-muted-foreground h-4 w-4" />
                <span>{shift.neighborhood}</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="text-muted-foreground h-4 w-4" />
                <span>
                  {shift.filled}/{shift.headcount} vagas preenchidas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Wallet className="text-muted-foreground h-4 w-4" />
                <span>{formatBRLPerHour(shift.payRateCents)}</span>
              </div>
              {shift.bonusCents ? (
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    Bônus {formatBRL(shift.bonusCents)}
                  </Badge>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {reqs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Requisitos</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {reqs.map((r) => (
                  <Badge key={r} variant="outline">
                    {r}
                  </Badge>
                ))}
              </CardContent>
            </Card>
          )}

          {shift.status === 'open' && acceptedCount >= shift.headcount && (
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm">
                  Plantão completo. Você pode fechar e iniciar a validação de
                  check-ins.
                </p>
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
    </RestaurantShell>
  )
}
