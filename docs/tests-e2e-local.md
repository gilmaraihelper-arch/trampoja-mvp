# Local E2E tests (Vitest integration)

The TrampoJá MVP doesn't have a fully configured Supabase environment in
local dev, so the standard Playwright route (real browser, real Supabase,
real auth) doesn't work out of the box. To still get meaningful coverage,
we use **Vitest integration tests** that hit the real SQLite DB and
exercise the same code paths the production server actions / route
handlers would, while stubbing Supabase auth.

## Layout

| File                                                              | Purpose                                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/test/test-db.ts`                                             | Per-test DB helpers: `setupTestDb`, `resetDb`, `seedMinimal`, time helpers       |
| `src/db/queries.integration.test.ts`                              | 19 unit/integration tests on the `queries.ts` layer                              |
| `src/app/restaurant/shifts/[id]/actions.integration.test.ts`     | 17 integration tests on the action layer (auth, ownership, IDOR, status guards)   |

Total: **36 tests** covering business logic, ownership/IDOR protection,
and status guards on the action layer. (Note: the local run is
**flaky** — see "Known issues" below.)

## Strategy

- **Real DB, mocked auth.** Each test file's `beforeAll(setupTestDb)`
  drops and re-migrates `./.data/test.db` (separate from the dev DB).
  `beforeEach(resetDb + seedMinimal)` truncates and re-seeds a minimal
  dataset (1 restaurant, 1 freelancer, 1 shift, 1 application).
- **`@/supabase/helpers` is mocked** so `tryGetAuthUser()` returns a
  controlled `auth_user_id`. `getProfileForAuthUser` is also stubbed
  via `vi.mock('@/db/queries', ...)` to map `auth_user_id` →
  `{ type, row.id }`. The other exports of `@/db/queries` are
  re-exported from the real module via `vi.importActual`.
- **`next/cache` and `next/navigation` are mocked** because both
  `revalidatePath` and `redirect` rely on Next.js request context that
  doesn't exist in the test environment.
- **Drizzle tables imported from `@/db/schema`**, not from
  `@/db/queries`, because the `vi.mock` spread `{...actual}` drops
  Drizzle's Symbol metadata and breaks `db.update(table).set(...)`.

## Auth fixture

| `auth_user_id`   | Profile             | row.id        |
| ---------------- | ------------------- | ------------- |
| `auth_OWNER`     | `restaurant`        | `rest_test`   |
| `auth_OTHER`     | `restaurant`        | `rest_OTHER`  |
| `auth_FL`        | `freelancer`        | `fr_test`     |
| `auth_FL_OTHER`  | `freelancer`        | `fr_OTHER`    |

The test code flips between these via `setAuth('auth_OWNER' | 'auth_OTHER' | …)`.

## Running

```bash
pnpm test:ci
```

Expected (when stable): **39/39** pass (3 pre-existing + 19 query + 17 action).

## Known issues

**Flakiness (~1-4 random failures per run).** The most common failure
mode is `UNIQUE constraint failed: freelancers.id` or
`applications.shift_id, applications.freelancer_id` thrown from
`seedMinimal`, which means the previous test's data was not fully
cleared by `resetDb`. Multiple resets, transactions, FK-off, raw SQL
via `sqlite.exec` — none reliably eliminated the issue. Root cause is
suspected to be a Vitest + better-sqlite3 WAL-mode interaction
(cached connection on `globalThis.__trampojaSqlite` survives across
test files, and `setupTestDb` deleting the file doesn't invalidate the
cached handle's view of the data). Investigate further when convenient;
the test value is real even with the flakiness.
