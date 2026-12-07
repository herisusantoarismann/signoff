# Coding & Style Rules — SignOff

This document defines the code, naming, architecture, UI copy, API security, and testing standards so every engineer (or AI agent) reading the **SignOff** codebase writes code with consistent style and quality.

Hard architectural invariants remain anchored in [AGENTS.md](../AGENTS.md) and decisions recorded in [docs/adr/](adr/README.md).

---

## 1. Language, Formatting & TypeScript

- **Strict TypeScript:** `tsconfig.json` enables `"strict": true`. Avoid `any`; use domain types in [src/lib/domain/types.ts](../src/lib/domain/types.ts) or narrow types (`unknown` + type guards).
- **Formatting is enforced by tooling, not debated:**
  - [Prettier](../.prettierrc.json) is the single formatting source: print width `100`, **double quotes**, **semicolons**, trailing commas (`es5`), and automatic **Tailwind class sorting** (`prettier-plugin-tailwindcss`).
  - [.editorconfig](../.editorconfig) + [.gitattributes](../.gitattributes): `UTF-8`, `2`-space indentation, `LF` line endings across all OSes, trailing newline.
  - Run `npm run format` (or Format on Save). `pre-commit` hooks and CI reject unformatted files. Never do manual formatting fixes in PRs.
- **Project ESLint rules ([eslint.config.mjs](../eslint.config.mjs)), all `error` unless noted:**
  - `consistent-type-imports`: type-only imports must use `import { type X }` / `import type`.
  - `eqeqeq` (`smart`), `prefer-const`, `no-var`, `object-shorthand`.
  - `no-unused-vars`: intentionally unused variables/arguments must be prefixed with `_`.
  - `no-console` (`warn`): only `console.error`/`console.warn` allowed in app code.
  - `no-restricted-imports`: Atomic Design import direction and blocking server-only modules on client (see §3) are **automatically enforced**.
  - `react-hooks/exhaustive-deps`: keep dependency arrays complete; if intentionally omitted, explain why on an `eslint-disable-next-line` comment.
- **Imports & Path Aliases:**
  - Always use the `@/*` alias for files under `src/` (avoid long `../../../` cross-feature imports).
  - Node built-in modules must use the `node:` prefix (`node:crypto`, `node:fs`, `node:path`).
  - Type-only imports must use `import type`.
  - Privileged/secret modules (`admin.ts`, `actor.ts`, `input-limits.ts`, `orphan-cleanup.ts`) must include `import "server-only";` on line 1.

---

## 2. File Structure & Naming Conventions

| Area                    | Naming Convention                               | Example                                           |
| ----------------------- | ----------------------------------------------- | ------------------------------------------------- |
| Next.js Pages & Layouts | `page.tsx`, `layout.tsx`                        | `src/app/r/[token]/layout.tsx`                    |
| API Route Handlers      | `route.ts`                                      | `src/app/api/projects/[id]/versions/route.ts`     |
| React Components        | `PascalCase.tsx` inside Atomic Design layer     | `src/components/molecules/SharePanel.tsx`         |
| Helpers & Utilities     | `kebab-case.ts` exporting `camelCase` functions | `src/lib/seo/review-metadata.ts`                  |
| Database Migrations     | `NNN_snake_case.sql` strictly sequential        | `supabase/migrations/002_owner_read_only_rls.sql` |
| Unit / UI Tests         | `*.test.ts` or `*.test.tsx`                     | `src/__tests__/api-edge-cases.test.ts`            |
| ADRs                    | `NNNN-kebab-case.md`                            | `docs/adr/0001-*.md`                              |

---

## 3. React, Atomic Design & Frontend Performance Rules

1. **Unidirectional Atomic Design Dependency Flow:**
   `src/app/**/page.tsx` → `templates/` → `organisms/` → `molecules/` → `atoms/`.
   - `atoms/` must never import `molecules/`, `organisms/`, or `templates/`.
   - Components must not call API routes directly except Pages (`src/app/**`) or dedicated modals/forms receiving callback props from Pages (`ReviewWorkspace` receives pure callbacks via props so `/projects/[id]`, `/r/[token]`, and `/demo` reuse it cleanly).
2. **Server Components by Default:**
   - Only add `"use client"` when a component uses hooks (`useState`, `useEffect`), browser APIs, or event handlers.
   - Public routes (`/`, `/demo`) keep metadata inside Server Components (`page.tsx` or `layout.tsx`) and minimize client JS (`LandingAuthLink` must never import `@supabase/supabase-js`).
3. **Code-Splitting Heavy Overlays:**
   - Dialogs, comparison sliders, and panels opened after user interaction must be dynamically imported using `next/dynamic` + `{ ssr: false }` and mounted conditionally (`{open && <Modal ... />}`).
