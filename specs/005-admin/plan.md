# Implementation Plan: Alta de clientes, proyectos, invitaciones y tokens por línea de comandos

**Branch**: `005-admin` | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-admin/spec.md`

**Implementa**: Antigravity (decisión W2); respaldo Sonnet 5.5 · `medium`. Leer `AGENTS.md` primero,
luego `docs/handoff/002-acceso.md` y `docs/handoff/003-ingesta.md`.

## Summary

Los esquemas de entrada y las formas de respuesta de la administración van a `packages/core`
(`admin.ts`). El portal agrega servicios en `apps/portal/src/lib/server/admin/` (clientes, proyectos,
miembros sobre `inviteMember` de 002, administradores, tokens con `createIngestToken` de core,
reinicio de spec) y un despachador `handleAdminRequest` que valida `ADMIN_TOKEN` en tiempo constante
antes de enrutar. Una sola ruta, `routes/api/admin/[...path]/+server.ts`, lo expone (T60). El CLI
agrega los comandos `avances admin ...` (contrato §4, más consultas y renombrar: T61, T63), sin
reintentos y con `content-type: application/json` en todo lo que no sea `GET`, porque SvelteKit 3.5
bloquea en producción las peticiones sin ese tipo (research R2). Sube a 0.2.0 y se regenera
`templates/avances.mjs`. Sin migraciones ni dependencias nuevas.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (estricto), Node 24 (`.node-version`)

**Primary Dependencies**: existentes, verificadas en `node_modules` (research R1): SvelteKit 3.5.0,
adapter-cloudflare 9.0.1, Better Auth 1.7.30, Drizzle ORM 0.45.4, wrangler 4.171.1, Paraglide 3.5.0,
zod 4.6.7, esbuild 0.28.2, Vitest 5.1.2. Ninguna nueva.

**Storage**: Cloudflare D1; tablas de §6 sin cambios, ninguna migración (data-model.md)

**Testing**: Vitest. Core: unidad. CLI: unidad con `fetch` falso (cabeceras, códigos, salida) y
`bundle.test.ts`. Portal: integración contra D1 local con el arnés `createTestD1()` (A1) y el
`cloudflare:workers` falso (A2); punta a punta con el `run` real del CLI conectado a
`handleAdminRequest` y `handleIngest` (patrón de `ingest/branches.test.ts`).

**Target Platform**: portal en Cloudflare Workers; CLI en Node 24 (terminal del dueño)

**Project Type**: monorepo: librería de dominio + CLI + app SvelteKit

**Performance Goals**: cada operación hace a lo más 3 sentencias en D1 (una lectura y un `batch`);
sin objetivo de latencia propio.

**Constraints**: una sola puerta (`ADMIN_TOKEN`, T60); 404 idéntico sin llave; nunca registrar la llave
ni tokens en claro; cuerpo ≤ 16 KiB; sin servicios nuevos; sin migraciones; core sin `node:*`; el
bundle corre sin `node_modules`; textos de la API en Paraglide; pruebas que no saturen 14 GB de RAM
(research R13)

**Scale/Scope**: 1 módulo de core, 9 módulos de servicios + despachador, 1 ruta, 14 comandos de CLI

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple en 005 | Estado |
|---|---|---|
| I. Transparencia | No calcula ni muestra porcentajes; reiniciar un spec conserva snapshots y eventos. | Cumple |
| II. Nada se queda fuera | No toca la cobertura de `.avances.yml`; un spec reiniciado vuelve a "Por iniciar" si sigue en la config. | Cumple |
| III. Lo que no se muestra no se envía | No toca payloads ni `items_json`. | Cumple |
| IV. Aislamiento | Toda la API detrás de `ADMIN_TOKEN` en un solo punto; sin llave, 404 idéntico; quitar miembro o admin surte efecto en la siguiente petición (R11); un token nuevo solo escribe en su proyecto (003). | Cumple |
| V. Mínima fricción | El cliente solo recibe el aviso de 002 y entra con su código; el admin usa un archivo sin instalar nada. | Cumple |
| VI. Una sola lógica de dominio | Esquemas y tipos de admin en core; invitar delega en `inviteMember`; tokens con `createIngestToken`; slug con `projectSlugSchema`. | Cumple |
| VII. Contratos explícitos | §4 y §5.2 actualizados en este PR (T60 a T64); `schemaVersion` sigue en 1; sin migraciones. | Cumple |
| VIII. Pruebas | Integración contra D1 de cada escenario; frontera de la llave con pruebas de 404 por ruta; punta a punta CLI → API → ingesta → vista del invitado. | Cumple |
| IX. Sin servicios nuevos | Ninguno; sin rate limit nuevo (T64). | Cumple |
| X. Handoff | `docs/handoff/005-admin.md` y fila de `ESTADO.md` al cerrar. | Pendiente (al cierre) |

Re-check tras Phase 1: sin cambios. Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/005-admin/
├── spec.md
├── plan.md              # este archivo
├── research.md          # Phase 0 (R1–R13)
├── data-model.md        # qué lee y escribe cada operación; formas compartidas
├── quickstart.md        # pruebas, local, CSRF con preview y alta del primer admin en producción
├── contracts/
│   ├── admin-api.md     # rutas, orden de comprobaciones, códigos de error
│   ├── cli-admin.md     # comandos, entorno, salida y códigos de salida
│   └── services.md      # funciones de lib/server/admin (para la API y para 007)
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/core/src/
├── admin.ts         admin.test.ts      # NUEVO: esquemas de cuerpos, displayNameSchema, tipos de respuesta
└── index.ts                            # + bloque de exports de admin.ts al final

packages/cli/
├── package.json                        # version 0.2.0
└── src/
    ├── args.ts                         # parseCli desvía 'admin' a parseAdminCli (push/validar sin cambios)
    ├── index.ts                        # + case 'admin'
    └── admin/                          # NUEVO
        ├── args.ts      args.test.ts   # subcomandos, opciones, validación con core, ADMIN_USAGE
        ├── http.ts      http.test.ts   # un intento, 30 s, Bearer, JSON en no-GET (R2)
        ├── commands.ts  commands.test.ts  # comando → petición → resumen; códigos de salida
        └── format.ts    format.test.ts # fechas America/Mexico_City, líneas de listados
templates/avances.mjs                   # regenerado con pnpm bundle (0.2.0)

apps/portal/
├── messages/es.json                    # + bloque admin_error_* (ver Coordinación con 004)
└── src/
    ├── lib/server/admin/               # NUEVO
    │   ├── deps.ts                     # AdminDeps
    │   ├── errors.ts                   # AdminError, estados HTTP, mensajes Paraglide
    │   ├── auth.ts      auth.test.ts   # isAdminAuthorized (SHA-256 + XOR, R4)
    │   ├── clients.ts   projects.ts   members.ts   admins.ts   tokens.ts   specs.ts
    │   ├── api.ts                      # handleAdminRequest: llave → ruta → cuerpo → servicio → JSON
    │   ├── test-fixtures.ts            # resetAdminTables, datos encima de createTestD1 (solo pruebas)
    │   ├── catalog.integration.test.ts # clientes y proyectos (US2, US5) + consultas de US8
    │   ├── people.integration.test.ts  # miembros y admins (US1, US3), con el arnés de login real
    │   ├── tokens.integration.test.ts  # tokens y reinicio de spec (US4, US6)
    │   ├── api.integration.test.ts     # llave, 404/405/413/400, cada ruta (US7)
    │   └── e2e.integration.test.ts     # CLI real → API → ingesta → vista del invitado (SC-002)
    └── routes/api/admin/[...path]/
        ├── +server.ts                  # solo fallback: env de cloudflare:workers → handleAdminRequest
        └── server.test.ts              # cableado, cabeceras de §11, ADMIN_TOKEN vacío
docs/contexto/especificacion-tecnica.md # §4, §5.2 (T60–T64)
docs/contexto/decisiones.md             # T60–T64
```

