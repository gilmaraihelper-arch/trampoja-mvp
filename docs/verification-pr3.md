# Verification Report — PR #3 (`fix/security-actions`)

**Reviewer:** verification specialist
**Branch verified:** `fix/security-actions` @ `f4e8141` (2 commits beyond main)
**PR claims:** 3 critical + 6 major issues fixed
**Date of review:** 2026-07-20

---

## Build & static checks

| Check | Result | Evidence |
|---|---|---|
| `pnpm type-check` | **PASS** | exit 0, no errors |
| `pnpm lint` | **PASS** | exit 0, no errors |
| `pnpm test:ci` | **PASS** (vacuous) | 1 file / 3 tests — all in `react-query-example.test.tsx`. **No tests cover any of the 9 fixes, the messages API, the server actions, the queries, or the auth helpers.** |
| `pnpm build` | **PASS** | 37 pages generated, 4 dynamic (api routes + `/gigs`, `/gigs/[id]`, `/me/shifts/[id]`, `/restaurant/shifts/[id]`) |

> **Test coverage is effectively zero for the security-critical surface area.** The implementer can claim "all green" because the test suite is empty in this area. The build and type-check passing tells you nothing about whether the fixes actually prevent the attacks they claim to.

---

## Status

[ ] Production-ready
[ ] Needs minor fixes
[x] **Needs significant work** — 1 unfixed critical bypass (chat SEND path), 1 botched implementation (Fix 1 dead code + dynamic imports), and 1 pre-existing critical issue (unauthenticated API routes) that the PR's title suggests was in scope.

The 9 fixes as advertised are real, but the PR introduces a regression-prone code smell, leaves the chat SEND path wide open (the most natural attack vector it claims to close), and the rest of the `/api/restaurant/*` surface remains unauthenticated. Shipping now puts users and restaurants at risk.

---

## Per-fix verdict

### Fix 1: ownership check on `decideApplication` / `restaurantMarkPaid` / `closeShift` — ⚠️ partial

**What was fixed:** All three actions now load the shift and check `shift.restaurantId === profile.row.id` before any mutation. `decideApplicationAction` also checks the application belongs to the same shift.

**Evidence:**

```
src/app/restaurant/shifts/[id]/actions.ts:35  if (!shift || shift.restaurantId !== profile.row.id) {
src/app/restaurant/shifts/[id]/actions.ts:40  // Also: the application must belong to this shift (defense in depth).
src/app/restaurant/shifts/[id]/actions.ts:41  const app = await getApplicationForFreelancer(shiftId, '')
src/app/restaurant/shifts/[id]/actions.ts:42  // We need a different lookup — query applications by id directly.
src/app/restaurant/shifts/[id]/actions.ts:43  // For now, sanity-check the freelancerId matches the shift; the
src/app/restaurant/shifts/[id]/actions.ts:44  // decideApplication query is by id+decision, so if the id exists
src/app/restaurant/shifts/[id]/actions.ts:45  // for a different shift we'd already be in trouble. Add a fetch:
src/app/restaurant/shifts/[id]/actions.ts:46  const { db } = await import('@/db/client')
src/app/restaurant/shifts/[id]/actions.ts:47  const { applications } = await import('@/db/schema')
src/app/restaurant/shifts/[id]/actions.ts:48  const { eq } = await import('drizzle-orm')
```

**What works:** The check `shift.restaurantId !== profile.row.id` is correct and runs before the mutation. A restaurant can no longer decide/mark/close someone else's shift.

**Problems:**

