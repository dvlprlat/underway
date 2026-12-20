# Handoff · 010-nombre-licencia

- **Estado:** Terminado (T001 a T010).
- **Rama:** `010-nombre-licencia` · **Merge a main:** PR #20
- **Agente y nivel:** Claude Code, Sonnet 5.5 · `medium`
- **Desbloquea:** nada; deja el repo listo para publicarse (revisar historial y hacerlo público queda fuera)

## Qué quedó hecho

- `LICENSE` (MIT, Mauricio Victoria), `"license": "MIT"` en los cuatro `package.json` y `underway` como
  nombre del paquete raíz.
- `README.md` nuevo en la raíz.
- CLI `underway` 0.3.0 (binario, ayuda, mensajes, cabecera). `templates/avances.mjs` lleva al final los
  avisos de licencia de Underway, `yaml` 2.9.1 y `zod` 4.6.7, tomados del `metafile` de esbuild
  (`packages/cli/scripts/bundle.ts`).
- Mensaje de `missing_config` sin nombre de programa (`apps/portal/src/lib/server/ingest/errors.ts`).
- `AVANCES_URL` escrita en `templates/github-workflow.yml`; guías, `AGENTS.md`, constitución (2.1.1) y
  especificación técnica con el nombre Underway.

## Cómo probarlo

`specs/010-nombre-licencia/quickstart.md` §1 y §2.

Resultados del 2026-12-19:

| Comprobación | Resultado |
|---|---|
| `pnpm install --frozen-lockfile` | pasa |
| `pnpm check` | verde |
| `pnpm test` | 1104 pruebas: core 223, CLI 111, portal 770 |
| `pnpm lint` | verde |
| `pnpm test:e2e` | 14/14 |
| Envío del CLI de `origin/main` contra el nuevo (`push --all --dry-run`, sin `sentAt`) | idéntico |
| Ayuda, cabecera y líneas `// Copyright` del bundle | `underway`, `// underway 0.3.0 · …`, 3 |
| Archivos que no debían cambiar (quickstart §2) | sin cambios |
| `git grep` de "nombre de trabajo", "avances-cli" y "por decidir" (T008) | sin resultados |

## Decisiones tomadas durante la implementación

- La tabla de valores de otra instancia en `README.md` agrega `packages/cli/src/admin/format.ts`, que
  también fija `America/Mexico_City` (el plan solo nombraba el del portal; FR-003 pide todos).

## Desviaciones del plan o de la especificación técnica

- `packages/cli/src/templates.test.ts` cambió, y el plan no lo preveía: exigía tres variables exactas en
  el workflow de plantilla y que `.github/workflows/avances.yml` fuera idéntico a ella. Ahora espera
  `AVANCES_URL` en la plantilla y la quita antes de comparar con el workflow del portal, que no se tocó.
- La especificación técnica §4.2 también muestra la línea `AVANCES_URL` (copia de la plantilla), y su nota
  de revisión cita T140 a T145, no T140 a T144.

## Tareas no completadas o justificadas

- T010: el dueño renombró el repo a `dvlprlat/underway` el 2026-12-19. El despliegue se comprueba con el merge que marca la tarea (`specs/010-nombre-licencia/quickstart.md` §3, paso 5).

## Deuda técnica y riesgos

- No se verificó: los pasos de `README.md` para probar en local desde un clon limpio (`db:migrate:local`,
  `db:seed:local`, `dev` con `.dev.vars`) ni los de montar una instancia propia; `pnpm test:a11y` (no hay
  cambios de interfaz); Workers Builds tras el renombrado (quickstart §3, paso 5).
- `specs/001-base/quickstart.md` conserva la URL vieja del repo; GitHub la redirige.
- Si alguien olvida `AVANCES_URL` en otra instancia, el envío llega al portal de Astel: responde `401` y no
  guarda nada, pero el contenido viaja (T145).

## Lo que el siguiente agente necesita saber

- "Underway" es el software; "avances" sigue en lo desplegado o copiado a otros repos (research R1). Nada de
  reemplazos globales.
- Una dependencia nueva del CLI sin archivo `LICENSE` hace fallar `pnpm bundle`.
