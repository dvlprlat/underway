# Implementation Plan: Ayuda en las pantallas de administración

**Branch**: `008-ayuda-admin` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-ayuda-admin/spec.md`

## Summary

Agregar textos de ayuda a `/admin` y `/admin/proyectos/[slug]` (spec 007) para que el dueño entienda
cada campo y sección sin documentación externa: frase visible bajo los campos de identificador, nombre e
invitación, y un bloque plegable con su propia pregunta por sección (T90); guía "Conectar el repo"
abierta mientras el proyecto no tiene avance (T92). Solo presentación: tres componentes Svelte nuevos,
una función de apoyo, mensajes nuevos en `messages/es.json` con el texto exacto de
`contracts/help-texts.md`, y cambios en los dos `+page.svelte`. Sin tocar `load`, actions, servicios,
base de datos, CLI ni la vista del cliente.

## Technical Context

**Language/Version**: TypeScript 6, Node 24 LTS (local y CI)

**Primary Dependencies**: SvelteKit 3.5.0, Svelte 5.60.2 (runes), `@inlang/paraglide-js` 3.5.0, Tailwind
CSS 4.3.5 (verificado en el worktree, research)

**Storage**: N/A (sin cambios en D1)

**Testing**: Vitest 5.1.2 (componentes con `renderHtml`, función pura), Playwright 1.65.2
(`e2e/admin.e2e.ts`), Lighthouse local (`pnpm test:a11y`)

**Target Platform**: Cloudflare Workers (páginas SSR sin hidratación, `csr = false` de 007)

**Project Type**: Web (monorepo pnpm; solo `apps/portal`)

**Performance Goals**: sin JavaScript nuevo; el HTML de cada página crece unos pocos KB de texto

**Constraints**: cero textos fijos en componentes; sin JavaScript obligatorio; AA y 360 px; Lighthouse
de accesibilidad ≥ 95 (FR-012); sin `{@html}`

**Scale/Scope**: ~35 mensajes nuevos, 3 componentes, 1 función, 2 páginas

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cumple | Nota |
|---|---|---|
| I. Transparencia | Sí | Las ayudas explican que revocar detiene el avance y qué ve el cliente; no maquillan nada |
| II. Nada se queda fuera | Sí | 008 entra en `.avances.yml` (etapa "Mejoras", T93); `validar` en verde |
| III. Lo que no se muestra no se envía | N/A | No toca el CLI ni el payload |
| IV. Aislamiento | Sí | Sin cambios en `requireAdmin`, `load` ni actions; un viewer sigue con el 404 de 007 |
| V. Mínima fricción para el cliente | Sí | La vista del cliente no cambia (T91) |
| VI. Una sola lógica de dominio | Sí | Sin lógica de dominio nueva; `described-by.ts` es de presentación |
| VII. Contratos explícitos | Sí | `contracts/help-texts.md` fija los textos; §10 de la especificación técnica se actualiza con una línea |
| VIII. Pruebas | Sí | Pruebas de componentes, de la función y e2e de asociación y guía |
| IX. Sin servicios nuevos | Sí | Ninguno |
| X. Handoff | Sí | `docs/handoff/008-ayuda-admin.md` al cerrar |

Resultado: pasa antes y después del diseño. Sin violaciones que justificar.

## Project Structure

### Documentation (this feature)

```text
specs/008-ayuda-admin/
├── plan.md
├── research.md            # R1 a R6
├── data-model.md          # sin datos nuevos; componentes y claves
├── quickstart.md
├── contracts/
│   └── help-texts.md      # textos exactos, ids y ubicación
├── checklists/requirements.md
└── tasks.md               # /speckit-tasks
```

### Source Code (repository root)

```text
apps/portal/
├── messages/es.json                                   # claves admin_help_*, admin_howto_*, admin_guide_*, admin_admins_cli_*
├── src/lib/components/admin/
│   ├── FieldHelp.svelte                               # nuevo
│   ├── HowItWorks.svelte                              # nuevo
│   ├── RepoGuide.svelte                               # nuevo
│   ├── described-by.ts                                # nuevo
│   ├── described-by.test.ts                           # nuevo
│   └── components.test.ts                             # + pruebas de los tres componentes
├── src/routes/admin/+page.svelte                      # ayudas de campo, comando de admins a es.json
├── src/routes/admin/proyectos/[slug]/+page.svelte     # ayudas de campo, plegables, guía
└── e2e/admin.e2e.ts                                   # + asociación de ayuda y error, guía abierta/cerrada
docs/contexto/especificacion-tecnica.md                # §10: una línea sobre las ayudas (008)
```

**Structure Decision**: todo en `apps/portal`; los componentes nuevos junto a los de 007 en
`src/lib/components/admin/`. Sin archivos de servidor.

## Decisiones del plan

- **R1:** mensajes de texto plano; lo que se copia tal cual va en `<code>` con su propio mensaje.
- **R2:** `{origin}` sale de `page.url.origin` (`$app/state`), sin tocar `load`.
- **R3:** la guía abre si `data.specs.length === 0`. Precisa T92 (registrado en `decisiones.md`).
- **R4:** `aria-describedby` = ayuda + error (si hay), con `describedBy()`.
- **R5:** cada plegable con su pregunta propia en `<summary>`.
- **R6 · Agente:** Antigravity (modelo más capaz en razonamiento medio, W2/W4); respaldo Sonnet 5.5 ·
  `medium`; revisión independiente Sonnet 5.5 · `high`. Lo aprueba el dueño.
- Lo registrado como decisión nueva: **T94** (008 no toca servidor: origen desde `page.url` y guía según
  specs con avance; precisa T92).

## Riesgos

- **Pruebas e2e de 007 que buscan por texto:** `admin.e2e.ts` usa `getByLabel('Identificador')`,
  `getByText('Cliente … creado.')` y botones por nombre. `aria-describedby` no cambia la etiqueta ni el
  rol, y los textos nuevos no repiten esas frases exactas; correr `pnpm test:e2e` al cerrar la fase de
  páginas.
- **Desborde en 360 px** por rutas largas (`templates/github-workflow.yml → .github/workflows/avances.yml`):
  `wrap-anywhere` o `overflow-x-auto` en cada `<code>`; la prueba de 360 px de 007 lo cubre en
  `/admin/proyectos/<nuevo>` si se agrega la comprobación ahí.
- **Textos que envejecen:** si cambian los pasos de `templates/README.md` o la interfaz de GitHub, hay
  que actualizar los mensajes. Anotado en el handoff.

## Complexity Tracking

Sin violaciones de la constitución.
