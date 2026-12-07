# Contributing Guide — SignOff

This document describes the **day-to-day workflow** for this repository so code from any contributor (human or AI agent) reads as if written by one consistent team. _What_ to write is defined in [docs/CODING_RULES.md](docs/CODING_RULES.md); this document covers _how_ we ship changes.

> Core principle: **code style is enforced by tooling, not debated in review.** Prettier handles formatting, ESLint enforces code and import rules, and both run automatically before commit and in CI. Code review focuses on correctness, security, and UX.

---

## 1. Initial Setup

```powershell
git clone https://github.com/herisusantoarismann/signoff.git
cd signoff
npm install          # also installs git hooks (husky) via "prepare"
npm run dev          # http://localhost:3000, /demo works without any env vars
```

For full-stack Supabase mode, follow [README.md → Option B](README.md#option-b--full-stack-with-supabase).

**Editor (VS Code recommended):**

- Open the repository and accept the recommended extensions from [.vscode/extensions.json](.vscode/extensions.json) (Prettier, ESLint, Tailwind CSS IntelliSense, etc.).
- [.vscode/settings.json](.vscode/settings.json) enables _Format on Save_ with Prettier and ESLint auto-fix. [.editorconfig](.editorconfig) aligns indentation, UTF-8 encoding, and LF line endings across other editors.
- Do not override formatting rules locally; [.prettierrc.json](.prettierrc.json) is the single source of truth.

---

## 2. Change Workflow

1. **Pull latest `main`**, then create a branch:

   | Kind    | Branch Name           | Example                   |
   | ------- | --------------------- | ------------------------- |
   | Feature | `feat/<short-slug>`   | `feat/revision-quota`     |
   | Bug fix | `fix/<short-slug>`    | `fix/reply-lost-on-error` |
   | Other   | `<type>/<short-slug>` | `docs/testing-guide`      |

2. **Read the relevant documentation first** (see the index in [AGENTS.md](AGENTS.md#documentation-index)). If your change modifies or adds an architectural invariant in `AGENTS.md`, write a new ADR under [docs/adr/](docs/adr/README.md) before coding.
3. **Write implementation and tests together.** Follow the patterns in [docs/TESTING.md](docs/TESTING.md).
4. **Run local verification gates** before pushing:

   ```powershell
   npm run check        # typecheck + lint + format:check + unit tests
   npm run build        # required when touching routing, metadata, or config
   npm run test:e2e     # required when touching client/designer browser flows
   ```

5. **Keep commits small and atomic** (see §3). The `pre-commit` hook automatically formats and lints staged files.
6. **Open a Pull Request** targeting `main`. Complete the PR template; CI must be green before merging.

---

## 3. Commit Messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/), verified automatically by the `commit-msg` hook ([scripts/check-commit-msg.mjs](scripts/check-commit-msg.mjs)):

```text
<type>(<scope>): <imperative lowercase summary in English>
```

| Type       | When to Use                                                  |
| ---------- | ------------------------------------------------------------ |
| `feat`     | New user-facing feature                                      |
| `fix`      | Bug fix                                                      |
| `perf`     | Performance improvement with no behavioral change            |
| `refactor` | Code restructuring with no behavioral change                 |
| `test`     | Adding or updating tests only                                |
| `docs`     | Documentation changes only                                   |
| `chore`    | Config, dependencies, or tooling maintenance                 |
| `ci`       | GitHub Actions workflow updates                              |
| `build`    | Build system or bundler adjustments                          |
| `style`    | Pure formatting changes (rarely needed; handled by Prettier) |

Common scopes: `api`, `ui`, `web`, `seo`, `db`, `auth`, `upload`, `realtime`, `demo`, `i18n`, `config`.

Good examples: `fix(api): reject pins on older versions` · `perf(web): lazy-load supabase sdk`.  
Rejected examples: `update`, `Fix bug`, `wip`.

Avoid mixing database migrations, large UI refactors, and documentation rewrites into a single commit when they can be cleanly separated.

---

## 4. Automated Guardrails

| Layer         | Tool                                                 | What It Checks                                                                                          |
| ------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Editor        | `.editorconfig`                                      | UTF-8, LF, 2 spaces, final newline                                                                      |
| Pre-commit    | husky + lint-staged                                  | ESLint `--fix` + Prettier on staged files; commit message format validation                             |
| Git           | `.gitattributes`                                     | Commits all text files with LF line endings across Windows/macOS/Linux                                  |
| ESLint        | [eslint.config.mjs](eslint.config.mjs)               | `import type`, `===`, Atomic Design import direction, blocking server-only imports on client, hook deps |
| Prettier      | [.prettierrc.json](.prettierrc.json)                 | Code formatting + **automatic Tailwind class sorting**                                                  |
| TypeScript    | `tsconfig.json` (`strict`)                           | Strict static type checking                                                                             |
| CI (every PR) | [.github/workflows/ci.yml](.github/workflows/ci.yml) | Typecheck, lint (0 warnings), format check, unit tests + coverage, production build                     |

If a hook rejects your commit, **fix the underlying issue** instead of bypassing with `--no-verify` — CI runs the exact same checks.

---

## 5. Reviewer Checklist

Formatting is verified automatically; reviewers focus on:

- [ ] **Correctness:** logic matches [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); edge cases (empty, bounds, offline, failure) are handled cleanly.
- [ ] **Security:** never trust client input for role/name/ID; keep secrets server-only; never leak raw internal errors to UI ([docs/SECURITY_AND_AUTH.md](docs/SECURITY_AND_AUTH.md)).
- [ ] **No lost user input:** when an action fails, typed text remains intact and error messages stay clear and visible.
- [ ] **Tests:** cover positive, negative, and edge cases; tests fail if the change is reverted.
- [ ] **UX & brand:** natural bilingual copy (`ID` default with `"kamu"` / clean `EN` dictionary support), touch targets >= 44px, semantic colors reserved for pin statuses.
- [ ] **Docs:** update API, schema, screen, or ADR docs whenever contracts change.

---

## 6. Adding Dependencies

Before running `npm install <package>`, ask whether the need can be solved in < 50 lines of clean TypeScript or with native platform APIs. This project targets free-tier limits and fast mobile loads over cellular connections. If a new package is truly needed, explain why in the PR description and verify bundle impact via `npm run build` (_First Load JS_ column).
