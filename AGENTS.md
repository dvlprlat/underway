# AGENTS.md · Underway

Instrucciones para cualquier agente de código (Claude Code, Antigravity, Cursor u otro) que trabaje en este repo. Léelo completo antes de tocar código. Este archivo es la fuente de verdad operativa; el contexto completo vive en `docs/`.

## Qué es

Underway es un portal web donde los clientes de Astel (antes nodo) entran con un código de un solo uso por correo y ven el avance de su proyecto por **etapas → specs → porcentaje y conteo de tareas**. El avance se alimenta desde los repos de los proyectos de cliente, que usan GitHub Spec Kit, en cada push. Solo lectura para el cliente. Multi-cliente desde el día uno. El software tiene licencia MIT y se publicará como open source. "Avances · Astel" es la marca de esta instancia (T141): el dominio, el Worker, la base, `.avances.yml`, las variables `AVANCES_*` y los paquetes `@avances/*` conservan su nombre.

Dominio de producción: `https://avances.astel.mx`.

## Orden de lectura obligatorio al iniciar una sesión

1. Este archivo.
2. `docs/ESTADO.md`: qué spec está en curso, cuál sigue, quién lo tiene.
3. Los handoffs de las specs de las que depende la tuya: `docs/handoff/NNN-*.md`.
4. `docs/plan/specs-v1.md`: alcance, dependencias y nivel de esfuerzo de tu spec.
5. `docs/contexto/especificacion-tecnica.md`: esquemas, API, reglas de cálculo. Es contrato: no lo cambies sin registrarlo.
6. `docs/contexto/decisiones.md` si necesitas el porqué de algo.

## Stack (no cambiar sin registrar una decisión)

- Runtime local: Node 24 LTS. Gestor: pnpm (workspaces).
- App: SvelteKit 3 + Svelte 5 (runes) + TypeScript 6 + `@sveltejs/adapter-cloudflare`. La config de SvelteKit vive en `vite.config.ts` (SvelteKit 3 ya no usa `svelte.config.js`). Alias `#lib`, no `$lib`.
- No usar remote functions de SvelteKit (siguen experimentales): usar `load`, form actions y endpoints `+server.ts`.
- Hosting: Cloudflare Workers (plan Workers Paid), cuenta nodo.works, deploy con Workers Builds desde `main`: el comando de deploy aplica las migraciones remotas y luego despliega (`pnpm run ci:deploy`). Ver decisión T20.
- Base de datos: Cloudflare D1 con Drizzle ORM (`drizzle-orm/d1`), migraciones con drizzle-kit y `wrangler d1 migrations apply`.
- Auth: Better Auth + plugin Email OTP (código de 6 dígitos, nunca magic link), `disableSignUp: true`. En Workers la instancia se crea por request (los bindings solo existen dentro del handler).
- Correo: Cloudflare Email Sending, binding `send_email` llamado `EMAIL`, remitente en `astel.mx`.
- UI: Tailwind CSS. i18n: Paraglide (`npx sv add paraglide`) con `es` (base) y `en`, un idioma por instancia elegido con `PORTAL_LANG` (sin valor, español); estrategia `custom-instance`, sin cookie ni URL. Cero textos fijos en componentes: todo mensaje nuevo nace en `es.json` y en `en.json` en el mismo commit (lo exige `messages/catalog.test.ts`). `/api/admin`, `/api/ingest`, el CLI y los mensajes de validación de `.avances.yml` siguen en español.
- App de GitHub opcional por instancia (spec 009): el portal lee repos conectados; el token de ingesta sigue disponible.
- Validación: zod. Tests: Vitest (unidad e integración); Playwright solo donde el plan lo pida.

## Estructura del repo

