import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Calendar, Clock, MapPin, Users, Wallet } from 'lucide-react'

import { AppShell } from '@/components/trampoja/app-shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/trampoja/empty-state'

import {
  getShiftWithRestaurant,
  getApplicationForFreelancer,
  getProfileForAuthUser,
  shiftRequirements,
} from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import {
  formatBRL,
  formatBRLPerHour,
  formatDateRange,
} from '@/components/trampoja/format-helpers'
import { ShiftStatusBadge } from '@/components/trampoja/shift-status-badge'
import { ApplyButton } from './apply-button'

export default async function GigDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const data = await getShiftWithRestaurant(id)
  if (!data) notFound()

  const user = await tryGetAuthUser()
  const profile = user ? await getProfileForAuthUser(user.id) : null

  const isAuthedAsFreelancer = profile?.type === 'freelancer'
  const existingApp = isAuthedAsFreelancer
    ? await getApplicationForFreelancer(id, profile!.row.id)
    : null

  const reqs = shiftRequirements(data)
  const hours = Math.max(
    1,
    Math.round(
      (new Date(data.endsAt).getTime() - new Date(data.startsAt).getTime()) /
        3600000,
    ),
  )
  const totalEstimate = (data.payRateCents * hours) / 100

  return (
    <AppShell>
      <div className="mb-6 flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link href="/gigs">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar para vagas
          </Link>
        </Button>
        <ShiftStatusBadge status={data.status} />
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-4 md:col-span-2">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              {data.title}
            </h1>
            <p className="text-muted-foreground mt-1 text-lg">
              {data.restaurant.name}
            </p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Detalhes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <Calendar className="text-muted-foreground h-4 w-4" />
                <span>{formatDateRange(data.startsAt, data.endsAt)}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="text-muted-foreground h-4 w-4" />
                <span>{hours}h de trabalho</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="text-muted-foreground h-4 w-4" />
                <span>
                  {data.neighborhood}
                  {data.address ? `, ${data.address}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="text-muted-foreground h-4 w-4" />
                <span>
                  {data.filled}/{data.headcount} vagas preenchidas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Wallet className="text-muted-foreground h-4 w-4" />
                <span>
                  {formatBRLPerHour(data.payRateCents)} • Total estimado:{' '}
                  {formatBRL(data.payRateCents * hours)}
                </span>
              </div>
              {data.role && (
                <div className="pt-2">
                  <Badge variant="secondary">{data.role}</Badge>
                </div>
              )}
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

          {data.description && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sobre o turno</CardTitle>
              </CardHeader>
              <CardContent className="text-sm whitespace-pre-line">
                {data.description}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Quanto você vai ganhar
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Taxa-hora</span>
                <span className="font-medium">
                  {formatBRLPerHour(data.payRateCents)}
                </span>
              </div>
              {data.bonusCents ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Bônus</span>
                  <span className="font-medium">
                    {formatBRL(data.bonusCents)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between border-t pt-2">
                <span className="font-medium">Total estimado</span>
                <span className="text-lg font-semibold">
                  {formatBRL(totalEstimate + (data.bonusCents ?? 0) / 100)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <ApplyButton
                shiftId={data.id}
                alreadyApplied={!!existingApp}
                isAuthedAsFreelancer={isAuthedAsFreelancer}
              />
              {existingApp && (
                <p className="text-muted-foreground mt-3 text-xs">
                  Status da sua candidatura:{' '}
                  <strong>{existingApp.status}</strong>
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sobre o restaurante</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="font-medium">{data.restaurant.name}</p>
              <p className="text-muted-foreground text-xs">
                {data.restaurant.neighborhood
                  ? `${data.restaurant.neighborhood}, `
                  : ''}
                {data.restaurant.city}
              </p>
              {data.restaurant.description && (
                <p className="text-sm">{data.restaurant.description}</p>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </AppShell>
  )
}
