/**
 * Helpers de formatacao (BRL, data PT-BR, etc).
 */

export function formatBRL(cents: number): string {
  if (!cents) return 'A combinar'
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export function formatBRLPerHour(cents: number): string {
  if (!cents) return 'A combinar'
  return `${formatBRL(cents)}/h`
}

export function formatDateTimeShort(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d
  return date.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDateRange(
  startsAt: Date | string,
  endsAt: Date | string,
): string {
  const s = typeof startsAt === 'string' ? new Date(startsAt) : startsAt
  const e = typeof endsAt === 'string' ? new Date(endsAt) : endsAt
  const day = s.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
  const sTime = s.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })
  const eTime = e.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${day}, ${sTime} → ${eTime}`
}

export function ratingToStars(rating: number /* 0-50 */): string {
  return (rating / 10).toFixed(1)
}

export function formatRelativeTime(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'agora'
  if (diffMin < 60) return `há ${diffMin} min`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `há ${diffH} h`
  const diffD = Math.floor(diffH / 24)
  if (diffD < 7) return `há ${diffD} d`
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}
