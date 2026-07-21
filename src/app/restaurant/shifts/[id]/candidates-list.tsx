'use client'

import { useTransition } from 'react'
import { Check, DollarSign, MessageCircle, Star, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { decideApplicationAction } from './actions'
import { MarkPaidForm } from './mark-paid-form'
import { ChatPanel, type ChatMessage } from '@/app/me/shifts/[id]/chat-panel'

interface Application {
  id: string
  status: string
  message: string | null
  createdAt: Date | string
  decidedAt: Date | string | null
  freelancer: {
    id: string
    name: string
    rating: number
    reliability: number
    shiftsCompleted: number
    neighborhood: string | null
    city: string | null
    roles: string | null
  }
}

const statusBadge: Record<
  string,
  {
    label: string
    variant: 'default' | 'secondary' | 'outline' | 'destructive'
  }
> = {
  pending: { label: 'Pendente', variant: 'secondary' },
  accepted: { label: 'Aceita', variant: 'default' },
  rejected: { label: 'Recusada', variant: 'destructive' },
  withdrawn: { label: 'Cancelada', variant: 'outline' },
  hired: { label: 'Confirmada', variant: 'default' },
}

export function CandidatesList({
  shiftId,
  applications,
  defaultAmountCents,
  chatMessages,
  myRestaurantId,
}: {
  shiftId: string
  applications: Application[]
  defaultAmountCents: number
  chatMessages: ChatMessage[]
  myRestaurantId: string
}) {
  if (applications.length === 0) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-8 text-center text-sm">
          Nenhuma candidatura ainda. Os freelancers vão aparecer aqui assim que
          se candidatarem.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      {applications.map((a) => (
        <CandidateRow
          key={a.id}
          shiftId={shiftId}
          application={a}
          defaultAmountCents={defaultAmountCents}
          initialMessages={chatMessages}
          myRestaurantId={myRestaurantId}
        />
      ))}
    </div>
  )
}

function CandidateRow({
  shiftId,
  application,
  defaultAmountCents,
  initialMessages,
  myRestaurantId,
}: {
  shiftId: string
  application: Application
  defaultAmountCents: number
  initialMessages: ChatMessage[]
  myRestaurantId: string
}) {
  const [pending, startTransition] = useTransition()
  const f = application.freelancer
  const stars = (f.rating / 10).toFixed(1)
  const isPending = application.status === 'pending'
  const isHired =
    application.status === 'hired' || application.status === 'accepted'
  const badge = statusBadge[application.status] ?? {
    label: application.status,
    variant: 'outline' as const,
  }

  function decide(decision: 'accepted' | 'rejected') {
    const fd = new FormData()
    fd.set('applicationId', application.id)
    fd.set('shiftId', shiftId)
    fd.set('decision', decision)
    startTransition(async () => {
      await decideApplicationAction(fd)
    })
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{f.name}</CardTitle>
            <div className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
              <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
              <span className="font-medium">{stars}</span>
              <span>•</span>
              <span>{f.reliability}% confiável</span>
              <span>•</span>
              <span>{f.shiftsCompleted} turnos</span>
            </div>
            {f.neighborhood && (
              <p className="text-muted-foreground mt-1 text-xs">
                {f.neighborhood}
                {f.city ? `, ${f.city}` : ''}
              </p>
            )}
          </div>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
      </CardHeader>
      {application.message && (
        <CardContent>
          <p className="text-muted-foreground text-sm italic">
            &ldquo;{application.message}&rdquo;
          </p>
        </CardContent>
      )}
      {isPending && (
        <CardContent className="flex gap-2 pt-0">
          <Button
            size="sm"
            onClick={() => decide('accepted')}
            disabled={pending}
          >
            <Check className="mr-2 h-4 w-4" />
            Aprovar
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => decide('rejected')}
            disabled={pending}
          >
            <X className="mr-2 h-4 w-4" />
            Recusar
          </Button>
        </CardContent>
      )}
      {isHired && (
        <CardContent className="pt-0">
          <details className="group">
            <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium">
              <DollarSign className="mr-1 inline h-3 w-3" />
              Pagar freelancer
            </summary>
            <div className="mt-3">
              <MarkPaidForm
                shiftId={shiftId}
                freelancerId={f.id}
                defaultAmountCents={defaultAmountCents}
                defaultMethod="pix"
              />
            </div>
          </details>
          <details className="group mt-3">
            <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium">
              <MessageCircle className="mr-1 inline h-3 w-3" />
              Chat
            </summary>
            <div className="mt-3">
              <ChatPanel
                shiftId={shiftId}
                meId={myRestaurantId}
                initialMessages={initialMessages}
              />
            </div>
          </details>
        </CardContent>
      )}
    </Card>
  )
}