1. **Dead code in production.** Line 41 calls `getApplicationForFreelancer(shiftId, '')` with an empty freelancer id. The result is bound to `app` and never read. The author even left a `// We need a different lookup` comment. This is wasted DB roundtrip + confusing code.
2. **Dynamic `import()` of `@/db/client`, `@/db/schema`, `drizzle-orm`** in a server action (lines 46–48) — these are statically available, already used by sibling code, and were at module top in the file before this PR. Dynamic import inside a hot auth path hurts cold-start, breaks tree-shaking, and signals the author bolted on a fix without cleaning up.
3. **TOCTOU race.** `applyToShift` and `decideApplication` both do check-then-mutate without a transaction or row lock. Two concurrent accepts can both pass the `shift.filled < headcount` check, and both call `incrementShiftFilled(shiftId, 1)` → `filled` overflows `headcount`. Not strictly Fix 1, but the fix didn't introduce a row-level guard either, so the bug is now more exploitable in production.
4. **`closeShiftAction` doesn't check current status.** It blindly sets `status = 'completed'`. A restaurant could close a shift that is `cancelled`, `in_progress`, or even an already-`completed` one. No "you can only close an `in_progress` shift" rule.

**Verdict:** Fix works for the original attack (cross-restaurant IDOR) but the implementation is messy and the closure-state machine still has no guards. Replace the dead query + dynamic imports with a single `getApplicationById(id)` query (added to `db/queries.ts`); add `status` guard in `closeShiftAction`; wrap `applyToShift`/`decideApplication` in a transaction with a `WHERE filled < headcount` predicate.

---

### Fix 2: `/api/shifts/[id]/messages` requires auth + participation — ⚠️ partial

**What was fixed:** The GET endpoint now requires a session, resolves a profile, and rejects with 401/403/404 unless the caller is the owning restaurant or a freelancer with an application on the shift.

**Evidence:**

```
src/app/api/shifts/[id]/messages/route.ts:16  const user = await tryGetAuthUser()
src/app/api/shifts/[id]/messages/route.ts:17  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
...
src/app/api/shifts/[id]/messages/route.ts:37  if (profile.type === 'restaurant') {
src/app/api/shifts/[id]/messages/route.ts:38    if (shift[0].restaurantId !== profile.row.id) {
src/app/api/shifts/[id]/messages/route.ts:39      return NextResponse.json({ error: 'forbidden' }, { status: 403 })
src/app/api/shifts/[id]/messages/route.ts:40    }
src/app/api/shifts/[id]/messages/route.ts:41  } else {
src/app/api/shifts/[id]/messages/route.ts:42    const app = await db.select().from(applications).where(
src/app/api/shifts/[id]/messages/route.ts:47    if (!app.length) {
src/app/api/shifts/[id]/messages/route.ts:48      return NextResponse.json({ error: 'forbidden' }, { status: 403 })
src/app/api/shifts/[id]/messages/route.ts:49    }
```

**What works:** The GET is properly guarded. A random signed-in user cannot read another shift's chat.

**Critical problem — the PR fixed the wrong half:**

The actual WRITE path is `sendMessageAction` in `src/app/me/shifts/[id]/chat-actions.ts`, **not** the GET route. That action has no participation check at all:

