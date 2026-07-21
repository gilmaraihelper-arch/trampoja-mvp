/**
 * Helpers para testes de integracao que usam o DB SQLite real.
 *
 * Uso:
 *   import { setupTestDb, resetDb, seedMinimal } from '@/test/test-db'
 *   beforeEach(() => resetDb())
 *   beforeAll(() => setupTestDb())
 */

import { rmSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import { runMigrations } from '@/db/migrate'
import {
  applications,
  favorites,
  freelancers,
  invites,
  messages,
  payments,
  restaurants,
  reviews,
  shiftEvents,
  shifts,
} from '@/db/schema'
import { db, resetSqliteConnection } from '@/db/client'

// Force a separate test DB before any imports of @/db/client.
// Prefer the path set by vitest.setup.ts (which is unique per worker,
// so per test file in default config) so each file gets its own fresh
// DB and there's no cross-file pollution.
const TEST_DB_PATH = resolve(
  process.cwd(),
  process.env.TRAMPOJA_DB_PATH ?? './.data/test.db',
)
process.env.TRAMPOJA_DB_PATH = TEST_DB_PATH

export function setupTestDb() {
  mkdirSync(dirname(TEST_DB_PATH), { recursive: true })
  try {
    rmSync(TEST_DB_PATH, { force: true })
  } catch {}
  try {
    rmSync(`${TEST_DB_PATH}-wal`, { force: true })
  } catch {}
  try {
    rmSync(`${TEST_DB_PATH}-shm`, { force: true })
  } catch {}
  // Close the cached better-sqlite3 handle so it picks up the new
  // (just-created) DB file. Without this, the cached handle still
  // points at the old (deleted) inode and `runMigrations()` fails
  // with a "disk I/O error" on CI.
  resetSqliteConnection()
  runMigrations()
}

export function resetDb() {
  // Delete all rows from each table (FK-aware order).
  db.delete(reviews).run()
  db.delete(messages).run()
  db.delete(payments).run()
  db.delete(shiftEvents).run()
  db.delete(applications).run()
  db.delete(invites).run()
  db.delete(favorites).run()
  db.delete(shifts).run()
  db.delete(freelancers).run()
  db.delete(restaurants).run()
}

export function nowMinusHours(h: number) {
  return new Date(Date.now() - h * 60 * 60 * 1000)
}

export function nowPlusHours(h: number) {
  return new Date(Date.now() + h * 60 * 60 * 1000)
}

let idCounter = 0
export function makeId(prefix: string) {
  idCounter += 1
  return `${prefix}_test_${idCounter}_${Date.now().toString(16)}`
}

/**
 * Seeds a minimal dataset:
 *  - 1 restaurant (rest_test) linked to auth_OWNER
 *  - 1 freelancer (fr_test) linked to auth_FL
 *  - 1 shift in the future (shift_test)
 *  - 1 application (pending)
 */
export function seedMinimal() {
  const now = new Date()
  db.insert(restaurants)
    .values({
      id: 'rest_test',
      name: 'Restaurante Test',
      city: 'Curitiba',
      authUserId: 'auth_OWNER',
      createdAt: now,
      updatedAt: now,
    })
    .run()

  db.insert(freelancers)
    .values({
      id: 'fr_test',
      name: 'Freelancer Test',
      rating: 45,
      reliability: 90,
      shiftsCompleted: 0,
      authUserId: 'auth_FL',
      createdAt: now,
      updatedAt: now,
    })
    .run()

  const start = new Date(now.getTime() + 24 * 60 * 60 * 1000) // amanhã
  const end = new Date(start.getTime() + 6 * 60 * 60 * 1000) // +6h
  db.insert(shifts)
    .values({
      id: 'shift_test',
      restaurantId: 'rest_test',
      title: 'Garçom — Sexta',
      role: 'Salão',
      neighborhood: 'Centro',
      startsAt: start,
      endsAt: end,
      headcount: 2,
      filled: 0,
      status: 'open',
      payRateCents: 2000,
      bonusCents: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run()

  db.insert(applications)
    .values({
      id: 'app_test',
      shiftId: 'shift_test',
      freelancerId: 'fr_test',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    })
    .run()
}
