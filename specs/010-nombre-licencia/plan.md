# Implementation Plan: Nombre (Underway) y licencia del software

**Branch**: `010-nombre-licencia` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

## Summary

Agregar `LICENSE` (MIT) y `README.md`, hacer que el CLI se presente como `underway` (0.3.0) y poner el nombre
en los documentos vigentes. Todo lo que ya está desplegado o vive en otros repos conserva su nombre
"avances" (research R1). El renombrado del repo lo hace el dueño después del merge, con una lista de pasos.

## Technical Context

**Language/Version**: TypeScript 6, Node 24 LTS

**Primary Dependencies**: esbuild 0.28.2 (bundle del CLI); sin dependencias nuevas

**Storage**: N/A (sin migraciones)

**Testing**: Vitest (CLI y portal); comparación del envío entre el CLI anterior y el nuevo (quickstart §2)

**Target Platform**: repo, CLI en Node 24; el portal solo cambia un mensaje de error de `/api/ingest`

**Project Type**: monorepo pnpm

**Constraints**: FR-005, FR-006, FR-008 y FR-011: contrato, marca y recursos de producción intactos

**Scale/Scope**: 2 archivos nuevos en la raíz, ~12 archivos del CLI, 6 documentos

## Constitution Check

| Principio | Cumple | Nota |
|---|---|---|
| I, II | Sí | 010 entra en `.avances.yml`, etapa "Mejoras" |
| III, IV | Sí | El envío no cambia; sin cambios de permisos |
| V | Sí | El cliente no ve ningún cambio |
| VI | Sí | Sin lógica de dominio nueva |
| VII. Contratos explícitos | Sí | Especificación técnica §1 y §4 al día; `schemaVersion` sigue en 1 |
| VIII. Pruebas | Sí | Ayuda, cabecera, avisos de licencia y frescura del bundle |
| IX. Sin servicios nuevos | Sí | Ninguno |
| X. Handoff | Sí | `docs/handoff/010-nombre-licencia.md` |

Pasa antes y después del diseño. La constitución solo cambia su nombre de proyecto (PATCH, 2.1.1).

## Project Structure

```text
LICENSE                                  # nuevo
README.md                                # nuevo
package.json                             # name: underway, license
apps/portal/package.json                 # license
apps/portal/README.md, .dev.vars.example # nombre del CLI
apps/portal/src/lib/server/ingest/errors.ts   # mensaje de missing_config (R4)
packages/core/package.json               # license
packages/cli/                            # bin, 0.3.0, ayuda, mensajes, bundle.ts y pruebas
templates/avances.mjs                    # regenerado con pnpm bundle
templates/github-workflow.yml            # AVANCES_URL a la vista (T145)
templates/README.md                      # nombre del CLI y AVANCES_URL para otras instancias
AGENTS.md, .specify/memory/constitution.md, docs/contexto/especificacion-tecnica.md
```

Sin `data-model.md` (no hay datos) ni `contracts/` (el contrato no cambia; los textos están en `tasks.md`).

## Contenido del README

En español, unas 100 líneas, con enlaces relativos (no dependen del nombre del repo):

1. **Underway** y una frase: portal donde tus clientes ven el avance real de su proyecto, a partir de los
   specs de GitHub Spec Kit.
2. **Para quién**: desarrolladores y estudios que trabajan con Spec Kit y tienen clientes no técnicos. Cada
   quien monta su propia instancia (T101).
3. **Cómo funciona**: etapas → specs → % y conteo; los dos caminos (App de GitHub o workflow con token); las
   reglas de transparencia y privacidad.
4. **Probarlo en local**: requisitos y comandos de `AGENTS.md`.
5. **Montar tu instancia**: requisitos (Cloudflare Workers Paid, dominio en Cloudflare, Email Sending), la
   tabla de abajo, secretos (`BETTER_AUTH_SECRET`, `ADMIN_TOKEN`), conexión de Workers Builds y primer
   administrador con el CLI.
6. **Nombres**: por qué verás "avances" en paquetes, archivos y variables (R1).
7. **Guías**: `templates/README.md`, `docs/guias/github-app.md`, `AGENTS.md`, `docs/contexto/`.
8. **Licencia**: MIT, enlace a `LICENSE`.

Valores de Astel que cambia otra instancia (FR-003):

| Dónde | Qué |
|---|---|
| `apps/portal/wrangler.jsonc` | `name`, `database_name` y `database_id`, `PUBLIC_ORIGIN`, `MAIL_FROM`, `routes`; `GITHUB_APP_CLIENT_ID` y `GITHUB_APP_SLUG` (vacíos si no usa la App). Después: `pnpm --filter @avances/portal gen` |
| `apps/portal/vite.config.ts` | `PUBLIC_ORIGIN`, igual al anterior |
| `apps/portal/messages/es.json` | `portal_name`: la marca que ven los clientes. Algunas pruebas comprueban "Avances · Astel" y hay que ajustarlas |
| `apps/portal/src/lib/format.ts` | Zona horaria de las fechas |
| `.avances.yml` | `proyecto` y etapas de este mismo repo |
| Repos que reportan con token | `AVANCES_URL` en el `env` de su workflow: sin ella, el CLI envía a `https://avances.astel.mx` |

## Riesgos

- **Bundle desactualizado:** cada tarea que toque `packages/cli` o `packages/core` corre `pnpm bundle` en el
  mismo commit; `bundle.test.ts` lo exige.
- **Reemplazo masivo:** prohibido un buscar y reemplazar global de "avances"; la mayoría se queda.
- **Workers Builds tras renombrar:** sin documentación oficial; el paso 5 de `quickstart.md` §3 lo comprueba
  y trae la reconexión. Mientras tanto, el portal publicado sigue en línea.
- **Instancias ajenas que olviden `AVANCES_URL`:** su token no existe en el portal de Astel, que responde
  `401`; no se guarda nada, pero el avance (títulos y tareas) sí viaja. La plantilla del workflow trae
  `AVANCES_URL` escrita para que se cambie (T145); el README y la guía lo destacan.
