# Underway

> Leer en español: [README.es.md](README.es.md)

[![CI](https://github.com/dvlprlat/underway/actions/workflows/ci.yml/badge.svg)](https://github.com/dvlprlat/underway/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node 24](https://img.shields.io/badge/node-24-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)

A portal where your clients see the real progress of their project, built from the specs of
[GitHub Spec Kit](https://github.com/github/spec-kit).

> **A note on language:** the portal (what clients see, the emails and `/admin`) is in Spanish by default and
> can be switched to US English per instance with `PORTAL_LANG` (see [Portal language](#portal-language)).
> The internal documentation (`docs/`, `specs/`, `AGENTS.md`) and the commit messages are in Spanish. This
> README, CONTRIBUTING and SECURITY are available in English and Spanish.

## About this repo

Underway is developed in a private repo, the one for Astel's instance (`avances.astel.mx`), and each
version is published here as a copy of its `main` branch. That is why this repo does not carry the
development commit history: each version arrives as a single commit.

**Issues** (bugs, questions, ideas) and **pull requests** are welcome, in English or Spanish. An accepted
pull request is not merged with GitHub's button: the maintainer applies it in the private repo, with you
as author, and it arrives here in the next version. Before writing code, read
[CONTRIBUTING.md](CONTRIBUTING.md); to report a vulnerability, see [SECURITY.md](SECURITY.md) (do not
open a public issue).

## Who it is for

Developers and studios who work with Spec Kit and have non-technical clients. Everyone runs their own
instance: this repo is not a shared service.

## How it works

The client signs in with a one-time code sent by email and sees their project as
**stages → specs → percentage and task count**. It is read-only, and only invited emails can sign in.
Progress comes from the project's repos on every push, in one of two ways:

- **GitHub App** (recommended): the portal reads the connected repos. Nothing is copied into them: no
  CLI and no workflow.
- **Workflow with a token**: the repo copies the `underway` CLI (a single file) and sends its progress.

Rules the portal follows:

- The percentage is calculated over the total number of tasks and **can go down** when the scope grows.
- No spec is hidden: technical ones show up with a title, a count and the "Técnico" label.
- The task text of a spec marked `tecnico: true` or `detalle: false` is not stored. With a token, it does
  not even leave the repo.
- Each client sees only their own projects, and the portal asks search engines not to index it.

With either approach, each repo adds a `.avances.yml` file; there is a [commented example](templates/avances.yml).

## What each person sees

- **The client** signs in at `/login` with their email and receives a 6-digit code. They see a project
  report with the percentage and progress bar at the top, and three tabs: **Resumen** (summary),
  **Etapas** (stages, with their specs and task counts) and a weekly **Historial** (history). They can
  also print the whole thing.
- **Whoever administers the instance** signs in at `/admin`, creates clients, projects and invitees, and
  connects each project to its repo. These can also be done from the terminal with `underway admin`.

To see it without setting anything up, follow the next section: the local _seed_ leaves an example
project.

## Try it locally

Requirements: Node 24 and pnpm (the version is in `package.json`). You do not need a Cloudflare account.

```sh
pnpm install
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # fill in BETTER_AUTH_SECRET and ADMIN_TOKEN
pnpm db:migrate:local
pnpm db:seed:local    # admin@example.com, cliente@example.com and an example project
pnpm dev              # http://localhost:5173
```

Generate each secret with `openssl rand -base64 32`. Locally, emails are not sent: the sign-in code is
written to `apps/portal/.wrangler/tmp/email/`.

Before proposing a change: `pnpm check`, `pnpm test` and `pnpm lint` (more on tests and details in [CONTRIBUTING.md](CONTRIBUTING.md)).

## Set up your own instance

You need:

- Cloudflare with the **Workers Paid** plan.
- A domain on Cloudflare with **Email Sending** enabled, to send the sign-in codes.
- Your own copy of this repo on GitHub and a new D1 database (`wrangler d1 create`).

First change the Astel values, since that is the instance this repo is configured for:

| Where | What |
|---|---|
| [`apps/portal/wrangler.jsonc`](apps/portal/wrangler.jsonc) | `name`, `database_name` and `database_id`, `PUBLIC_ORIGIN`, `MAIL_FROM` and `routes`; `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_SLUG` (empty if you do not use the App). Then: `pnpm --filter @avances/portal gen` |
| [`apps/portal/vite.config.ts`](apps/portal/vite.config.ts) | `PUBLIC_ORIGIN`, the same as above |
| `BRAND_*` Worker secrets | Name, logo and icon of your brand (see [Branding](#branding) below) |
| `PORTAL_LANG` Worker value (optional) | Portal language: `en` for English; without it, Spanish (see [Portal language](#portal-language) below) |
| [`apps/portal/src/lib/format.ts`](apps/portal/src/lib/format.ts) and [`calendar.ts`](apps/portal/src/lib/calendar.ts) | Time zone for dates and for the end of the day in progress emails (also adjust `triggers.crons` in `wrangler.jsonc`) |
| [`packages/cli/src/admin/format.ts`](packages/cli/src/admin/format.ts) | Time zone for the dates in `underway admin`. Then: `pnpm bundle` |
| [`.avances.yml`](.avances.yml) | `proyecto` and stages for this very repo |
| Repos that report with a token | `AVANCES_URL` in the `env` of their workflow |
| Your terminal, when using `underway admin` | `AVANCES_URL` (step 3 below) |

> **Do not forget `AVANCES_URL`.** Without it, `underway push` sends to `https://avances.astel.mx`. That
> portal rejects your token and stores nothing, but your project's titles and tasks will already have
> traveled to it. `underway admin` has no default address: without `AVANCES_URL` it stops without sending
> anything, and it only accepts `https` (`http` only for `localhost`, `127.0.0.1` or `[::1]`), so your
> admin key never travels in the clear or to another portal.

Then:

1. **Secrets:** load `BETTER_AUTH_SECRET` and `ADMIN_TOKEN` into the Worker (Cloudflare dashboard or
   `wrangler secret put`). They never go in the repo.
2. **Deploy:** connect the repo to Workers Builds, branch `main`, build command `pnpm run build` and deploy
   command `pnpm run ci:deploy` (applies the migrations and deploys). The API token needs the D1 · Edit
   permission. Turn off builds for other branches: they would use the production database.
3. **First administrator:** with the `ADMIN_TOKEN` at hand, from the repo root:

   ```sh
   export AVANCES_URL=https://your-portal.example.com
   read -rs AVANCES_ADMIN_TOKEN && export AVANCES_ADMIN_TOKEN   # paste the key; it is not echoed
   node templates/avances.mjs admin usuario admin --email your-email@example.com
   ```

4. Sign in at `/login` with that email. From `/admin` you create clients, projects and invitees.

## Portal language

The portal speaks Spanish by default. To use it in **US English**, set one value in the Worker: `PORTAL_LANG`.

- **Valid values:** `es` (Spanish, the default) and `en` (US English). Case and region do not matter: `EN`, `en-US` and ` en ` all mean English.
- **Without a value or with an empty one,** the portal stays in Spanish, exactly as before. **With an invalid value** (for example `english`) it also uses Spanish, and writes one `portal_lang_invalid` warning to the Worker logs (once per Worker instance), so a typo does not go unnoticed.
- **One language per instance.** Everyone who signs in sees the same language: screens, `/admin`, sign-in codes, invitations and progress emails, plus dates, times and numbers (`December 20, 2026`, `2:05 PM`). No cookie, URL or browser setting changes it.
- **How to load it.** Use `vars` in **your own** `wrangler.jsonc`:

  ```jsonc
  "vars": {
    "PORTAL_LANG": "en"
  }
  ```

  or a Worker secret: `npx wrangler secret put PORTAL_LANG`. Do **not** add it as a text variable in the Cloudflare dashboard: the next deploy from Workers Builds (`wrangler deploy`) replaces the dashboard variables with the ones in `wrangler.jsonc`, and the portal would quietly go back to Spanish. Values in `vars` and secrets survive every deploy. Locally, put `PORTAL_LANG=en` in `apps/portal/.dev.vars` (see `.dev.vars.example`).
- **Try it locally.** With `PORTAL_LANG=en` in `.dev.vars`, run `pnpm demo:local -- --idioma en` (an example project with English content) and `pnpm dev`.

**What is not translated:**

- What your repos send: stage and spec titles, task text and "waiting on the client" items. They show exactly as written.
- The keys of `.avances.yml` (`proyecto`, `etapas`, `pendientes_cliente`...), the `underway` CLI and the messages of its validations.
- `/api/*`: `/api/admin` always answers its `message` in Spanish, and `/api/ingest` and the GitHub notice do not change.
- The documentation under `docs/` and `specs/`.

**Time zone:** dates, the end of the day for progress emails and their 8:00 AM delivery still follow Mexico City time, whatever the language. To change it, see the table above.

Found a phrase that reads awkwardly in English? Suggestions are welcome: open an issue or a pull request that edits [`apps/portal/messages/en.json`](apps/portal/messages/en.json). Every new message goes into both catalogs (`es.json` and `en.json`), and the tests fail if one is missing.

## Branding

With no extra configuration, the portal shows as **Underway** with a neutral icon. To use your own identity without changing the code, load up to four optional values into the Worker (`wrangler secret put` in production or `apps/portal/.dev.vars` locally):

- `BRAND_NAME`: name shown in the bar, the browser title and the emails (1 line, at most 60 characters).
- `BRAND_LOGO_SVG`: logo as SVG served at `/marca/logo.svg` (starts with `<svg`, at most **5 KB**).
- `BRAND_ICON_SVG`: icon/favicon as SVG served at `/marca/icono.svg` (starts with `<svg`, at most **5 KB**).
- `BRAND_EMAIL_LOGO_PNG`: logo for the emails (sign-in code, invitation and progress emails), as **base64-encoded PNG**, at most **3 KiB** once decoded. Gmail and Outlook do not show SVG, which is why the email needs a PNG. Without this value, the emails carry only the name as text.

### Email logo

The PNG is shown at 140 px wide; make it three times that (420 px) so it looks sharp on high-density screens, with a ratio of up to 140×80 (420×120 is typical). Export it from your SVG and reduce the palette so it weighs under 3 KiB:

```sh
inkscape logo.svg -w 420 -o logo.png              # 420 px wide, transparent background
convert logo.png -colors 16 PNG8:logo.png         # ImageMagick; or `pngquant 16` if you have it
ls -l logo.png                                    # must be under 3,072 bytes
base64 -w0 logo.png | pnpm exec wrangler secret put BRAND_EMAIL_LOGO_PNG   # from apps/portal/
```

Locally, put the output of `base64 -w0 logo.png` in `apps/portal/.dev.vars` as `BRAND_EMAIL_LOGO_PNG=…`. If the value is invalid (not base64, not a PNG or over 3 KiB), the portal ignores it, leaves a warning in the logs without printing it, and the emails go out without a logo. The portal itself serves the logo at `/marca/logo-correo.png` (public, no cookies); the email links to the address in `PUBLIC_ORIGIN`, so the portal must be reachable from the outside for the mail client to download it. If the client blocks images, the brand name is shown instead.

Colors (`brand.css` and `colors.ts`) and typography (**DM Sans**, SIL OFL 1.1 license in `apps/portal/src/lib/brand/fonts/OFL.txt`) live in [`apps/portal/src/lib/brand/`](apps/portal/src/lib/brand/README.md), which has the full customization details.

## Progress emails

The portal can send the invited people of a project at most one progress email a day, at 8:00 (`America/Mexico_City` time), only on days when something happened the day before: a part, stage or project finished, a project reopened, an estimated date changed or removed, or a drop in progress of 5 points or more. The email shows the real percentage and count at the close of the day (never the task text) and includes one-click unsubscribe from the mail client (RFC 8058), a sessionless unsubscribe page (`/baja/<token>`) and preferences at `/correos`.

- **Off by default:** existing projects and those created with the API or `underway admin` start with emails off. In the guided setup (`/admin/nuevo`), step 3 includes the "Mandar correos de avance" checkbox (send progress emails), checked initially, and at any time they can be turned on or off in the project's **Ajustes** (settings). Turning them on sets a baseline with the current state: what came before is not announced.
- **Cron Trigger:** [`apps/portal/wrangler.jsonc`](apps/portal/wrangler.jsonc) declares `"triggers": { "crons": ["0 14-17 * * *"] }` (UTC; 8:00 to 11:00 in `America/Mexico_City`, to decide at 8:00 and retry failed sends up to 3 times). It needs no new secrets: it reuses `BETTER_AUTH_SECRET` and the `EMAIL` binding. If you change the time zone in `calendar.ts` and `format.ts`, also adjust those hours in `wrangler.jsonc`.
- **Try them locally:** with the portal running as `pnpm dev --port 5174 --strictPort`, turn on emails for the example project (`/admin/proyectos/demo/ajustes`) and load the data; then the compiled Worker receives the scheduled task:

  ```sh
  pnpm db:migrate:local
  pnpm db:seed:local
  pnpm dev --port 5174 --strictPort                   # terminal A; in /admin, turn on emails for `demo`
  pnpm --filter @avances/portal demo:local -- --ayer  # terminal B: "before" baseline and progress dated yesterday
  # stop the portal (terminal A), then:
  pnpm build
  pnpm --filter @avances/portal preview               # starts the compiled Worker on :4173
  curl 'http://localhost:4173/cdn-cgi/local/scheduled?cron=0+14+*+*+*'
  ```

  The simulated email ends up in `apps/portal/.wrangler/tmp/email/` (without headers: locally no real email goes out unless you set `"remote": true` in `send_email`). The `/admin` forms do not work in `preview` (the build origin is the production one): turn emails on and off in `dev`.

## Names

The software is called Underway, but you will see "avances" in packages (`@avances/*`), files
(`.avances.yml`, `avances.mjs`), variables (`AVANCES_*`) and in the Worker. They are already deployed or
live in other repos, and they stay as they are so nobody has to change anything.

## Guides

- [Connect a repo](templates/README.md): GitHub App or workflow with a token.
- [Register your instance's GitHub App](docs/guias/github-app.md).
- [How to contribute](CONTRIBUTING.md) and [how to report a vulnerability](SECURITY.md).
- [Instructions for agents and code conventions](AGENTS.md).
- [Technical specification and decisions](docs/contexto/).

The documents in `docs/` and `specs/` tell how Underway was built and mention Astel's instance, which is
the first one to use it. They are in Spanish.

## License

[MIT](LICENSE).
