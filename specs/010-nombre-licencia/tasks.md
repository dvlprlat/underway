# Tasks: Nombre (Underway) y licencia del software

**Input**: `specs/010-nombre-licencia/` (spec.md, plan.md, research.md R1 a R7, quickstart.md)

**Implementa**: Sonnet 5.5 · `medium` (Claude Code); respaldo Antigravity en razonamiento medio. Lee
`AGENTS.md` antes de empezar. T010 es del dueño.

**Regla del repo (obligatoria)**: **una tarea por commit**, marcada aquí **en el mismo commit que la
implementa**: el portal lee estos checkboxes y marcarlas en bloque falsea el avance. Cada prueba va con el
código que prueba. Mensajes: `feat(010): …`, `docs(010): …`.

**No tocar** (research R1): `apps/portal/wrangler.jsonc`, `vite.config.ts`, `messages/es.json`, migraciones,
`.github/`, `templates/avances.yml`, nombres `@avances/*`, variables
`AVANCES_*`, el nombre del archivo `templates/avances.mjs`, ni specs, handoffs y bitácora ya escritos. Nada de
buscar y reemplazar "avances" en todo el repo. Si algo no está cubierto, pregunta al orquestador.

## Phase 1: Setup

- [X] T001 Agregar `LICENSE` en la raíz con el texto estándar de MIT y la línea `Copyright (c) 2026 Mauricio Victoria`; poner `"license": "MIT"` en `package.json`, `apps/portal/package.json`, `packages/core/package.json` y `packages/cli/package.json`, y `"name": "underway"` solo en el `package.json` raíz. `"private": true` se queda. `pnpm install --frozen-lockfile` sigue pasando.

## Phase 2: User Story 2 · El CLI se presenta como `underway` (P1)

**Independent Test**: quickstart §2. Va antes que US1 porque el README describe el CLI ya renombrado.

- [X] T002 [US2] Renombrar el CLI en `packages/cli`: `bin` `underway` y versión `0.3.0` en `package.json`; `underway` en `USAGE` (`src/args.ts`), `ADMIN_USAGE` (`src/admin/args.ts`), `MISSING_CONFIG_HINT` (`src/push.ts`; "Actions → avances" se queda, es el nombre del workflow), el aviso de `src/admin/commands.ts` y los comentarios que nombran el comando, también en `packages/core/src/admin.ts`; `HEADER` de `scripts/bundle.ts` = `// underway ${pkg.version} · generado desde packages/cli · no editar a mano`. Ajustar `index.test.ts`, `bundle.test.ts`, `push.test.ts`, `validar.test.ts` y `admin/args.test.ts`; correr `pnpm bundle` e incluir `templates/avances.mjs`.
- [X] T003 [US2] En `packages/cli/scripts/bundle.ts`, agregar al final del bundle, como comentarios `//`, el texto de `LICENSE` de la raíz y el de cada paquete de `node_modules` que aparezca en el `metafile` de esbuild (nombre, versión y su `LICENSE`, en orden alfabético; error si un paquete no lo trae), según research R5. Probar en `src/bundle.test.ts` que están los avisos de Underway, `yaml` y `zod` y que la primera línea sigue siendo `HEADER`; correr `pnpm bundle`.
- [X] T004 [US2] En `apps/portal/src/lib/server/ingest/errors.ts`, cambiar el mensaje de `missing_config` por "El portal todavía no tiene la configuración de este proyecto. Haz un envío completo con push --all." (research R4) y el mismo texto simulado en `packages/cli/src/push.test.ts`; en `apps/portal/.dev.vars.example`, `underway admin` en lugar de `avances admin`. No abrir ningún `.dev.vars`.

**Checkpoint**: `pnpm check`, `pnpm test` y `pnpm lint` en verde; comparación de quickstart §2 idéntica.

## Phase 3: User Story 1 · Entender el repo al llegar (P1) 🎯

**Independent Test**: con solo `README.md`, responder qué es, para quién, cómo montarlo y qué licencia tiene.

- [X] T005 [US1] Escribir `README.md` en la raíz según plan.md ("Contenido del README" y la tabla de valores de otra instancia): español claro, unas 100 líneas, enlaces relativos que existan, sin secretos ni datos de clientes. Comprobar cada comando contra `package.json` y cada valor contra el archivo que nombra.
- [X] T006 [P] [US1] Actualizar `templates/README.md` (el CLI se llama `underway` y va en `avances.mjs`; el archivo lleva sus avisos de licencia, no quitarlos; una instancia distinta de la de Astel debe poner `AVANCES_URL` en el `env` del paso `run`, con el ejemplo, porque sin ella el envío va a `https://avances.astel.mx`) y `apps/portal/README.md` (portal de Underway, enlace al README raíz). En `templates/github-workflow.yml`, agregar al `env` del paso `run` la línea `AVANCES_URL: https://avances.astel.mx # cámbiala por la dirección de tu portal` (T145), sin ningún otro cambio en ese archivo; `.github/workflows/` y `DEFAULT_URL` del CLI no cambian.
- [X] T007 [P] [US1] Poner el nombre en los documentos vigentes: `AGENTS.md` (título, "Qué es" con licencia MIT y sin "por decidir", CLI `underway` en "Estructura del repo"); `docs/contexto/especificacion-tecnica.md` (título, §1 fila CLI, §4 título, binario, cabecera de ejemplo, tabla de comandos y menciones de `avances push`; nota de revisión "Spec 010 (T140 a T144)", `schemaVersion` sigue en 1); `.specify/memory/constitution.md` (línea "Proyecto", versión 2.1.1, fecha de la enmienda).

## Phase 4: Cierre

- [X] T008 Verificación final con `specs/010-nombre-licencia/quickstart.md` §1 y §2, más `pnpm test:e2e`; anotar resultados en el handoff. Comprobar que `git grep -nE "nombre de trabajo|avances-cli|nombre y licencia por decidir" -- AGENTS.md .specify packages templates docs/contexto/especificacion-tecnica.md` no encuentra nada.
- [X] T009 Escribir `docs/handoff/010-nombre-licencia.md` desde `docs/handoff/_plantilla.md` (con T010 pendiente y enlace a quickstart §3) y actualizar la fila 010 y la bitácora de `docs/ESTADO.md`.

## Phase 5: User Story 3 · Renombrar el repo (P2, después del merge)

- [X] T010 [US3] **(Dueño)** Seguir `specs/010-nombre-licencia/quickstart.md` §3. El PR que marca esta tarea y anota la fecha en `docs/ESTADO.md` es la prueba de que el despliegue sigue funcionando.

## Dependencies & Execution Order

T001 → T002 → T003 → T004 → T005 → T006 ∥ T007 → T008 → T009 → merge → T010. Con un solo agente conviene
hacerlas en orden. El mínimo publicable es T001 a T005.
