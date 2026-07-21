'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Star } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { createReviewAction } from './actions'

export function ReviewForm({
  shiftId,
  revieweeId,
  revieweeName,
}: {
  shiftId: string
  revieweeId: string
  revieweeName: string
}) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [pending, startTransition] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const router = useRouter()

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (rating < 1) {
          setErr('Escolha uma nota de 1 a 5 estrelas.')
          return
        }
        setErr(null)
        const fd = new FormData()
        fd.set('shiftId', shiftId)
        fd.set('revieweeId', revieweeId)
        fd.set('rating', String(rating))
        fd.set('comment', comment)
        startTransition(async () => {
          const res = await createReviewAction(fd)
          if (res && res.ok) router.refresh()
        })
      }}
    >
      <p className="text-sm font-medium">
        Como foi trabalhar com {revieweeName}?
      </p>
      <div className="mt-2 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} estrela${n > 1 ? 's' : ''}`}
            className="p-1"
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setRating(n)}
          >
            <Star
              className={`h-6 w-6 ${
                n <= (hover || rating)
                  ? 'fill-yellow-400 text-yellow-400'
                  : 'text-muted-foreground'
              }`}
            />
          </button>
        ))}
        <span className="text-muted-foreground ml-2 text-xs">
          {rating ? `${rating}/5` : 'Sem nota'}
        </span>
      </div>
      <textarea
        className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring mt-3 flex min-h-[80px] w-full rounded-md border px-3 py-2 text-sm shadow-sm focus-visible:ring-1 focus-visible:outline-none"
        placeholder="Comentário (opcional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={500}
      />
      {err && <p className="text-destructive mt-2 text-sm">{err}</p>}
      <Button type="submit" disabled={pending} className="mt-3">
        {pending ? 'Enviando...' : 'Enviar avaliação'}
      </Button>
    </form>
  )
}