4. **Prevent Browser & Listener Leaks:**
   - Any `useEffect` attaching listeners (`window.addEventListener`) **must** declare explicit dependencies + cleanup `return () => removeEventListener(...)`.
   - Every `URL.createObjectURL(...)` call must be paired with `URL.revokeObjectURL(...)` on item removal, submission completion, and component unmount.
5. **Visual & UX Copy Conventions ([BRANDING.md](BRANDING.md) & [UI_UX_GUIDELINES.md](UI_UX_GUIDELINES.md)):**
   - **UI Language:** User-facing copy uses concise bilingual dictionaries (`src/lib/i18n/id.ts` & `en.ts`, resolved via `LocaleProvider` or `project.locale`). Never leak raw Postgres errors or stack traces to the UI.
   - **Color Palette:** Ink `#141414`, Paper `#F3F3EF`, Canvas Slate `#0F172A`. Status colors are reserved **strictly** for real pin/version signals (`#F43F5E` Open, `#3B82F6` In Progress, `#10B981` Resolved/Approved).
   - **Data Typography & Touch Targets:** Version tags (`v1`, `v2`), pin numbers (`#1`), and timestamps use `.font-mono-data`. Mobile interactive controls require >= `44px` tap targets (`min-h-[44px]`).
6. **Lazy-Loaded Supabase Browser SDK ([ADR 0008](adr/0008-static-shells-and-lazy-supabase-sdk.md)):**
   - Client code uses `loadBrowserSupabaseClient()` from `@/lib/supabase/client-lazy` (inside handlers or effects), **never** direct `@/lib/supabase/client` imports. The ~70 kB SDK must stay out of initial page bundles.
   - Never call `cookies()`/`headers()` inside shared Server Components (`layout.tsx`, `not-found.tsx`); doing so forces every route dynamic. UI auth hints use `hasSupabaseAuthCookie()` in the browser.
7. **Page → Template Callback Contract (Avoid Swallowed or Duplicate Errors):**
   - Pages (`src/app/**`) running actions **show an error toast and rethrow (`throw`)** on failure. On success, avoid duplicate toasts when the template already displays confirmation (e.g. `"Pin dihapus."`, `"Catatan ACC klien disimpan."`).
   - Templates/organisms calling callbacks **`catch`** rejections: keep dialogs open and **preserve all typed text** (replies, edits, pin drafts). Reset fields only after a successful resolve.
   - Client `fetch` calls always handle dropped connections (`fetchOrOffline()` on guest pages, `apiMutate()` on owner pages) with localized offline messages, never `"Failed to fetch"`.
8. **Single Source of Truth for Domain Labels & Limits:**
   - Status, category, and approval-source labels live in [types.ts](../src/lib/domain/types.ts) (`PIN_STATUS_LABELS`, `PIN_CATEGORY_LABELS`, `APPROVAL_SOURCE_LABELS` / `approvalSourceLabel()`). Activity sentences come from `describeActivity()`. Do not duplicate label maps in components.
   - Numeric caps (max file size, max frames, comment length) come from `src/lib/**` constants (`MAX_FRAME_BYTES`, `MAX_FRAMES_PER_VERSION`, `MAX_COMMENT_LENGTH`), never hardcoded literals.

---

## 3b. Readability & Code Craft

Goal: a newcomer should understand one file without opening five others.

| Aspect             | Rule                                                                                                                  | Example                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Component handlers | `handle<Action>` for internal handlers, `on<Action>` for callback props                                               | `handleSubmitDrafts` invokes `onSubmitDrafts`                   |
| Booleans           | Prefix `is`/`has`/`can`/`should`, or clear adjectives                                                                 | `isArchived`, `hasPasscode`, `canManage`, `locked`              |
| Open/close state   | `<name>Open` + setter `set<Name>Open`                                                                                 | `shareOpen`, `setShareOpen`                                     |
| Module constants   | `SCREAMING_SNAKE_CASE`                                                                                                | `MAX_FRAMES_PER_VERSION`, `OFFLINE_MESSAGE`                     |
| Control flow       | Early returns for guards/empty states; avoid nesting `if` deeper than 2 levels                                        | `if (!bundle) return;` at top of handler                        |
| Comments           | Explain **why** (business rule, prevented bug, platform quirk), not _what_ code visibly does                          | `// Ctrl+R must not resolve a pin` instead of `// check key`    |
| Function size      | Functions > ~60 lines or components > ~400 lines signal a split (helpers in `src/lib`, subcomponents in atomic layer) | Activity formatting extracted to `lib/utils/activity.ts`        |
| Code language      | Variable names, function names, docstrings, and comments in English; UI copy through dictionaries/copy rules          | `describeActivity()` formats human-readable audit log sentences |
| Exports            | Named exports across modules, except Next.js convention files (`page`, `layout`, `route`, etc.)                       | `export function SharePanel(...)`                               |

