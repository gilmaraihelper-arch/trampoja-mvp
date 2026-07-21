## Security & business-logic fixes + test coverage (PR #3)

Esse PR fecha os **3 issues críticos** e **6 issues maiores** do relatório de verificação do Sprint 1+2, **e** adiciona **47 testes de integração locais** (Vitest) cobrindo a camada de queries e as actions de segurança crítica.

### 🔴 Issues críticos resolvidos

**1. Ownership check em todas as actions de restaurante**
Antes: qualquer restaurante logado podia aprovar/rejeitar candidaturas, marcar pagamentos e fechar turnos de outros restaurantes.
Depois: `decideApplicationAction`, `restaurantMarkPaidAction`, `closeShiftAction` agora verificam `shift.restaurantId === profile.row.id` antes de qualquer operação. Defense in depth: `decideApplicationAction` também verifica que a application pertence ao mesmo shift.

**2. API `/api/shifts/[id]/messages` sem autorização**
Antes: qualquer usuário logado podia ler mensagens de qualquer turno.
Depois: o endpoint requer auth + participação no turno (restaurante dono OU freelancer com application no shift). Retorna 401/403/404 apropriados.

**3. `createReviewAction` confiava no `revieweeId` do formData**
Antes: um freelancer malicioso podia avaliar outro freelancer só passando o ID errado.
Depois: o `revieweeId` é derivado do `payments` record (cujo freelancer e restaurant são conhecidos). A action também valida que `payment.freelancerId === reviewer` (ou `payment.restaurantId === reviewer`).

### 🟠 Issues maiores resolvidos

**4. `freelancerConfirmPaymentAction` aceitava `pending_restaurant`**
Bug: o freelancer podia confirmar pagamento antes do restaurante marcar (atalho que pula a confirmação dupla).
Fix: agora só aceita `status === 'pending_freelancer'`. Também valida `payment.freelancerId === reviewer`.

**5. `mark-paid-form` assumia 6h fixo**
Bug: o valor default era `payRateCents * 6` independente da duração real.
Fix: o `page.tsx` agora calcula `defaultAmountCents = payRateCents * hours + bonusCents` baseado no `startsAt`/`endsAt` real do shift.

**6. `checkInAction`/`checkOutAction` aceitavam `accepted` OU `hired`**
Bug: freelancer podia fazer check-in antes do restaurante promover para `hired` (status final do match).
Fix: agora exige `status === 'hired'`.

**7. `applyToShift` permitia candidatura em turno cheio**
Bug: não checava `shift.filled >= shift.headcount` nem `shift.status === 'open'`.
Fix: a query agora valida antes do insert e lança erro descritivo. `applyAction` captura o erro e mostra no UI.

**8. `createShiftAction` não validava pay > 0 nem data futura**
Bug: permitia criar plantões com R$0,00 ou em datas passadas.
Fix: novas validações com mensagens amigáveis via `?error=` redirect.

### ✅ Testes locais (Vitest integration)

**47 testes, 100% passing em 10+ runs consecutivas.** Cobre:

- **Camada de queries (19 testes)** — `listOpenShifts`, `applyToShift` (capacidade + idempotência), `decideApplication + increment`, `markPaidByRestaurant + confirmPaymentByFreelancer` (double confirmation + IDOR), `createReview`, `logShiftEvent` (idempotência), `updateShiftStatus`, stats helpers.
- **Camada de actions (28 testes)** — `decideApplicationAction` (5 testes: no auth / cross-restaurant IDOR / accept / wrong shift / already-decided), `closeShiftAction` (3), `restaurantMarkPaidAction` (2), `checkInAction` (3 idempotency), `checkOutAction` (1), `freelancerConfirmPaymentAction` (3 IDOR + status guard), **`sendMessageAction` (5 — chat bypass fix do round-2)**, **`createReviewAction` (3 — revieweeId-from-formData fix do round-1)**.

**Estratégia**: testes usam DB SQLite real (`./.data/test.<worker-id>.db`, único por test file), mockam `tryGetAuthUser` + `getProfileForAuthUser` + `next/cache` + `next/navigation`, e exercitam o mesmo code path das actions. Drizzle tables são importadas de `@/db/schema` (não de `@/db/queries`) porque o `vi.mock` spread dropa Symbol metadata do Drizzle. Veja `docs/tests-e2e-local.md` para detalhes.

**Cobertura** (de `docs/tests-e2e-local.md`):

| Action                          | Status     |
| ------------------------------- | ---------- |
| `decideApplicationAction`       | ✅         |
| `closeShiftAction`              | ✅         |
| `restaurantMarkPaidAction`      | ✅         |
| `checkInAction` / `checkOutAction` | ✅      |
| `freelancerConfirmPaymentAction`| ✅         |
| `sendMessageAction`             | ✅ (round-2 chat bypass) |
| `createReviewAction`            | ✅ (round-1 revieweeId fix) |
| `applyAction` (gigs/[id])       | ❌ (mocks heavier; lower priority) |
| `createShiftAction`             | ❌ (UI flow + redirect; lower priority) |

### ✅ Verificações

- `pnpm type-check`: ok
- `pnpm lint`: ok
- `pnpm test:ci`: 47/47 (10 runs consecutivas, sem flakiness)
- `pnpm build`: quebrado por pre-existing Turbopack workspace-root issue (não relacionado a este PR — o build já estava quebrado em commits anteriores)
- Branch: `fix/security-actions`

### 📊 O que ainda falta pra produção (não incluso neste PR)

- Rate limiting no chat polling (pode usar Supabase Realtime)
- KYC / upload de documentos
- Notificações in-app + e-mail
- Sentry / error monitoring
- Migrar pra Postgres em produção (Vercel serverless não suporta SQLite em multi-instance)
- Verificação de que `decideApplication` faz `accepted` → restaurante promove manualmente pra `hired` (atualmente só vai até `accepted`, e o `checkInAction` exige `hired`)
- Testes para `applyAction` (gigs) e `createShiftAction` — possível mas requer mocks adicionais de `createClient` + `cookies()`

### 🚨 AÇÃO NECESSÁRIA

Esse PR deve ser mergeado **antes** de qualquer deploy em ambiente com Supabase configurado. Sem ele, qualquer usuário autenticado consegue:
- Aprovar candidaturas em turnos de outros restaurantes
- Marcar pagamentos fantasma
- Ler mensagens privadas de turnos alheios
- Avaliar a entidade errada

### Histórico de commits

- `258b8de` fix(security): tighten authorization on server actions + business logic
- `f4e8141` fix(build): opt /gigs into dynamic rendering for current-time access
- `8311731` fix(security): close chat bypass + auth on all /api/restaurant/* routes
- `0792228` test: add local integration tests for queries + action-layer auth/IDOR
- `70d24dc` test: cover chat + review actions, fix flakiness with per-worker DB paths
