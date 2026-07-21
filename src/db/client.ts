import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'

import * as schema from './schema'

const DB_PATH = process.env.TRAMPOJA_DB_PATH || '.data/trampoja.db'
export { DB_PATH }

// Keep a singleton in dev to avoid file locks on hot reload.
type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>
const globalForDb = globalThis as unknown as {
  __trampojaSqlite?: Database.Database
  __trampojaDrizzle?: DrizzleDb
}

function openSqlite() {
  const sqlite = globalForDb.__trampojaSqlite ?? new Database(DB_PATH)
  if (!globalForDb.__trampojaSqlite) {
    globalForDb.__trampojaSqlite = sqlite
  }
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  return sqlite
}

function makeDb(): DrizzleDb {
  return drizzle(openSqlite(), { schema })
}

// `db` is a Proxy that always reads from the latest drizzle instance on
// globalThis. This lets `resetSqliteConnection()` swap the underlying
// SQLite handle (e.g. when the test setup deletes the on-disk DB file
// and re-opens it) without requiring all importers to re-import the
// module.
let _db: DrizzleDb = makeDb()
if (!globalForDb.__trampojaDrizzle) {
  globalForDb.__trampojaDrizzle = _db
}

export const db = new Proxy({} as DrizzleDb, {
  get(_t, key) {
    // Always pick up the latest drizzle instance — covers the
    // `__trampojaDrizzle` swap done by `resetSqliteConnection()`.
    const latest = (globalForDb.__trampojaDrizzle ?? _db) as any
    const v = latest[key]
    return typeof v === 'function' ? v.bind(latest) : v
  },
}) as DrizzleDb

/**
 * Test-only: close the cached sqlite handle and re-open a fresh one.
 * Lets the test setup re-create the on-disk DB file and pick up the new
 * data without the cached handle still pointing at the old (deleted)
 * inode.
 */
export function resetSqliteConnection() {
  if (globalForDb.__trampojaSqlite) {
    try {
      globalForDb.__trampojaSqlite.close()
    } catch {}
  }
  globalForDb.__trampojaSqlite = undefined
  globalForDb.__trampojaDrizzle = makeDb()
  _db = globalForDb.__trampojaDrizzle
}
