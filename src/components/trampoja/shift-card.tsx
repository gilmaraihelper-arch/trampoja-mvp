import Link from 'next/link'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { MapPin, Clock, Users, Wallet } from 'lucide-react'

import { shiftRequirements } from '@/db/queries'
import { formatBRLPerHour, formatDateRange } from './format-helpers'
import { ShiftStatusBadge } from './shift-status-badge'

export interface ShiftCardData {
  id: string
  title: string
  role?: string | null
  neighborhood: string
  startsAt: Date | string
  endsAt: Date | string
  headcount: number
  filled: number
  payRateCents: number
  bonusCents?: number
  requirements?: string | null
  status: string
  restaurant?: { name: string; city?: string | null } | null
}

export function ShiftCard({
  shift,
  href,
}: {
  shift: ShiftCardData
  href?: string
}) {
  const reqs = shiftRequirements({ requirements: shift.requirements ?? null })
  const linkHref = href ?? `/gigs/${shift.id}`
  return (
    <Link href={linkHref} className="block">
      <Card className="hover:border-primary/40 transition hover:shadow-md">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="text-base">{shift.title}</CardTitle>
              {shift.restaurant && (
                <p className="text-muted-foreground text-xs">
                  {shift.restaurant.name} • {shift.neighborhood}
                  {shift.restaurant.city ? ` • ${shift.restaurant.city}` : ''}
                </p>
              )}
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="text-sm font-semibold">
                {formatBRLPerHour(shift.payRateCents)}
              </span>
              {shift.bonusCents ? (
                <span className="text-muted-foreground text-xs">
                  Bônus{' '}
                  {(shift.bonusCents / 100).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </span>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="text-muted-foreground flex items-center gap-2">
            <Clock className="h-3.5 w-3.5" />
            <span>{formatDateRange(shift.startsAt, shift.endsAt)}</span>
          </div>
          <div className="text-muted-foreground flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5" />
            <span>{shift.neighborhood}</span>
            {shift.role && (
              <Badge variant="secondary" className="ml-1 text-[10px]">
                {shift.role}
              </Badge>
            )}
          </div>
          <div className="text-muted-foreground flex items-center gap-2">
            <Users className="h-3.5 w-3.5" />
            <span>
              {shift.filled}/{shift.headcount} preenchidas
            </span>
          </div>
          {reqs.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {reqs.slice(0, 4).map((r) => (
                <Badge key={r} variant="outline" className="text-[10px]">
                  {r}
                </Badge>
              ))}
              {reqs.length > 4 && (
                <Badge variant="outline" className="text-[10px]">
                  +{reqs.length - 4}
                </Badge>
              )}
            </div>
          )}
          <div className="pt-1">
            <ShiftStatusBadge status={shift.status} />
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}