```
apps/portal/        SvelteKit (UI, /api/ingest, /api/admin, /api/github/webhook, auth)
  src/lib/server/github/  App de GitHub: avisos, lectura de repos y conexiones (spec 009)
packages/core/      tipos, esquema de .avances.yml, parser de tasks.md, cálculo de %, limpieza de texto
packages/cli/       CLI `underway`: push, validar, admin
templates/          workflow de GitHub, .avances.yml de ejemplo y avances.mjs (bundle del CLI) para repos de cliente
docs/               contexto, plan, handoffs, estado
specs/              specs de Spec Kit de ESTE repo (001-base, 002-acceso, ...)
.avances.yml        el propio portal reporta su avance a sí mismo
```

`packages/core` es la única fuente de la lógica de dominio. La app y el CLI la importan; nunca dupliques el parser ni el cálculo.

## Convenciones

- Código, nombres de tablas, columnas y JSON interno en inglés. Lo que escribe el usuario (`.avances.yml`) y lo que ve el cliente, en español.
- Commits en español con prefijo convencional (`feat:`, `fix:`, `docs:`, `chore:`, `test:`) y el id del spec: `feat(003): parser de tasks.md`.
- TypeScript estricto. Sin `any` salvo con comentario que lo justifique.
- ESLint aplica las reglas estrictas de tipos también a las pruebas (`*.test.ts`): nada de `async` sin `await`, ni `String(x)` sobre valores que no son texto, ni aserciones de tipo innecesarias. Corre `pnpm lint` al cerrar cada fase, no solo al final.
- Toda entrada externa (payload de ingest, `.avances.yml`, formularios) se valida con los esquemas zod de `packages/core`. Excepción (T132): los esquemas de transporte de GitHub (avisos del webhook y respuestas de su API) viven en `apps/portal/src/lib/server/github/`, porque el CLI no los usa; los del dominio siguen en core.
- Secretos solo en `wrangler secret` o variables del CI. Nunca en el repo.
- Migraciones solo aditivas (expand/contract): no se borra ni se renombra una columna o tabla en el mismo cambio que deja de usarla. Primero se publica el código que ya no la usa; en un cambio posterior se elimina.
- Ramas: `main` es la rama principal y de producción. Cada spec trabaja en su rama `NNN-nombre` (sin prefijo), que es también el nombre de su carpeta en `specs/`.

## Reglas de producto que no se negocian

1. **Transparencia:** el % se calcula por total de tareas y puede bajar cuando crece el alcance. Nunca se maquilla.
2. **Nada se esconde:** todo spec de `specs/` debe estar en `.avances.yml` (si falta, el CLI falla). Los specs técnicos se muestran con título claro, conteo y etiqueta "Técnico".
3. **Lo que no se muestra no se envía ni se guarda:** con token, el CLI no manda el texto de tareas de specs `tecnico: true` o `detalle: false`. Con la App de GitHub (spec 009), el portal solo lee `.avances.yml` y `specs/` y descarta ese texto antes de guardar (decisión T100).
4. **Aislamiento:** un viewer solo ve proyectos donde es miembro; lo demás responde 404. Un token o un repo conectado solo escribe en su proyecto.
5. **Registro cerrado:** solo correos invitados reciben código.
6. **Sin indexación:** `X-Robots-Tag: noindex` en todas las respuestas y `robots.txt` con `Disallow: /`.

## Flujo de trabajo por spec (Spec Kit + Orca)

Los worktrees y las sesiones de agentes se gestionan con Orca (orca.dev). Orca organiza sesiones, pero no pasa contexto entre agentes: el handoff sigue siendo obligatorio.

1. **Worktree.** El orquestador crea un worktree de Orca por spec, con rama `NNN-nombre` desde `main`:
   `orca worktree create --name NNN-nombre --branch NNN-nombre --base-branch main --no-parent --agent claude --model claude-opus-5-5 --effort high --prompt "<encargo>"`.
   Sin `--branch`, Orca antepone su prefijo (`<usuario>/NNN-nombre`), y si la rama ya existe le agrega un sufijo numérico. Comprueba con `git branch --show-current` que quedó exactamente `NNN-nombre`.
