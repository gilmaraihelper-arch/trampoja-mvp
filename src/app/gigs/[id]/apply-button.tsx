'use client'

import { useState, useTransition } from 'react'
import { Check, Send } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { applyAction } from './actions'

export function ApplyButton({
  shiftId,
  alreadyApplied,
  isAuthedAsFreelancer,
}: {
  shiftId: string
  alreadyApplied: boolean
  isAuthedAsFreelancer: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [sent, setSent] = useState(alreadyApplied)
  const [error, setError] = useState<string | null>(null)

  if (!isAuthedAsFreelancer) {
    return (
      <Button asChild size="lg">
        <a href={`/auth/login?next=/gigs/${shiftId}`}>
          Entrar para se candidatar
        </a>
      </Button>
    )
  }

  if (sent || alreadyApplied) {
    return (
      <Button size="lg" variant="secondary" disabled>
        <Check className="mr-2 h-4 w-4" />
        Candidatura enviada
      </Button>
    )
  }

  return (
    <form
      action={(fd) => {
        setError(null)
        startTransition(async () => {
          const res = await applyAction(fd)
          if (res && res.ok) setSent(true)
          else if (res && !res.ok)
            setError(res.error || 'Erro ao se candidatar')
        })
      }}
    >
      <input type="hidden" name="shiftId" value={shiftId} />
      <Button size="lg" type="submit" disabled={pending}>
        <Send className="mr-2 h-4 w-4" />
        {pending ? 'Enviando...' : 'Candidatar-se'}
      </Button>
      {error && <p className="text-destructive mt-2 text-sm">{error}</p>}
    </form>
  )
}
