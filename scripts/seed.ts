import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

import { db, DB_PATH } from '../src/db/client'
import { ensureDbReady } from '../src/db/init'
import { ensureSeed } from '../src/db/seed'

async function main() {
  await mkdir(dirname(DB_PATH), { recursive: true })
  await ensureDbReady()
  await ensureSeed()
  console.log('Seed OK')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
