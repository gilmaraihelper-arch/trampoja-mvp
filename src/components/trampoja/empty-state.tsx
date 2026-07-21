import Link from 'next/link'

import { Button } from '@/components/ui/button'
import type { LucideIcon } from 'lucide-react'

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  actionHref,
  actionLabel,
}: {
  icon?: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  actionHref?: string
  actionLabel?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
      {Icon && <Icon className="text-muted-foreground mb-4 h-10 w-10" />}
      <h3 className="text-lg font-semibold">{title}</h3>
      {description && (
        <p className="text-muted-foreground mt-1 max-w-md text-sm">
          {description}
        </p>
      )}
      {(action || (actionHref && actionLabel)) && (
        <div className="mt-6">
          {action ?? (
            <Button asChild>
              <Link href={actionHref!}>{actionLabel}</Link>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
