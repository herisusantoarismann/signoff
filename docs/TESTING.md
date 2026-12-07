# Testing Guide — SignOff

Shared testing standards for everyone on the codebase: what we test, where files live, and the helpers/patterns we use. See [CODING_RULES.md §6](CODING_RULES.md#6-testing-rules--definition-of-done) for the Definition of Done.

---

## 1. Test Layers

| Layer       | Tool                                | Location                      | When to Use                                                                          |
| ----------- | ----------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------ |
| Unit (pure) | Vitest                              | `src/__tests__/*.test.ts`     | Pure logic under `src/lib/**`: coordinates, policies, WA summary, uploads, SEO, i18n |
| API routes  | Vitest (`node` env)                 | `src/__tests__/api-*.test.ts` | Every `route.ts`: 401/403/404/400/409/429/500 + success paths                        |
| Components  | Vitest + Testing Library (`jsdom`)  | `components-*.test.tsx`, etc. | Atoms, molecules, organisms, templates: interactions, keyboard, accessibility        |
| Pages       | Vitest + Testing Library            | `page-*.test.tsx`             | `src/app/**/page.tsx` with mocked `fetch` and `next/navigation`                      |
| End-to-end  | Playwright (Edge, desktop + mobile) | `e2e/*.spec.ts`               | Critical real-browser flows: client sign-off, owner share, keyboard regressions      |

Rule of thumb: **pure logic belongs in unit tests, UI behavior in component/page tests, and only flows that truly need a real browser go into E2E** (E2E runs slower, especially while `next dev` compiles routes on first visit).

---

## 2. Commands

```powershell
npm test                 # run all unit/component/page tests
npm run test:watch       # watch mode during development
npx vitest run src/__tests__/page-login.test.tsx -t "magic link"   # filter to one file/test
npm run test:coverage    # generate coverage report (HTML in coverage/index.html)
npm run test:e2e         # Playwright (reuses dev server on :3000 if already running)
npx playwright test --project=desktop --workers=1   # more stable E2E on slower machines
```

**Coverage targets:** overall lines >= 95% and branches >= 90%. Never lower thresholds. Un-testable entrypoints (such as root `layout.tsx`) are excluded explicitly in [vitest.config.ts](../vitest.config.ts) rather than silently skipped.

---

## 3. What Must Be Tested (3 Perspectives)

Every change to domain logic, API routes, or interactive components includes tests for:

1. **Positive:** contract-compliant success flow (status code, response payload, visible UI state).
2. **Negative:** unauthenticated (`401`), unauthorized role/non-owner (`403`/`404`), malformed JSON (`400`), locked/archived conflict (`409`), rate limit (`429`), server/network error (`500` / offline).
3. **Edge & user resilience:** exact max-length inputs, empty/whitespace inputs, duplicates, double clicks, `Esc`/`Tab` focus handling in dialogs, delayed fetches, and **verifying typed user text stays intact when a mutation fails**.

When fixing a bug, write a test that **fails before the fix** and include `(bug fix)` in its test name so regression coverage stays unmistakable.

---

## 4. Standard Helpers & Patterns

### 4.1 Fake Supabase for API Route Tests — `helpers/fake-supabase.ts`

```ts
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({ fake: null as unknown as FakeAdmin }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));

beforeEach(() => {
  h.fake = createFakeAdmin();
});

it("returns 404 for another owner's project", async () => {
  h.fake.setHandler(routeDb({ projects: { data: null } })); // mock response per table
  // ...invoke route handler
  expect(h.fake.callsFor("projects")[0].filters).toEqual({ id: "p1", owner_id: "o1" });
});
```

- `routeDb({ "table:op": result, table: result | fn })` routes queries by table name and operation (`select`, `insert`, `update`, `delete`, `upsert`).
- `callsFor(table, op?)` records payloads and filters so tests can assert **queries are scoped to the right project/owner** (crucial for preventing IDOR bugs).
- Storage, RPC, Realtime broadcast channels, and `auth.admin` are also wired as `vi.fn()` mocks.
- Older tests (`api-routes.test.ts`) used sequential `mockResolvedValueOnce` queues; prefer `routeDb` for new tests so query ordering changes don't make tests brittle.

### 4.2 Pages & Components

- **Router:** return a **stable** router object from your `useRouter` mock. Returning a fresh object on every render retriggers `useEffect([router])` endlessly.
- **`fetch`:** `vi.stubGlobal("fetch", vi.fn(...))` backed by a route map `"METHOD /url"`; see `page-review-room.test.tsx`.
- **Workspace actions:** `helpers/workspace-actions.ts` exposes `placePin`, `reply`, `editFirstComment`, `deleteFirstComment`, and `stubImageLoading`.
- **`next/dynamic` dialogs:** render asynchronously; query them with `findBy…`/`findAllBy…`, never `getBy…`.
- **Lazy Supabase SDK** (`loadBrowserSupabaseClient`): after render, wait with `await act(async () => { await vi.dynamicImportSettled(); })` before emitting Realtime channel events.
- **Timers:** `vi.useFakeTimers()` paired with `await act(async () => { await vi.advanceTimersByTimeAsync(ms); })`. Always restore `vi.useRealTimers()` in `finally`.
- **Async `act`:** write `await act(async () => { await doWork(); })`. Never call unawaited `act(() => promise)`, which leaks unresolved React warnings into subsequent tests.
- **`jsdom` image/scroll polyfills:** configured in `setup.ts`; use `stubImageLoading()` for `new Image()` flows.

### 4.3 Query Priority

Testing Library preference order: `getByRole(name)` → `getByLabelText` → `getByPlaceholderText` → `getByText`. Querying by role verifies accessibility at the same time. Avoid `data-testid` except where no semantic role exists (e.g. canvas surfaces).

### 4.4 End-to-End (Playwright)

- Next.js renders a hidden `role="alert"` route announcer. Scope alert assertions with text filters: `page.getByRole("alert").filter({ hasText: "…" })`.
- The first visit to any route under `next dev` compiles on demand and can take tens of seconds. Re-run with `--workers=1` before assuming a flake is a product bug.
- Designer/client E2E journeys run against `/demo` so no external Supabase project is needed.

---

## 5. What Not to Do

- Writing tests that only mirror implementation details (`expect(fn).toHaveBeenCalled()` without asserting user-visible outcomes).
- Committing `it.skip` or `it.only`.
- Hitting live Supabase or the public internet from unit/integration tests.
- Lowering coverage thresholds or adding `exclude` entries to hide untested code.
