'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { LogIn, LogOut, CheckCircle2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  checkInAction,
  checkOutAction,
  freelancerConfirmPaymentAction,
} from './actions'

export function CheckInOutButton({
  shiftId,
  hasCheckIn,
  hasCheckOut,
}: {
  shiftId: string
  hasCheckIn: boolean
  hasCheckOut: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const router = useRouter()

  async function withGeo(
    action: (fd: FormData) => Promise<{ ok: boolean; error?: string }>,
  ) {
    setErr(null)
    const fd = new FormData()
    fd.set('shiftId', shiftId)
    if (navigator.geolocation) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            timeout: 5000,
          }),
        )
        fd.set('lat', String(pos.coords.latitude))
        fd.set('lng', String(pos.coords.longitude))
      } catch {
        // sem geo, segue sem
      }
    }
    startTransition(async () => {
      const res = await action(fd)
      if (res && !res.ok) setErr(res.error || 'Erro')
      else router.refresh()
    })
  }

  if (hasCheckOut) {
    return (
      <Button size="lg" variant="secondary" disabled>
        <CheckCircle2 className="mr-2 h-4 w-4" />
        Turno concluído
      </Button>
    )
  }
  if (hasCheckIn) {
    return (
      <>
        <Button
          size="lg"
          variant="destructive"
          disabled={pending}
          onClick={() => withGeo(checkOutAction)}
        >
          <LogOut className="mr-2 h-4 w-4" />
          {pending ? 'Registrando...' : 'Fazer check-out'}
        </Button>
        {err && <p className="text-destructive mt-2 text-sm">{err}</p>}
      </>
    )
  }
  return (
    <>
      <Button
        size="lg"
        disabled={pending}
        onClick={() => withGeo(checkInAction)}
      >
        <LogIn className="mr-2 h-4 w-4" />
        {pending ? 'Registrando...' : 'Fazer check-in'}
      </Button>
      {err && <p className="text-destructive mt-2 text-sm">{err}</p>}
    </>
  )
}

export function ConfirmPaymentButton({ shiftId }: { shiftId: string }) {
  const [pending, startTransition] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const router = useRouter()
  return (
    <>
      <Button
        size="lg"
        disabled={pending}
        onClick={() => {
          setErr(null)
          const fd = new FormData()
          fd.set('shiftId', shiftId)
          startTransition(async () => {
            const res = await freelancerConfirmPaymentAction(fd)
            if (res && !res.ok) setErr(res.error || 'Erro')
            else router.refresh()
          })
        }}
      >
        <CheckCircle2 className="mr-2 h-4 w-4" />
        {pending ? 'Confirmando...' : 'Confirmar que recebi'}
      </Button>
      {err && <p className="text-destructive mt-2 text-sm">{err}</p>}
    </>
  )
}