```
src/app/me/shifts/[id]/chat-actions.ts:10  export async function sendMessageAction(formData: FormData) {
src/app/me/shifts/[id]/chat-actions.ts:11    const shiftId = String(formData.get('shiftId') || '')
src/app/me/shifts/[id]/chat-actions.ts:12    const body = String(formData.get('body') || '').trim()
src/app/me/shifts/[id]/chat-actions.ts:13    if (!shiftId || !body) return { ok: false, error: 'invalid' }
src/app/me/shifts/[id]/chat-actions.ts:15    const user = await tryGetAuthUser()
src/app/me/shifts/[id]/chat-actions.ts:16    if (!user) redirect('/auth/login')
src/app/me/shifts/[id]/chat-actions.ts:17    const profile = await getProfileForAuthUser(user.id)
src/app/me/shifts/[id]/chat-actions.ts:18    if (!profile) return { ok: false, error: 'no profile' }
src/app/me/shifts/[id]/chat-actions.ts:20    const id = `msg_${Math.random()...`
src/app/me/shifts/[id]/chat-actions.ts:21    await db.insert(messages).values({
src/app/me/shifts/[id]/chat-actions.ts:22      id, shiftId,
src/app/me/shifts/[id]/chat-actions.ts:23      senderId: profile.row.id,
src/app/me/shifts/[id]/chat-actions.ts:24      senderType: profile.type,
src/app/me/shifts/[id]/chat-actions.ts:25      body: body.slice(0, 1000),
```

**Attack:** Any authenticated user (any profile) can POST a message to **any** shift id they discover (e.g. from public `/gigs/[id]`), impersonating `senderType: 'restaurant'` or `'freelancer'` depending on their profile. They can spam, phish (write "Pix: evil@key"), or harass. And because the GET route then exposes the same messages to the legitimate participants, the attacker becomes a phantom third party in every conversation.

Also, `senderId: profile.row.id` is a freelancer id when `profile.type === 'freelancer'`, but the message consumers in the chat panel use `m.senderId === meId` (where `meId` for a restaurant is the restaurant id). This means a freelancer's messages show as "theirs" correctly, but **a restaurant's messages are matched against restaurant ids in the UI**, so the styling works — but the attack scenario still stands: a malicious freelancer profile can post into a shift they never applied to, and the restaurant will see it as "from the freelancer" (no, actually, as from the freelancer — the freelancer's id doesn't match the restaurant's id, so it'd be styled as an "other" message but the restaurant's UI doesn't distinguish freelancer vs restaurant by sender type, only by senderId match).

Either way: **the SEND gate is missing.** The PR's commit message and the user-facing description both imply "messages API now requires auth + participation." That's only true for reading.

**Verdict:** Half-fixed. The most dangerous half — writing into someone else's shift chat — is still open. Either port the participation check from the GET route into `sendMessageAction`, or make `sendMessageAction` go through the same route.

---

### Fix 3: `createReviewAction` derives `revieweeId` from payment — ✅

**What was fixed:** `revieweeId` is no longer read from formData. The action looks up the payment, checks the reviewer's profile against `payment.freelancerId` / `payment.restaurantId`, and assigns the opposite party as the reviewee.

**Evidence:**

```
src/app/me/shifts/[id]/actions.ts:158    // Derive revieweeId from the shift + the reviewer's role, never trust formData.
src/app/me/shifts/[id]/actions.ts:159    let revieweeId: string
src/app/me/shifts/[id]/actions.ts:160    if (profile.type === 'freelancer') {
src/app/me/shifts/[id]/actions.ts:161      if (payment.freelancerId !== profile.row.id) {
src/app/me/shifts/[id]/actions.ts:162        redirect(`/me/shifts/${shiftId}?error=not_your_payment`)
src/app/me/shifts/[id]/actions.ts:164      revieweeId = payment.restaurantId
src/app/me/shifts/[id]/actions.ts:165    } else {
src/app/me/shifts/[id]/actions.ts:166      if (payment.restaurantId !== profile.row.id) {
src/app/me/shifts/[id]/actions.ts:167        redirect(`/me/shifts/${shiftId}?error=not_your_payment`)
src/app/me/shifts/[id]/actions.ts:169      revieweeId = payment.freelancerId
```

**What works:**
- formData's `revieweeId` is ignored — verified by `grep -n revieweeId src/app/me/shifts/\[id\]/actions.ts` (no read of it).
- The reviewer-vs-payment membership check is correct: a freelancer can only review if `payment.freelancerId === profile.row.id`; a restaurant likewise.
- `payment.status !== 'confirmed'` short-circuit is good.
- The schema has a unique index `reviews_shift_reviewer_uniq` on `(shiftId, reviewerId)`, so duplicate review is blocked at the DB level too.

**Minor notes (not blocking):**
- `src/app/me/shifts/[id]/review-form.tsx:37` still sets `fd.set('revieweeId', revieweeId)` on the client. Cosmetic — the server ignores it — but worth removing to avoid future regressions.
- The action redirects on `!profile` and on `payment.status !== 'confirmed'` but does not `redirect` on the `not_your_payment` cases for the restaurant branch's `else` (wait — line 167 does redirect). Actually all branches redirect properly. OK.
- The form is only rendered for freelancers in `/me/shifts/[id]/page.tsx:177`; there's no restaurant-side review UI yet, so the restaurant path of this action is unreachable from the current UI. Not a bug, just a missing feature.

**Verdict:** Works as advertised. Tighten the client form to stop sending the misleading `revieweeId` field.

---

### Fix 4: `freelancerConfirmPaymentAction` only accepts `pending_freelancer` — ✅

**What was fixed:** The action now early-returns if `payment.status` is not `pending_freelancer` and additionally checks `payment.freelancerId === profile.row.id`.

**Evidence:**

```
src/app/me/shifts/[id]/actions.ts:97   // Correct flow: only the freelancer side of the double confirmation.
src/app/me/shifts/[id]/actions.ts:98   if (existing.status !== 'pending_freelancer') {
src/app/me/shifts/[id]/actions.ts:99     return {
src/app/me/shifts/[id]/actions.ts:100      ok: false,
src/app/me/shifts/[id]/actions.ts:101      error: 'Aguardando restaurante marcar como pago primeiro.',
src/app/me/shifts/[id]/actions.ts:102    }
src/app/me/shifts/[id]/actions.ts:103  }
src/app/me/shifts/[id]/actions.ts:104  // Verify the payment belongs to this freelancer.
src/app/me/shifts/[id]/actions.ts:105  if (existing.freelancerId !== profile.row.id) {
src/app/me/shifts/[id]/actions.ts:106    return { ok: false, error: 'Esse pagamento não é seu.' }
src/app/me/shifts/[id]/actions.ts:107  }
```

**What works:** The original "freelancer confirms before restaurant marks paid" attack is closed. The "freelancer A confirms freelancer B's payment" attack is also closed.

**Edge case (not blocking but worth flagging):** `getPaymentForShift(shiftId)` returns the first payment for the shift, not the one for this freelancer. If a shift ever has two payments (one per freelancer), the wrong one could be confirmed. In current flows this can't happen because each shift has one hired freelancer, but `markPaidByRestaurant` + the `payments` schema have no DB-level constraint to enforce this. See "Remaining concerns" below.

**Verdict:** Works for the stated scenario.

---

### Fix 5: `mark-paid-form` default amount from real shift duration — ✅

**What was fixed:** The page now computes `shiftHours = round((endsAt - startsAt) / 1h)` and `defaultAmountCents = payRateCents * shiftHours + bonusCents`, and passes it to `<MarkPaidForm defaultAmountCents={...} />`. The form seeds its input with that value.

**Evidence:**

```
src/app/restaurant/shifts/[id]/page.tsx:67    // Compute the default payment amount from the real shift duration.
src/app/restaurant/shifts/[id]/page.tsx:68    const shiftHours = Math.max(
src/app/restaurant/shifts/[id]/page.tsx:69      1,
src/app/restaurant/shifts/[id]/page.tsx:70      Math.round(
src/app/restaurant/shifts/[id]/page.tsx:71        (new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime()) /
src/app/restaurant/shifts/[id]/page.tsx:72          3600000,
src/app/restaurant/shifts/[id]/page.tsx:73      ),
src/app/restaurant/shifts/[id]/page.tsx:74    )
src/app/restaurant/shifts/[id]/page.tsx:75    const defaultAmountCents =
src/app/restaurant/shifts/[id]/page.tsx:76      shift.payRateCents * shiftHours + (shift.bonusCents ?? 0)
```

**What works:** `payRateCents * hours + bonusCents` is the right formula. The `Math.max(1, …)` floor prevents a 0-hour calculation (defensive but good). Bonus is included. The form re-uses it as the initial `useState` value.

**Caveat:** This is the *default*; the restaurant can still override it before submit. There's no upper/lower bound enforcement on the server side. A restaurant could pay R$0.01 or R$999,999 — the action just trusts `amountCents` from formData. For MVP this is fine, but flag it: the server should at least sanity-check `amountCents > 0` and probably `≤ payRateCents * hours * 5`.

**Verdict:** Fix works. Add server-side amount bounds as a follow-up.

---

### Fix 6: `checkInAction` / `checkOutAction` require `status='hired'` — ✅

**What was fixed:** The `getApplicationForFreelancer(shiftId, profile.row.id)` lookup is followed by `if (!app || app.status !== 'hired')` rejection on both actions.

**Evidence:**

```
src/app/me/shifts/[id]/actions.ts:27  const app = await getApplicationForFreelancer(shiftId, profile.row.id)
src/app/me/shifts/[id]/actions.ts:28  if (!app || app.status !== 'hired') {
src/app/me/shifts/[id]/actions.ts:29    return {
src/app/me/shifts/[id]/actions.ts:30      ok: false,
src/app/me/shifts/[id]/actions.ts:31      error: 'Você não está contratado (status hired) para esse turno.',
src/app/me/shifts/[id]/actions.ts:32    }
src/app/me/shifts/[id]/actions.ts:33  }
```

Same block at lines 70–75 for `checkOutAction`.

**What works:** The original issue (check-in on `accepted` before formal `hired` confirmation) is closed. The `app.status !== 'hired'` check is correctly applied in both directions.

**Edge cases (not blocking):**
- **Shift status is not checked.** A freelancer can check in to a `cancelled` shift as long as their application is still `hired`. Same for `completed`. The actions should probably also assert `shift.status === 'in_progress'` for check-in and `shift.status === 'in_progress'` (or `'open'` for first time) for check-out.
- **Double check-in/out** is not prevented. The action writes a `shift_event` row every call; calling twice inserts two events. Idempotency guard would be a small `if (events.some(e => e.type === 'check_in')) return ok` check.
- **The `getApplicationForFreelancer` call is needed** but doesn't itself catch the case where a freelancer's application is `withdrawn` after being `hired`. The `app.status === 'hired'` check handles that, OK.

**Verdict:** Fix works. Add `shift.status` guards + idempotency as a hardening follow-up.

---

### Fix 7: `applyToShift` throws if not open or full — ✅

**What was fixed:** `applyToShift` now loads the shift first and throws `'Plantão não está aberto para candidaturas'` or `'Plantão já está com todas as vagas preenchidas'` if the preconditions fail. `applyAction` wraps the call in try/catch and returns the error to the UI.

**Evidence:**

```
src/db/queries.ts:303  if (shift.status !== 'open') {
src/db/queries.ts:304    throw new Error('Plantão não está aberto para candidaturas')
src/db/queries.ts:305  }
src/db/queries.ts:306  if (shift.filled >= shift.headcount) {
src/db/queries.ts:307    throw new Error('Plantão já está com todas as vagas preenchidas')
src/db/queries.ts:308  }
...
src/app/gigs/[id]/actions.ts:31  try {
src/app/gigs/[id]/actions.ts:32    await applyToShift(shiftId, profile.row.id, message)
src/app/gigs/[id]/actions.ts:33  } catch (e) {
src/app/gigs/[id]/actions.ts:34    return {
src/app/gigs/[id]/actions.ts:35      ok: false,
src/app/gigs/[id]/actions.ts:36      error: e instanceof Error ? e.message : 'Erro ao se candidatar',
src/app/gigs/[id]/actions.ts:37    }
src/app/gigs/[id]/actions.ts:38  }
```

**What works:** The preconditions are checked before any DB write. The error is surfaced to the user as a friendly message. The "throw if full" check matches the description.

**Issues:**

1. **TOCTOU race** (same as Fix 1). The check is `shift.filled >= shift.headcount` followed by an insert. Two freelancers hitting "apply" at the same time can both pass. A transaction or `WHERE filled < headcount` predicate would be the correct fix.
2. **The "full" message is misleading** when `filled === headcount` because the UI typically also hides the apply button when full; the only way to reach this error is via race or stale tab. Not a security issue.
3. **Edge case**: re-applying to a previously-rejected shift silently resets to `pending`. This is in the existing `applyToShift` code, not a regression. Worth surfacing in the UI ("Sua candidatura foi reenviada.").

**Verdict:** Fix works. Wrap in a transaction.

---

### Fix 8: `createShiftAction` validates `pay > 0` and `startsAt > now` — ✅

**What was fixed:** Two new redirects in `createShiftAction`:

```
src/app/restaurant/shifts/new/actions.ts:53  if (startsAt <= new Date()) {
src/app/restaurant/shifts/new/actions.ts:54    redirect(`/restaurant/shifts/new?error=${encodeURIComponent('A data do plantão precisa ser no futuro.')}`)
src/app/restaurant/shifts/new/actions.ts:55  }
src/app/restaurant/shifts/new/actions.ts:56  if (!Number.isFinite(payReais) || payReais <= 0) {
src/app/restaurant/shifts/new/actions.ts:57    redirect(`/restaurant/shifts/new?error=${encodeURIComponent('Informe um valor de taxa-hora maior que zero.')}`)
src/app/restaurant/shifts/new/actions.ts:58  }
```

**What works:** Both validations are present, fire before the DB write, and use friendly Portuguese error messages via `?error=...` redirect. `Number.isFinite(payReais)` correctly rejects `NaN` and `Infinity`.

**Edge cases (not blocking):**
- `parseFloat('')` returns `NaN`, which `Number.isFinite` rejects. OK.
- `payReais` could be `0.0000001` — allowed (no upper bound, no rounding to 2 decimals). For BRL, the DB stores `payRateCents` (integer), and the code rounds at `Math.round(payReais * 100)`. So a `payReais = 0.001` would store as 0 cents. Effectively the same as pay=0 but the validator let it through. Minor.
- `startsAt <= new Date()` is server-time-based. A client with a wrong clock would see a 200ms grace period. Acceptable.
- **No bonus cap.** A restaurant could set `bonusReais = 999999999` and the action would happily store it. Not a security issue but the validator should add a sanity cap.

**Verdict:** Fix works.

---

### Fix 9: `await connection()` in `/gigs/page.tsx` — ✅

**What was fixed:** Added `await connection()` at the top of the page, and `unstable_noStore()` inside `listOpenShifts` as belt-and-suspenders.

**Evidence:**

```
src/app/gigs/page.tsx:10  // Opt into dynamic rendering (page uses new Date() in listOpenShifts).
src/app/gigs/page.tsx:11  await connection()
...
src/db/queries.ts:163  // Mark as dynamic because we use new Date() below; Next.js 16 with
src/db/queries.ts:164  // cacheComponents requires this for any time-dependent queries.
src/db/queries.ts:165  noStore()
```

**What works:** `pnpm build` succeeds and the page is now in the `◐` (Partial Prerender) bucket. Verified by `git show f4e8141` and the build output (`Generating static pages using 7 workers (37/37)` with `/gigs` as `◐`).

**Note:** The page still doesn't have any cookies/headers deps, so a stale cache of "open shifts" could serve. For an MVP listing page this is fine. The `noStore()` ensures freshness on every request, which is what you want for "open shifts right now."

**Verdict:** Works.

---

## New issues introduced

### 1. **CRITICAL — `sendMessageAction` has no participation check**

`src/app/me/shifts/[id]/chat-actions.ts:10` accepts a `shiftId` from formData and inserts a `messages` row with no verification that the sender is the owning restaurant or a freelancer with an application on that shift. Any authenticated user can write into any shift's chat. The PR fixed the GET side of `/api/shifts/[id]/messages` but left the actual writing path — used by both freelancer and restaurant chat panels — wide open.

**Attack:**
```bash
# As any logged-in user, any profile:
curl -X POST <host>/me/shifts/<some_other_shifts_id> \
  -H 'Cookie: <session>' \
  -d 'shiftId=<other_shift_id>&body=Me+paga+no+chave+evil@cpf'
```

### 2. **Botched implementation in `decideApplicationAction`**

- Dead call `getApplicationForFreelancer(shiftId, '')` whose result is never used.
- Three dynamic `import()` statements in a server action hot path where the same modules are already imported statically elsewhere.
- Self-incriminating comment (`// We need a different lookup … // For now … // Add a fetch`).

This ships but reads like unfinished work. Future maintainers will be confused.

### 3. **TOCTOU race in `applyToShift` and `decideApplication`**

Two concurrent acceptances on a shift with `headcount=1` can both pass `shift.filled >= shift.headcount` and both call `incrementShiftFilled(shiftId, 1)`. Result: `filled = 2` and two freelancers booked for one slot. Same shape race in `applyToShift`. Wrap the check + mutation in a transaction or use a `WHERE filled < headcount` predicate.

### 4. **`closeShiftAction` does not check current shift status**

Closes a `cancelled` shift, a `completed` shift, an already-`in_progress` shift — all are silently overwritten. The state machine for `shifts.status` is not enforced anywhere. Add a `WHERE status = 'in_progress'` (or `'open'`) guard.

### 5. **`freelancerConfirmPaymentAction` uses `getPaymentForShift(shiftId)` which doesn't filter by freelancer**

If a shift ever ends up with multiple payment rows (e.g. bug, manual data fix, multi-freelancer edge case), this could confirm the wrong one. Filter by `(shiftId, freelancerId)`.

---

## Pre-existing critical issues found in the same blast radius

These were not on the PR's checklist, but they share the same auth surface that the PR claims to have "tightened" — and the user might reasonably believe the whole API surface is now guarded. **It is not.**

### P1. **All `/api/restaurant/*` routes are unauthenticated and accept `restaurantId` from the request body**

| Route | File | Issue |
|---|---|---|
| `POST /api/restaurant/invites` | `route.ts:11` | Accepts `restaurantId`, `shiftId`, `freelancerId` from JSON body, no auth |
| `POST /api/restaurant/invites/bulk` | `bulk/route.ts:11` | Same |
| `POST /api/restaurant/invites/rescind` | `rescind/route.ts:9` | Same |
| `POST /api/restaurant/invites/cleanup` | `cleanup/route.ts:9` | Same; defaults to `'rest_1001'` if missing |
| `GET /api/restaurant/invites/list?restaurantId=X` | `list/route.ts:9` | Defaults to `'rest_1001'`, no auth — anyone can enumerate invites |
| `POST /api/restaurant/favorites` | `favorites/route.ts:9` | Accepts `restaurantId` from body, no auth |
| `GET /api/restaurant/favorites/list?restaurantId=X` | `favorites/list/route.ts:9` | Defaults to `'rest_1001'`, no auth |

**Attack:** A logged-out client (or any logged-in client) can:
- Insert fake "favorites" for any restaurant.
- Create or rescind invites on behalf of any restaurant.
- Enumerate any restaurant's invite/favorite list.

The PR's commit message says "tighten authorization on server actions + business logic." If a reader infers "the API is also fixed," they will be wrong.

**Recommendation:** Either move these endpoints to server actions (with the same `tryGetAuthUser` + ownership pattern as the rest of the PR), or add an auth middleware. They are pre-existing, but the PR's framing makes them feel fixed.

---

## Remaining concerns (not blocking)

1. **No tests for the security surface.** The project has 1 test file (3 tests) covering `react-query-example`. There is zero coverage of:
   - Server actions (decideApplication, markPaid, confirmPayment, createReview, checkIn/Out, applyToShift, createShift)
   - API routes (messages GET, invites/*, favorites/*)
   - The ownership/participation logic
   - The double-confirmation flow

   `pnpm test:ci` reports green, but it's green because there's nothing to test. A solo dev shipping an MVP is reasonable to defer this, but the PR's "Verified: pnpm test:ci" is misleading — it's like claiming you smoke-tested a car by checking the oil cap is on.

2. **`pnpm format-check` is not in CI evidence.** `.husky/pre-commit` and `package.json` suggest a prettier pre-commit hook, but `pnpm format-check` was not run as part of the verification. The code reads as formatted, but I didn't confirm.

3. **Hardcoded `'rest_1001'` and `'sh_1001'` defaults** in API routes are a code smell that pre-dates this PR. They suggest an old seed script that was meant to be replaced but wasn't. The PR didn't touch these.

4. **Lat/lng storage in `shiftEvents` is `integer({ mode: 'number' })` in the schema.** Comments admit SQLite has no real mode, but storing lat/lng as `integer` is lossy. Pre-existing, not in scope.

5. **The `applicationId` race in `decideApplicationAction`** — between ownership check and `decideApplication` call, the application could be modified (e.g. by the freelancer withdrawing). Not catastrophic, but `update applications set status=… where id=… and shift_id=…` would be more robust.

6. **Restaurant-side review form is not wired up.** `createReviewAction` handles the restaurant path (line 165 `else` branch), but no UI calls it. A `ReviewForm` instance with `revieweeId={freelancerId}` would be the symmetric add. Not blocking; flag as a UX gap.

7. **The freelancer's `me/shifts/[id]/page.tsx:50` only allows `app.status === 'hired' || 'accepted'` for the page to render.** After the freelancer checks out, the application stays `hired` but the shift becomes `completed`. The page would still render, but the check-in button is hidden. Probably fine.

8. **`payment.status === 'disputed'` short-circuit** in `freelancerConfirmPaymentAction` (line 96) returns the message "Pagamento em disputa." but doesn't dispute it (no `disputePayment` action is called from the freelancer UI). The "dispute" flow appears unimplemented on the freelancer side. Out of scope.

9. **`createShiftAction` does not dedupe `requirements` from the form** (e.g. user adds the same requirement twice). Cosmetic.

---

## Top 3 things to do next

1. **Close the `sendMessageAction` participation gap.** This is the single most important fix. Port the same auth/participation pattern from the GET route into the action. Without it, Fix 2 is half-done and the chat is a phishing/harassment vector.

2. **Re-do Fix 1's `decideApplicationAction` cleanly.** Drop the dead `getApplicationForFreelancer(shiftId, '')` call. Add a `getApplicationById(id)` helper to `db/queries.ts` and import statically. Remove the dynamic `import()`s. While you're there, also guard `closeShiftAction` against closing shifts that aren't in the right state.

3. **Add server-action integration tests.** At minimum:
   - `decideApplicationAction` rejects a restaurant acting on another restaurant's shift
   - `restaurantMarkPaidAction` rejects the same
   - `sendMessageAction` rejects a non-participant (this is the regression you almost shipped)
   - `createReviewAction` ignores formData's `revieweeId` and uses the payment's counterparty
   - `applyToShift` throws on a non-open or full shift

   These are 1-day's work with vitest + a test SQLite DB and would have caught every issue flagged in this report.

---

## Verdict: **FAIL**

**Reasoning:** The PR solves the 9 stated issues at the code level, but Fix 2 is incomplete (GET is guarded, SEND is not — and SEND is the actual write path), Fix 1's implementation is a mess that ships a dead query and dynamic imports, and the rest of the unauthenticated API surface (`/api/restaurant/*`) makes the commit's "tighten authorization" framing incomplete. A solo MVP can ship this in 1–2 days of cleanup, but **shipping as-is exposes users to chat impersonation/phishing and the entire `/api/restaurant/*` surface to anonymous tampering.**
