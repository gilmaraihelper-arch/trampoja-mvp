import { Badge } from '@/components/ui/badge'

type Status = 'open' | 'in_progress' | 'completed' | 'cancelled' | 'filled'

const labels: Record<
  Status,
  {
    label: string
    variant: 'default' | 'secondary' | 'outline' | 'destructive'
  }
> = {
  open: { label: 'Aberta', variant: 'default' },
  in_progress: { label: 'Em andamento', variant: 'secondary' },
  completed: { label: 'Concluída', variant: 'outline' },
  cancelled: { label: 'Cancelada', variant: 'destructive' },
  filled: { label: 'Preenchida', variant: 'outline' },
}

export function ShiftStatusBadge({ status }: { status: string }) {
  const s = (labels as any)[status] ?? {
    label: status,
    variant: 'outline' as const,
  }
  return <Badge variant={s.variant}>{s.label}</Badge>
}
