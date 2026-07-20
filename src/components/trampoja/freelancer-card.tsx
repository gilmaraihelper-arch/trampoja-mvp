import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Star, MapPin, Briefcase } from 'lucide-react'

import { ratingToStars, formatBRLPerHour } from './format-helpers'

export interface FreelancerCardData {
  id: string
  name: string
  rating: number // 0-50
  reliability: number // 0-100
  shiftsCompleted?: number
  city?: string | null
  neighborhood?: string | null
  roles?: string[] | null
  bio?: string | null
}

export function FreelancerCard({
  freelancer,
  action,
}: {
  freelancer: FreelancerCardData
  action?: React.ReactNode
}) {
  const stars = ratingToStars(freelancer.rating)
  const isTop = freelancer.rating >= 48
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              {freelancer.name}
              {isTop && (
                <Badge variant="default" className="text-[10px]">
                  Top
                </Badge>
              )}
            </CardTitle>
            <div className="text-muted-foreground flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1">
                <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                <span className="font-medium">{stars}</span>
              </span>
              <span>•</span>
              <span>{freelancer.reliability}% confiável</span>
              {freelancer.shiftsCompleted != null && (
                <>
                  <span>•</span>
                  <span>{freelancer.shiftsCompleted} turnos</span>
                </>
              )}
            </div>
          </div>
          {action}
        </div>
      </CardHeader>
      {(freelancer.neighborhood ||
        (freelancer.roles && freelancer.roles.length > 0)) && (
        <CardContent className="space-y-2 text-sm">
          {freelancer.neighborhood && (
            <div className="text-muted-foreground flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5" />
              <span>
                {freelancer.neighborhood}
                {freelancer.city ? `, ${freelancer.city}` : ''}
              </span>
            </div>
          )}
          {freelancer.roles && freelancer.roles.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <Briefcase className="text-muted-foreground h-3.5 w-3.5" />
              {freelancer.roles.slice(0, 4).map((r) => (
                <Badge key={r} variant="secondary" className="text-[10px]">
                  {r}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}
