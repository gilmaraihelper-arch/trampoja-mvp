import Link from 'next/link'
import { connection } from 'next/server'

import { AppShell } from '@/components/trampoja/app-shell'
import { ShiftCard } from '@/components/trampoja/shift-card'
import { EmptyState } from '@/components/trampoja/empty-state'
import { listOpenShifts } from '@/db/queries'
import { Briefcase } from 'lucide-react'

export default async function GigsPage() {
  // Opt into dynamic rendering (page uses new Date() in listOpenShifts).
  await connection()
  const shifts = await listOpenShifts({ city: undefined })

  return (
    <AppShell>
      <div className="flex flex-col gap-8">
        <section className="via-background relative overflow-hidden rounded-3xl border bg-gradient-to-br from-orange-50 to-emerald-50/60 px-6 py-8 md:px-10">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage:
                'linear-gradient(#000 1px, transparent 1px), linear-gradient(90deg, #000 1px, transparent 1px)',
              backgroundSize: '72px 72px',
            }}
          />
          <div className="relative">
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
              Vagas em Curitiba
            </h1>
            <p className="text-muted-foreground mt-2 max-w-2xl">
              Turnos avulsos com pagamento combinado (Pix/dinheiro).
              Candidate-se em um clique e o restaurante te aprova em minutos.
            </p>
          </div>
        </section>

        {shifts.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="Nenhuma vaga aberta no momento"
            description="Volte mais tarde ou ative as notificações para ser avisado quando surgir uma oportunidade."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {shifts.map((s) => (
              <ShiftCard key={s.id} shift={s} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
