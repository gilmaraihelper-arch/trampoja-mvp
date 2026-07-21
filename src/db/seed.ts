import { eq } from 'drizzle-orm'

import { db } from './client'
import { freelancers, restaurants, shifts } from './schema'

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`
}

export async function ensureSeed() {
  const existing = await db.select().from(restaurants).limit(1)
  if (existing.length) return

  const now = new Date()
  const rId = 'rest_1001'
  await db.insert(restaurants).values({
    id: rId,
    name: 'Bistrô do Centro',
    city: 'Curitiba',
    createdAt: now,
    updatedAt: now,
  })

  const fl = [
    {
      id: 'f_001',
      name: 'Ana Souza',
      rating: 48,
      reliability: 95,
      shiftsCompleted: 12,
    },
    {
      id: 'f_044',
      name: 'Camila Rocha',
      rating: 49,
      reliability: 97,
      shiftsCompleted: 23,
    },
    {
      id: 'f_019',
      name: 'Bruno Lima',
      rating: 45,
      reliability: 93,
      shiftsCompleted: 5,
    },
  ]

  await db
    .insert(freelancers)
    .values(fl.map((f) => ({ ...f, createdAt: now, updatedAt: now })))

  await db.insert(shifts).values([
    {
      id: 'rs_1001',
      restaurantId: rId,
      title: 'Garçom — Sexta (jantar)',
      role: 'Salão',
      neighborhood: 'Centro',
      // Próxima sexta às 20:00
      startsAt: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000),
      endsAt: new Date(
        now.getTime() + 3 * 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000,
      ),
      headcount: 3,
      filled: 1,
      status: 'open',
      payRateCents: 2200,
      bonusCents: 2500,
      requirements: JSON.stringify(['Uniforme preto', 'Pontualidade']),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'rs_1002',
      restaurantId: rId,
      title: 'Caixa — Domingo (almoço)',
      role: 'Caixa',
      neighborhood: 'Batel',
      startsAt: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
      endsAt: new Date(
        now.getTime() + 5 * 24 * 60 * 60 * 1000 + 5 * 60 * 60 * 1000,
      ),
      headcount: 1,
      filled: 0,
      status: 'open',
      payRateCents: 2400,
      bonusCents: 1000,
      requirements: JSON.stringify(['Boa comunicação', 'Experiência com PDV']),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'rs_1003',
      restaurantId: rId,
      title: 'Bartender — Sábado (noite)',
      role: 'Bar',
      neighborhood: 'Água Verde',
      startsAt: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
      endsAt: new Date(
        now.getTime() + 2 * 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000,
      ),
      headcount: 2,
      filled: 0,
      status: 'open',
      payRateCents: 2600,
      bonusCents: 3000,
      requirements: JSON.stringify(['Coquetelaria básica', 'Agilidade']),
      createdAt: now,
      updatedAt: now,
    },
  ])

  // sanity read (no-op)
  await db.select().from(restaurants).where(eq(restaurants.id, rId)).limit(1)
}