2. **Especificación.** Dentro de ese worktree, el orquestador (Claude Code, Opus 5.5 · `high`) corre `/speckit-specify`, `/speckit-clarify`, `/speckit-plan` y `/speckit-tasks`, respetando `docs/plan/specs-v1.md` y la especificación técnica. En Spec Kit 1.4 los comandos llevan guion (`/speckit-specify`, no `/speckit.specify`).
   - Pasa siempre el directorio explícito: `SPECIFY_FEATURE_DIRECTORY=specs/NNN-nombre`. Sin él, Spec Kit numera con el siguiente número libre de `specs/` y dos worktrees paralelos obtendrían el mismo.
   - `/speckit-specify` no crea ni cambia ramas (no se instala la extensión `git` de Spec Kit): la rama que creó Orca se queda como está. El spec activo se guarda en `.specify/feature.json`, que es local a cada worktree.
   - El dueño del repo aprueba `spec.md`, `plan.md` y `tasks.md` antes de implementar.
3. **Implementación.** En el mismo worktree, el agente asignado implementa con `/speckit-implement`, con el modelo y esfuerzo de `docs/plan/specs-v1.md`. El orquestador lo lanza con `orca orchestration worker-start --worktree branch:NNN-nombre --agent <claude|antigravity> ...` para que el resultado le regrese, o el dueño lo abre a mano en Orca.
4. **Paralelo.** Las olas paralelas son worktrees simultáneos en Orca, uno por spec.
5. **Tareas.** Marca cada tarea en `tasks.md` al terminarla, en el mismo commit que la implementa. El portal lee esos checkboxes: marcarlas tarde o en bloque falsea el avance.
6. **Desviaciones.** Si una decisión del plan no se puede cumplir, no improvises en silencio: regístralo en la sección "Desviaciones" del handoff y, si cambia un contrato, actualiza `docs/contexto/especificacion-tecnica.md` en el mismo PR.
7. **Antes del merge:** `pnpm check`, `pnpm test` y `pnpm lint` en verde; todas las tareas de `tasks.md` marcadas o justificadas. La revisión se hace con los comentarios sobre el diff del worktree en Orca, más la revisión del orquestador (ver `CLAUDE.md`).
8. **Al cerrar:** escribe el handoff (ver abajo), actualiza `docs/ESTADO.md` y deja el PR listo. El merge a `main` lo hace el dueño del repo: ese merge despliega y aplica migraciones.

## Handoff (obligatorio al cerrar cada spec)

Al terminar un spec y antes de su merge, crea `docs/handoff/NNN-nombre.md` a partir de `docs/handoff/_plantilla.md` y actualiza `docs/ESTADO.md`. El siguiente agente no tiene acceso a tu conversación: todo lo que necesite saber tiene que estar en el handoff, el código o los docs. Detalle del protocolo: `docs/handoff/README.md`.

## Comandos

```
pnpm install
pnpm dev                 # portal en local (wrangler/vite)
pnpm check               # svelte-check + tsc en todo el monorepo
pnpm test                # vitest
pnpm lint
pnpm db:generate         # drizzle-kit generate
pnpm db:migrate:local    # wrangler d1 migrations apply --local
pnpm db:migrate:remote   # wrangler d1 migrations apply --remote (lo corre Workers Builds al desplegar; no a mano)
pnpm ci:deploy           # db:migrate:remote + wrangler deploy (solo lo usa Workers Builds)
pnpm db:seed:local       # admin + cliente y proyecto de ejemplo
```

Los scripts se crean en el spec 001; si alguno no existe todavía, revisa `docs/ESTADO.md`.

## No hacer

- No ejecutar migraciones remotas a mano, `wrangler deploy`, `pnpm ci:deploy` ni cambiar DNS. El deploy (con sus migraciones) ocurre solo cuando el dueño del repo hace merge a `main`.
- No escribir una migración que borre o renombre algo que el código de `main` todavía usa.
- No agregar servicios externos (otra base, otro proveedor de correo, colas, n8n, etc.) sin una decisión registrada.
- No cambiar el formato de `.avances.yml` ni del payload de ingest sin actualizar la especificación técnica y subir `schemaVersion`.
- No reescribir ni reordenar tareas ya marcadas en `tasks.md`.