**Structure Decision**: misma forma que 003: lógica en módulos puros que reciben dependencias, ruta
delgada que lee `env`, pruebas de integración sobre el arnés compartido. No se tocan
`apps/portal/src/hooks.server.ts`, `apps/portal/scripts/seed-local.ts`,
`apps/portal/src/lib/server/projects.ts`, `apps/portal/src/lib/server/testing/*` (acuerdo C6; se
pueden importar), `auth/hook.ts` (`isTokenRoute` ya salta `/api/admin`), `platform.ts`,
`apps/portal/src/lib/server/members/invite.ts`, `ingest/*` (solo se importa `readBodyLimited` y
`handleIngest`), `schema.ts` ni `wrangler.jsonc`.

## Pruebas durante la implementación (RAM)

La máquina tiene 14 GB y Vitest del portal ya corre con 2 workers. Regla para las tareas:

- Mientras se implementa, correr **solo** las pruebas del paquete o archivo tocado:
  `pnpm --filter @avances/core test`, `pnpm --filter @avances/cli test`, o en el portal
  `pnpm --filter @avances/portal exec vitest --run <archivo o carpeta>` (antes,
  `pnpm --filter @avances/portal paraglide` si cambió `es.json`). **No** usar
  `pnpm --filter @avances/portal test -- <archivo>`: corre las 275+ pruebas (comprobado, R13).
- `pnpm check`, `pnpm test` y `pnpm lint` completos solo en los checkpoints marcados "suite completa"
  de `tasks.md` y en la tarea final.
- Acuerdo C5: antes de cada checkpoint o suite completa, `pgrep -af "vitest|playwright|lighthouse"`;
  si hay una corriendo desde el otro worktree, esperar a que termine.
