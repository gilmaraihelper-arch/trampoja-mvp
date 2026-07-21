import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  MessageCircle,
  Wallet,
} from 'lucide-react'

import { AppShell } from '@/components/trampoja/app-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

import {
  getApplicationForFreelancer,
  getPaymentForShift,
  getProfileForAuthUser,
  getReviewForShift,
  getShiftById,
  getShiftEvents,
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
import { CheckInOutButton, ConfirmPaymentButton } from './shift-actions'
import { ReviewForm } from './review-form'
import { ChatPanel, type ChatMessage } from './chat-panel'

export default async function MyShiftDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'freelancer') redirect('/me')

  const shift = await getShiftById(id)
  if (!shift) notFound()
  const app = await getApplicationForFreelancer(id, profile.row.id)
  if (!app || (app.status !== 'hired' && app.status !== 'accepted')) notFound()

  const events = await getShiftEvents(id, profile.row.id)
  const hasCheckIn = events.some((e) => e.type === 'check_in')
  const hasCheckOut = events.some((e) => e.type === 'check_out')
  const payment = await getPaymentForShift(id)
  const myReview = await getReviewForShift(id, profile.row.id)

  const chatRows = await db
    .select()
    .from(messages)
    .where(eq(messages.shiftId, id))
    .orderBy(asc(messages.createdAt))
  const initialMessages: ChatMessage[] = chatRows.map((m) => ({
    id: m.id,
    senderId: m.senderId,
    senderType: m.senderType as 'freelancer' | 'restaurant',
    body: m.body,
    createdAt: new Date(m.createdAt).toISOString(),
  }))
  const hours = Math.max(
    1,
    Math.round(
      (new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime()) /
        3600000,
    ),
  )
  const totalEstimate = (shift.payRateCents * hours) / 100

  return (
    <AppShell>
      <div className="mb-6 flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link href="/me">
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
            <p className="text-muted-foreground mt-1">{shift.role}</p>
          </div>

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
                <Wallet className="text-muted-foreground h-4 w-4" />
                <span>
                  {formatBRLPerHour(shift.payRateCents)} •{' '}
                  {formatBRL(totalEstimate)}
                </span>
              </div>
            </CardContent>
          </Card>

          {payment && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pagamento</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span>Valor</span>
                  <span className="font-medium">
                    {formatBRL(payment.amountCents)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Método</span>
                  <Badge variant="outline">{payment.method}</Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Status</span>
                  <Badge
                    variant={
                      payment.status === 'confirmed'
                        ? 'default'
                        : payment.status === 'disputed'
                          ? 'destructive'
                          : 'secondary'
                    }
                  >
                    {payment.status === 'pending_freelancer'
                      ? 'Aguardando você confirmar'
                      : payment.status === 'pending_restaurant'
                        ? 'Aguardando restaurante'
                        : payment.status === 'confirmed'
                          ? 'Confirmado'
                          : 'Em disputa'}
                  </Badge>
                </div>
                {payment.status === 'pending_freelancer' && (
                  <ConfirmPaymentButton shiftId={id} />
                )}
              </CardContent>
            </Card>
          )}

          {payment?.status === 'confirmed' && !myReview && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Avalie o restaurante
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ReviewForm
                  shiftId={id}
                  revieweeId={shift.restaurantId}
                  revieweeName="o restaurante"
                />
              </CardContent>
            </Card>
          )}

          {myReview && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sua avaliação</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                <p>Você deu {myReview.rating}/5 estrelas.</p>
                {myReview.comment && (
                  <p className="text-muted-foreground mt-1 italic">
                    &ldquo;{myReview.comment}&rdquo;
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Check-in / Check-out</CardTitle>
            </CardHeader>
            <CardContent>
              <CheckInOutButton
                shiftId={id}
                hasCheckIn={hasCheckIn}
                hasCheckOut={hasCheckOut}
              />
              <p className="text-muted-foreground mt-3 text-xs">
                O check-in marca seu horário de chegada. O check-out encerra o
                turno e libera a confirmação de pagamento.
              </p>
              {events.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs">
                  {events.slice(0, 4).map((e) => (
                    <li key={e.id} className="text-muted-foreground">
                      <Clock className="mr-1 inline h-3 w-3" />
                      {e.type} — {new Date(e.at).toLocaleString('pt-BR')}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageCircle className="h-4 w-4" />
                Chat com o restaurante
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ChatPanel
                shiftId={id}
                meId={profile.row.id}
                initialMessages={initialMessages}
              />
            </CardContent>
          </Card>
        </aside>
      </div>
    </AppShell>
  )
}
