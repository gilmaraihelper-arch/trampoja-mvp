// Force a separate test DB before any import of @/db/client.
// Also ensure the .data directory exists so better-sqlite3 can open the
// file the first time @/db/client.ts is loaded (it's loaded during test
// file imports, before any beforeAll hook runs).
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const TEST_DB_DIR = resolve(process.cwd(), '.data')
mkdirSync(TEST_DB_DIR, { recursive: true })
// Use the vitest worker id (set per worker process) to give each test
// file its own DB. Vitest assigns one worker per test file when running
// in default config, so this gives full per-file isolation and
// eliminates the cross-file pollution that made earlier test runs
// flaky.
const workerId = process.env.VITEST_WORKER_ID ?? 'main'
const TEST_DB_PATH = `./.data/test.${workerId}.db`
process.env.TRAMPOJA_DB_PATH = TEST_DB_PATH

import { server } from '@/mocks/server'
import { QueryCache } from '@tanstack/react-query'
import '@testing-library/jest-dom/vitest'

const queryCache = new QueryCache()

beforeAll(() => server.listen())

afterEach(() => {
  server.resetHandlers()
  queryCache.clear()
})

afterAll(() => server.close())