- Cada archivo de integración: un `createTestD1()` en `beforeAll` (30 s) y limpieza por prueba.

## Coordinación con 004

004-portal se especifica e implementa en paralelo (rama `004-portal`). 004 toca la vista del cliente;
005 toca `lib/server/admin/`, `routes/api/admin/`, `packages/cli` y un módulo nuevo de core.

### Acuerdo de coordinación 004/005

```text
C1. messages/es.json: 005 inserta su bloque justo después de "page_title". 004 reemplaza project_coming_soon en su lugar, después de project_client. Nadie agrega claves al final del archivo.
C2. Decisiones: 004 usa T50–T59 y 005 usa T60–T69.
C3. Cabecera de especificacion-tecnica.md ("Versión del contrato…"): solo la edita 005. 004 deja esa línea intacta y pone sus notas en el párrafo "Precisiones de 004" de §10.
C4. Puertos locales: 004 usa pnpm dev --port 5174 --strictPort, preview en 4174 y Playwright con reuseExistingServer: false. 005 usa los puertos por defecto (5173 y 4173). Ajusta PUBLIC_ORIGIN y paths.origin de las pruebas al puerto de cada uno.
C5. RAM (14 GB): antes de una suite completa, de Playwright o de Lighthouse, comprueba con `pgrep -af "vitest|playwright|lighthouse"` que no haya otra corriendo desde el otro worktree. Si la hay, espera a que termine. Durante la implementación corre solo las pruebas del paquete que tocas.
C6. Ninguno toca apps/portal/scripts/seed-local.ts, lib/server/projects.ts, testing/* ni hooks.server.ts. Si alguno lo necesita, lo anota como desviación en su handoff.
C7. templates/avances.mjs lo regenera solo 005 (CLI 0.2.0). Quien haga merge segundo comprueba que demo:local de 004 sigue funcionando con el bundle nuevo.
```

En 005, C4 no pide cambiar nada: `PUBLIC_ORIGIN=http://localhost:5173` ya es el valor de
`.dev.vars.example`, y 005 no edita `paths.origin` de `vite.config.ts` (la prueba de CSRF de
quickstart §3 usa el de producción a propósito y el CLI no manda `Origin`).

### Otros archivos compartidos

| Archivo | Regla |
|---|---|
| `docs/ESTADO.md` | Cada spec cambia solo su fila y agrega líneas de bitácora |
| `packages/core/src/index.ts` | 005 agrega sus exports en un bloque separado al final del archivo |
| `package.json`, `pnpm-lock.yaml` | 005 no toca dependencias (solo la versión en `packages/cli/package.json`); si el lockfile choca, `pnpm install` tras el merge |
| `auth/hook.ts`, `platform.ts`, `routes/+error.svelte` | 005 no los toca. Si 004 agrega un `handleError`, `/api/admin` lo hereda sin cambios (sus errores ya son JSON) |
| `.avances.yml` | No se toca (ya lista 005) |

Quien haga merge segundo resuelve los choques, corre `pnpm install`, `pnpm check`, `pnpm test` y
`pnpm lint`, comprueba `demo:local` (C7) y lo anota en su handoff.

## Riesgos sin confirmar

| Riesgo | Por qué no se cerró aquí | Cómo se cierra |
|---|---|---|
| El `403` de CSRF (R2) se evita solo si el CLI manda siempre JSON | La comprobación no corre en `pnpm dev` ni en las pruebas | Prueba del CLI sobre las cabeceras + quickstart §3 con `pnpm preview` (tarea explícita) |
| Fuerza y largo del `ADMIN_TOKEN` real de producción | Nadie puede leer el secreto del Worker | Quickstart §4: rotarlo a 32 bytes aleatorios si es corto; sin rate limit (T64) |
| Rutas con correo (`/admins/ana@x.com`) y los assets de Cloudflare | Los assets se sirven antes del Worker; un camino con `.com` no coincide con ningún archivo y debería pasar al Worker, pero solo se ve en producción | Primer `admin usuario admin` en producción (quickstart §4.1); si falla, pasar el correo en el cuerpo |
| Paraglide dentro de `/api/admin` en el Worker real | Las pruebas llaman a `m.*()` fuera del middleware | `server.test.ts` comprueba el texto en español; quickstart §2 con `curl` |
| `paths.origin` de producción en `pnpm preview` también aplica a `/api/admin` | Solo se confirmó leyendo el código | Quickstart §3 |
| Entrega real de correos (SC-006 de 002) | Necesita producción | Quickstart §4.1 y §4.2, tras el merge, por el dueño |
| El `demo:local` de 004 con el bundle 0.2.0 | Depende del orden de merge | Acuerdo C7: lo comprueba quien haga merge segundo |

## Complexity Tracking

Sin violaciones de la constitución.