---

## 4. API Route Handler & Security Rules

Every endpoint under `src/app/api/**` follows this uniform structure:

```ts
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    // 1. Auth & ownership check (requireOwnerProject / requireReviewContext / getAuthenticatedOwner)
    // 2. Safe JSON parsing: await req.json().catch(() => null) -> return 400 if malformed
    // 3. Input validation & caps (cleanCommentBody / validatePlannedUploads / length limits)
    // 4. Centralized policy guard (assertCanCreatePin / assertCanMutateReview / assertCanApproveVersion)
    // 5. DB mutation via createAdminSupabaseClient() (atomic predicates where needed)
    // 6. Log project_activity (when significant) & broadcastReviewEvent(...) AFTER DB commit
    return NextResponse.json({ ... }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
```

Mandatory rules at the API layer:

- **Never call `await req.json()` without `.catch(() => null)`** — malformed JSON must return `400`, never `500`.
- **Never trust `author_role`, `author_name`, `guestId`, `approval_method`, or `approval_statement` from the request body** — all must be derived server-side from the authenticated actor/template.
- **Never leak `passcode_hash`, internal `owner_id`, or raw internal errors in JSON responses**; always use `handleApiError(err)`.
- **Never leave partial writes unrolled:** if a post-upload or post-insert step fails, clean up associated objects/rows cleanly (see `POST /api/projects/[id]/versions`).

---

## 5. SEO & Metadata Rules

- All site identity constants, `canonicalUrl()`, bilingual `hreflang` alternates, JSON-LD, `sitemap.ts`, and `robots.ts` must source from [src/lib/seo/site.ts](../src/lib/seo/site.ts) (imported via `@/lib/seo`).
- Private and auth routes (`/login`, `/reset-password`, `/dashboard`, `/analytics`, `/settings`, `/projects/[id]`) as well as guest review links (`/r/[token]`) must send **both** `robots: { index: false, follow: false }` **and** `X-Robots-Tag: noindex, nofollow` (configured in [next.config.ts](../next.config.ts)).
- **Never add private pages to `disallow` in `robots.txt`** ([ADR 0009](adr/0009-crawlable-noindex-for-private-pages.md)). Crawlers only respect `noindex` on pages they are allowed to fetch; `disallow` is reserved for endpoints (`/api/`, `/auth/`).
- New indexable public routes must use `buildPublicPageMetadata({ path, ... })` for canonical + bilingual `hreflang` + OpenGraph, and be registered in `buildSitemapEntries()`.
- Long `Cache-Control` headers apply strictly to static assets (`/brand/:path*`, `/demo/:path+`). Never apply `max-age` to a pattern that matches page HTML.
- Metadata for `/r/[token]` (`review-metadata.ts` + `review-preview.ts` + `opengraph-image.tsx`) adapts to `project.locale` (`id` / `en`) and must never expose design frame URLs, pin contents, or passcode flags.

---

## 6. Testing Rules & Definition of Done

1. **Mandatory 3-Perspective Testing:** Every logic helper, policy guard, or Route Handler must include tests in `src/__tests__/` covering:
   - **Positive cases:** contract-compliant success paths.
   - **Negative cases:** unauthenticated caller (`401`), wrong role/ownership (`403`/`404`), malformed payload (`400`), locked/conflict state (`409`), and rate limiting (`429`).
   - **Boundary / Edge cases:** exact length limits (`2000` chars), `NaN`/`Infinity`, empty arrays, duplicate IDs, concurrency/race conditions, or exact expiry cutoffs (`24 hours`).
   - **Failure UX preservation:** typed user text remains intact, dialogs stay open, and errors render clearly.
   - Standard helpers, router mocks, async `act`, lazy SDK settling, and E2E patterns are documented in [TESTING.md](TESTING.md).
2. **Definition of Done before commit / PR:** all commands below must pass with zero errors (CI runs the same gates):
   ```powershell
   npm run check        # typecheck + lint + format:check + unit tests
   npm run build
   npm run test:e2e     # when modifying browser workflows
   ```
3. **Commit Convention (Conventional Commits, enforced by `commit-msg` hook):**
   Use `<type>(<scope>): <imperative lowercase summary in English>` — e.g. `feat(api): ...`, `fix(ui): ...`, `perf(web): ...`, `feat(seo): ...`, `test: ...`, `docs: ...`, `chore(config): ...`. Keep commits atomic per logical unit. See [CONTRIBUTING.md](../CONTRIBUTING.md) for full branch and PR workflow.
