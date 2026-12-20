---

description: "Lista de tareas de 008-ayuda-admin"
---

# Tasks: Ayuda en las pantallas de administración

**Input**: Documentos de diseño en `specs/008-ayuda-admin/`

**Prerequisites**: plan.md, spec.md, research.md (R1 a R6), data-model.md, contracts/help-texts.md,
quickstart.md

**Implementa**: Antigravity (worker de Orca, el modelo más capaz disponible en razonamiento medio);
respaldo Sonnet 5.5 · `medium`. Lee `AGENTS.md` y `docs/handoff/007-admin-web.md` antes de empezar.

**Tests**: incluidos. El plan pide pruebas de la función `describedBy`, de los componentes
(`renderHtml`), de la asociación de ayuda y error en navegador (`e2e/admin.e2e.ts`) y Lighthouse local
(SC-005).

**Regla del repo (obligatoria)**: **una tarea por commit**, marcada en `tasks.md` **en el mismo commit
que la implementa** (`AGENTS.md`). El portal lee estos checkboxes: marcarlas tarde o en bloque falsea
el avance. Cada prueba va en el mismo commit que el código que prueba. Mensajes: `feat(008): …`,
`test(008): …`, `docs(008): …`, terminados con la línea `Co-Authored-By` de tu agente.

**Textos**: copia la redacción de `contracts/help-texts.md` tal cual. Si un texto no cabe o choca con
una regla, pregunta al orquestador; no lo reescribas. Ningún texto visible queda escrito en un
componente o página (todo sale de `m.*`).

**No tocar**: `load`, actions, `lib/server/`, base de datos, `packages/`, CLI, `/p/[slug]`,
`TokenReveal`, `ConfirmPanel` (FR-013, FR-015). No agregar `+layout.svelte` ni `+error.svelte` en
`src/routes/admin/` (R3 de 007).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (otro archivo, sin depender de tareas pendientes)
- **[Story]**: historia del spec (US1, US2, US3)

---

## Phase 1: Setup

- [x] T001 Preparar el worktree según `specs/008-ayuda-admin/quickstart.md` §1 (`pnpm install --frozen-lockfile`, `apps/portal/.dev.vars`, `pnpm db:migrate:local`, `pnpm db:seed:local`) y comprobar que `pnpm check` queda en verde antes de cambiar nada; anotar el resultado en el mensaje del commit que marca esta tarea.

---

## Phase 2: Foundational (bloquea las tres historias)

- [x] T002 Agregar a `apps/portal/messages/es.json` todas las claves nuevas de `specs/008-ayuda-admin/contracts/help-texts.md` (§1 a §4: `admin_help_*`, `admin_howto_*`, `admin_guide_*`, `admin_admins_cli_command`, `admin_admins_cli_help`), en un bloque después de las claves `admin_*` de 007, con el texto exacto; `pnpm paraglide` y `pnpm check` en verde.
- [x] T003 [P] Crear `describedBy(...ids)` en `apps/portal/src/lib/components/admin/described-by.ts` según `data-model.md` (componentes · `described-by.ts`) y research R4, con sus pruebas en `apps/portal/src/lib/components/admin/described-by.test.ts` (un id, ayuda + error en ese orden, valores vacíos o `false` ignorados, `undefined` sin ids).
- [x] T004 [P] Crear `apps/portal/src/lib/components/admin/FieldHelp.svelte` y `apps/portal/src/lib/components/admin/HowItWorks.svelte` según `data-model.md` (componentes · `FieldHelp`, `HowItWorks`) y research R5, con pruebas en `apps/portal/src/lib/components/admin/components.test.ts`: `FieldHelp` pinta el `id` y el texto; `HowItWorks` pinta `<details>` con el `summary` y el contenido, `open` solo cuando se pide, y ninguno lleva `style=`.

**Checkpoint**: `pnpm lint` en verde al cerrar la fase.

---

## Phase 3: User Story 1 · Entender el identificador (Priority: P1) 🎯 MVP

**Goal**: los campos "Identificador" y "Nombre" de `/admin` explican qué son, con la ayuda asociada al campo.

**Independent Test**: `quickstart.md` §3 pasos 1 a 3.

- [x] T005 [US1] En `apps/portal/src/routes/admin/+page.svelte`, agregar `FieldHelp` bajo los campos de `contracts/help-texts.md` §1 que viven en `/admin` (identificador y nombre de "Nuevo cliente", identificador y nombre de "Nuevo proyecto", nombre de cada "Cambiar nombre" de cliente), con los ids del contrato y `aria-describedby={describedBy(<id-ayuda>, <hay error> && <id-error>)}`; `{origin}` desde `page.url.origin` de `$app/state` (research R2).
- [x] T006 [US1] En `apps/portal/e2e/admin.e2e.ts`, comprobar en `/admin` que el campo "Identificador" de "Nuevo proyecto" tiene `aria-describedby` hacia una ayuda que contiene `/p/tienda-acme` y "No se puede cambiar"; que el de "Nuevo cliente" no menciona `/p/`; y que al enviar un identificador inválido el campo apunta a la ayuda y al error, en ese orden. Usar slugs únicos por corrida y no tocar el proyecto `demo` (handoff de 007).

