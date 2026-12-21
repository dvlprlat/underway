# Contributing to Underway

> Leer en español: [CONTRIBUTING.es.md](CONTRIBUTING.es.md)

Thanks for your interest. This guide covers the essentials; the details of the code conventions are in
[AGENTS.md](AGENTS.md), which is the source of truth (it is not copied here). `AGENTS.md`, `docs/`,
`specs/` and the commit history are written in Spanish. Issues and pull requests are welcome in English
or Spanish.

## How work happens in this repo

Underway is developed in a private repo, and each version is published here as a single commit (see
["About this repo"](README.md#about-this-repo)). Because of that:

- **Issues** are handled here.
- A **pull request** is reviewed here. If it is accepted, the maintainer applies it in the private repo
  with you as co-author (`Co-authored-by`), it arrives in the next version and the pull request is closed
  with an explanation. No timeline is promised.

## What is accepted

- Bugs with steps to reproduce them, and their fixes.
- Documentation improvements.
- Small, focused improvements. For anything big (a new screen, another provider, a new format),
  **open an issue first** and wait for an answer: it saves you from working on something that does not fit.

What is not accepted is anything that contradicts the product rules in [AGENTS.md](AGENTS.md#reglas-de-producto-que-no-se-negocian):
dressing up the percentage, hiding specs, storing text the client should not see, breaking isolation
between clients, opening sign-up or allowing indexing. External services (another database, another mail
provider, queues) are not added without a recorded decision in
[`docs/contexto/decisiones.md`](docs/contexto/decisiones.md).

To report a vulnerability, **do not** open an issue: follow [SECURITY.md](SECURITY.md).

## Setting up your environment

You need Node 24 and pnpm (the exact version is in `packageManager` in `package.json`). You do not need a
Cloudflare account.

```sh
pnpm install
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # fill in BETTER_AUTH_SECRET and ADMIN_TOKEN
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

The full steps are in the [README](README.md#try-it-locally).

## Before opening a pull request

From the root, run these and make sure all three pass:

```sh
pnpm check   # svelte-check and tsc across the monorepo
pnpm test    # Vitest (unit and integration)
pnpm lint    # prettier --check and ESLint
```

If you touched portal screens, also run the browser tests (Playwright, Chromium). They are the ones in the
`navegador` job of [`ci.yml`](.github/workflows/ci.yml), which also runs on every pull request:

```sh
pnpm --filter @avances/portal exec playwright install chromium   # once
# Create apps/portal/.dev.vars.e2e the way the "Variables locales del portal" step of ci.yml does
pnpm test:e2e
```

`.dev.vars.e2e` holds throwaway values (including a test GitHub key) and is in `.gitignore`. Do not put
real secrets there. `pnpm test:a11y` measures accessibility with Lighthouse, locally only.

If you are short on memory, `VITEST_MAX_WORKERS=2 pnpm test` limits the test processes.

## Conventions

- **Commits** are in Spanish, with a conventional prefix (`feat:`, `fix:`, `docs:`, `chore:`, `test:`)
  and, if there is a spec, its id: `feat(003): parser de tasks.md`. In a pull request, an English commit
  message is fine; the maintainer rewrites it when applying it.
- **Code** is in English (names, tables, columns, internal JSON); what the user sees is in Spanish, through
  Paraglide: no hard-coded text in components.
- **Strict TypeScript**, no `any` unless a comment justifies it. Every external input is validated with
  zod (schemas in `packages/core`).
- **Domain logic** (the `tasks.md` parser, the percentage calculation) lives only in `packages/core`.
  Do not duplicate it.
- **Additive migrations only:** never drop or rename a column or table that the previous code still uses.
  Do not run remote migrations or deploys: that is up to the owner of each instance.
- **Secrets** never go in the repo.
- **If you change the format of `.avances.yml` or the ingest payload**, update the
  [technical specification](docs/contexto/especificacion-tecnica.md) and bump `schemaVersion`.
- If you changed `packages/cli`, regenerate the single-file bundle with `pnpm bundle`
  (`templates/avances.mjs`) and include it in the same pull request.

## Spec Kit

The project is built with [GitHub Spec Kit](https://github.com/github/spec-kit): each big change is a
_spec_ in `specs/NNN-name/` (`spec.md`, `plan.md`, `tasks.md`), and the portal reports its own progress
from those files. What that means for you:

- A small change (a bug, a text) **does not need a spec**.
- A big change is discussed first in an issue. If accepted, the maintainer writes or reviews the spec
  with you before implementation; the commands are `/speckit-specify`, `/speckit-clarify`,
  `/speckit-plan`, `/speckit-tasks` and `/speckit-implement`.
- If you work inside an existing spec, check off each task in its `tasks.md` in the same commit that
  implements it. The portal reads those checkboxes; checking them late or in bulk falsifies the progress.
  Do not rewrite or reorder tasks already checked.
- If a decision in the plan cannot be met, do not improvise silently: say so in the pull request.

The full flow (worktrees, handoffs, review) is in [AGENTS.md](AGENTS.md#flujo-de-trabajo-por-spec-spec-kit--orca).

## License

By contributing you agree that your contribution is published under the project's [MIT license](LICENSE).
