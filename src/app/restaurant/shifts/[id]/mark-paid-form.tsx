'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { DollarSign } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { restaurantMarkPaidAction } from './payment-actions'

export function MarkPaidForm({
  shiftId,
  freelancerId,
  defaultAmountCents,
  defaultMethod = 'pix',
}: {
  shiftId: string
  freelancerId: string
  defaultAmountCents: number
  defaultMethod?: 'pix' | 'cash' | 'other'
}) {
  const [amount, setAmount] = useState((defaultAmountCents / 100).toFixed(2))
  // Round to 2 decimal places for currency display.
  const [method, setMethod] = useState<string>(defaultMethod)
  const [pending, startTransition] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const router = useRouter()

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setErr(null)
        const amountCents = Math.round(parseFloat(amount) * 100)
        if (!Number.isFinite(amountCents) || amountCents < 0) {
          setErr('Valor inválido')
          return
        }
        const fd = new FormData()
        fd.set('shiftId', shiftId)
        fd.set('freelancerId', freelancerId)
        fd.set('amountCents', String(amountCents))
        fd.set('method', method)
        startTransition(async () => {
          const res = await restaurantMarkPaidAction(fd)
          if (res && res.ok) router.refresh()
          else if (res && !res.ok) setErr('Erro ao salvar pagamento')
        })
      }}
      className="space-y-2"
    >
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-2 space-y-1">
          <Label htmlFor="amount" className="text-xs">
            Valor (R$)
          </Label>
          <Input
            id="amount"
            type="number"
            min={0}
            step="0.5"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="method" className="text-xs">
            Método
          </Label>
          <select
            id="method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
          >
            <option value="pix">Pix</option>
            <option value="cash">Dinheiro</option>
            <option value="other">Outro</option>
          </select>
        </div>
      </div>
      <Button type="submit" size="sm" className="w-full" disabled={pending}>
        <DollarSign className="mr-1 h-3.5 w-3.5" />
        {pending ? 'Salvando...' : 'Marcar como pago'}
      </Button>
      {err && <p className="text-destructive text-xs">{err}</p>}
    </form>
  )
}
