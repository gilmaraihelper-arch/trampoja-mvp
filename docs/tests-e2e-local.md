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

Total: **44 tests** covering business logic, ownership/IDOR protection,
status guards, and chat/review authorization on the action layer.
Plus 3 pre-existing tests in
`src/components/react-query-example.test.tsx` for a grand total of
**47 tests**, all passing locally.

## Strategy

- **Real DB, mocked auth.** Each Vitest worker (one per test file in
  default config) gets its own SQLite file at
  `./.data/test.<worker-id>.db` (separate from the dev DB and from
  other test files). The worker-id-based path is set in
  `vitest.setup.ts`; `setupTestDb` (in `beforeAll`) drops and
  re-migrates the file. `beforeEach(resetDb + seedMinimal)` truncates
  and re-seeds a minimal dataset (1 restaurant, 1 freelancer, 1
  shift, 1 application).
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

Expected: **47/47** pass (3 pre-existing + 19 query + 25 action).
Verified stable across 10 consecutive local runs.

## Action coverage matrix

| Action                          | Status     | Notes                                              |
| ------------------------------- | ---------- | -------------------------------------------------- |
| `decideApplicationAction`       | ✅ Covered  | auth, cross-restaurant IDOR, shift mismatch, already-decided |
| `closeShiftAction`              | ✅ Covered  | status guard (cancelled), ownership                |
| `restaurantMarkPaidAction`      | ✅ Covered  | cross-restaurant rejection, happy path             |
| `checkInAction` / `checkOutAction` | ✅ Covered  | idempotency, hired-only, no check-in before check-out |
| `freelancerConfirmPaymentAction`| ✅ Covered  | cross-freelancer IDOR, status guard                 |
| `sendMessageAction`             | ✅ Covered  | chat bypass (round-2 fix), no auth, applied freelancer only, owning restaurant only |
| `createReviewAction`            | ✅ Covered  | revieweeId from payment (round-1 fix), not-confirmed guard, invalid rating |
| `applyAction` (gigs/[id])       | ❌ Not covered (uses `createClient` + `cookies()`, not `tryGetAuthUser`) | Mocks would be heavier; lower priority |
| `createShiftAction` (restaurant new shift) | ❌ Not covered (UI flow + redirect) | Lower priority |
