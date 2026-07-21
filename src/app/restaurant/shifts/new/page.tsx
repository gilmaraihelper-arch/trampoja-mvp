import { redirect } from 'next/navigation'
import Link from 'next/link'

import { RestaurantShell } from '@/components/trampoja/restaurant-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

import { getProfileForAuthUser } from '@/db/queries'
import { tryGetAuthUser } from '@/supabase/helpers'
import { createShiftAction } from './actions'

const ROLES = ['Salão', 'Cozinha', 'Bar', 'Caixa', 'Host(ess)']
const DEFAULT_REQUIREMENTS = [
  'Uniforme preto',
  'Pontualidade',
  'Experiência anterior',
  'Boa comunicação',
  'Agilidade',
]

export default async function NewShiftPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const user = await tryGetAuthUser()
  if (!user) redirect('/auth/login')
  const profile = await getProfileForAuthUser(user.id)
  if (!profile || profile.type !== 'restaurant') {
    redirect('/onboarding/restaurant')
  }
  const { error } = await searchParams

  return (
    <RestaurantShell>
      <div className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight">Criar plantão</h1>
        <p className="text-muted-foreground mt-1">
          Preencha os detalhes. Freelancers podem se candidatar assim que você
          publicar.
        </p>
      </div>

      {error && (
        <div className="bg-destructive/10 text-destructive mb-4 rounded-md p-3 text-sm">
          {error}
        </div>
      )}

      <form action={createShiftAction} className="grid gap-6 md:grid-cols-2">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">O básico</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="title">Título do plantão *</Label>
              <Input
                id="title"
                name="title"
                required
                placeholder="Ex: Garçom — Sexta (jantar)"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="role">Função *</Label>
              <select
                id="role"
                name="role"
                required
                className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-sm focus-visible:ring-1 focus-visible:outline-none"
                defaultValue="Salão"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="headcount">Vagas *</Label>
              <Input
                id="headcount"
                name="headcount"
                type="number"
                min={1}
                max={50}
                defaultValue={2}
                required
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Onde & quando</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="neighborhood">Bairro *</Label>
              <Input
                id="neighborhood"
                name="neighborhood"
                required
                placeholder="Centro, Batel, Água Verde…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="address">Endereço (opcional)</Label>
              <Input
                id="address"
                name="address"
                placeholder="Rua XV de Novembro, 123"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="date">Data *</Label>
                <Input id="date" name="date" type="date" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="startTime">Início *</Label>
                <Input id="startTime" name="startTime" type="time" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endTime">Fim *</Label>
                <Input id="endTime" name="endTime" type="time" required />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pagamento</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="payReais">Taxa por hora (R$) *</Label>
              <Input
                id="payReais"
                name="payReais"
                type="number"
                min={0}
                step="0.5"
                placeholder="22.00"
                required
              />
              <p className="text-muted-foreground text-xs">
                Quanto você paga por hora para o freelancer
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bonusReais">Bônus (R$)</Label>
              <Input
                id="bonusReais"
                name="bonusReais"
                type="number"
                min={0}
                step="0.5"
                placeholder="25.00"
              />
              <p className="text-muted-foreground text-xs">
                Opcional. Atrai mais candidatos.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Detalhes extras</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-2">
              <Label>Requisitos (escolha quantos quiser)</Label>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {DEFAULT_REQUIREMENTS.map((r) => (
                  <label key={r} className="flex items-center gap-2 text-sm">
                    <Checkbox name="requirements" value={r} />
                    <span>{r}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dressCode">Dress code (opcional)</Label>
              <Input
                id="dressCode"
                name="dressCode"
                placeholder="Ex: Calça preta, sapato fechado, sem adornos"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Observações (opcional)</Label>
              <Input
                id="description"
                name="description"
                placeholder="Ponto de encontro, instruções de chegada, etc."
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2 md:col-span-2">
          <Button type="button" variant="outline" asChild>
            <Link href="/restaurant/shifts">Cancelar</Link>
          </Button>
          <Button type="submit" size="lg">
            Publicar plantão
          </Button>
        </div>
      </form>
    </RestaurantShell>
  )
}