**Checkpoint**: `pnpm test:e2e` en verde (las pruebas de 007 siguen pasando).

---

## Phase 4: User Story 2 · Saber qué hace cada acción (Priority: P2)

**Goal**: cada sección de la página del proyecto y la lista de administradores se explican solas.

**Independent Test**: `quickstart.md` §3 pasos 5 y 6.

- [x] T007 [US2] En `apps/portal/src/routes/admin/proyectos/[slug]/+page.svelte`, agregar `FieldHelp` con `describedBy` a "Cambiar nombre" (`project-rename-name-help`) y al correo de "Invitar" (`invite-email-help`), según `contracts/help-texts.md` §1.
- [x] T008 [US2] En `apps/portal/src/routes/admin/proyectos/[slug]/+page.svelte`, agregar un `HowItWorks` cerrado al principio de las secciones Proyecto, Miembros, Tokens de ingesta y Specs con avance guardado, con los textos de `contracts/help-texts.md` §2.1 a §2.4 (`{origin}` desde `page.url.origin`); no se pinta en la pantalla de confirmación (`confirmState`).
- [x] T009 [US2] En `apps/portal/src/routes/admin/+page.svelte`, sección "Administradores": reemplazar el comando escrito en el `<code>` por `m.admin_admins_cli_command()` y agregar debajo `m.admin_admins_cli_help()` (`contracts/help-texts.md` §4); `grep -n "avances.mjs" apps/portal/src/routes/admin/+page.svelte` ya no encuentra nada.

**Checkpoint**: `pnpm check` y `pnpm lint` en verde.

---

## Phase 5: User Story 3 · Conectar el repo (Priority: P3)

**Goal**: la página del proyecto guía la conexión del repo, abierta mientras no llega avance.

**Independent Test**: `quickstart.md` §3 paso 4.

- [x] T010 [US3] Crear `apps/portal/src/lib/components/admin/RepoGuide.svelte` según `data-model.md` (componentes · `RepoGuide`) y `contracts/help-texts.md` §3 (sobre `HowItWorks`, `<ol>` de 5 pasos, rutas y `proyecto: {slug}` en `<code>` con `wrap-anywhere` u `overflow-x-auto`), con pruebas en `apps/portal/src/lib/components/admin/components.test.ts`: contiene `proyecto: tienda-acme` y `AVANCES_TOKEN`, `open` según la prop, sin `style=`.
- [x] T011 [US3] En `apps/portal/src/routes/admin/proyectos/[slug]/+page.svelte`, pintar `RepoGuide` justo después del encabezado del proyecto (antes de la sección Proyecto) con `open={data.specs.length === 0}` (research R3, T92, T94); no se pinta en la pantalla de confirmación.
- [x] T012 [US3] En `apps/portal/e2e/admin.e2e.ts`, comprobar que en el proyecto recién creado la guía está abierta y muestra `proyecto: <slug>`, que en `/admin/proyectos/demo` está cerrada, y que a 360 px la página del proyecto nuevo no tiene desplazamiento horizontal.

**Checkpoint**: `pnpm test:e2e` en verde.

---

## Phase 6: Polish

- [x] T013 Verificación final: `pnpm check`, `VITEST_MAX_WORKERS=2 pnpm test`, `pnpm lint`, `pnpm test:e2e` y `pnpm test:a11y` (≥ 95 en `/admin` y `/admin/proyectos/demo`, móvil y escritorio), más la revisión a mano de `quickstart.md` §3 (incluido comparar cada texto con `contracts/help-texts.md` y el paso 5 con JavaScript desactivado); anotar resultados en el handoff.
- [x] T014 Escribir `docs/handoff/008-ayuda-admin.md` desde `docs/handoff/_plantilla.md` (con "Experiencia del agente") y actualizar la fila de 008 y la bitácora de `docs/ESTADO.md`.

---

## Dependencies & Execution Order

- T001 → T002 → (T003 ∥ T004) → historias.
- US1 (T005, T006), US2 (T007 a T009) y US3 (T010 a T012) dependen de la fase 2. T005 y T009 tocan el
  mismo archivo (`/admin/+page.svelte`); T007, T008 y T011 tocan el de la página del proyecto: hacerlas
  en orden, no en paralelo.
- T006 depende de T005; T012 de T011; T011 de T010.
- T013 y T014 al final.

## Parallel Example

```text
Fase 2: T003 (described-by.ts) y T004 (FieldHelp, HowItWorks) en paralelo: archivos distintos.
```

## Implementation Strategy

- MVP: fases 1 a 3 (la ayuda del identificador que pidió el dueño).
- Después US2 y US3 en orden; cada fase cierra con su checkpoint.
- 14 tareas: 1 de preparación, 3 de base, 2 de US1, 3 de US2, 3 de US3 y 2 de cierre.
