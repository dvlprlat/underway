# Implementation Plan: Portal en inglés por instancia

**Branch**: `014-idioma-ingles` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-idioma-ingles/spec.md`

## Summary

Un valor opcional del Worker, `PORTAL_LANG`, pone toda la instancia en inglés; sin él, todo sigue en español, idéntico a
hoy. Un solo módulo (`#lib/i18n/locale.ts`) decide el idioma: la estrategia de Paraglide pasa a una estrategia propia
(`custom-instance`) que lee ese valor en el servidor y el `lang` del documento en el navegador, sin cookie ni URL. Los
correos se arman con el idioma de su destinatario, que hoy es el de la instancia: ese es el lugar donde después entraría
el idioma por persona. `format.ts` gana un perfil para inglés de EE. UU. (fechas con el mes escrito, 12 horas). Se crea
`en.json` con los ~590 mensajes, a partir de un glosario que aprueba el dueño, y dos pruebas impiden que falte o sobre una
clave o que quede texto en español. `/api/admin`, `/api/ingest`, el CLI y `.avances.yml` no cambian. Capturas y correos de
muestra en inglés son el criterio de aprobación.

## Technical Context

**Language/Version**: TypeScript 6 estricto, Node 24, Svelte 5 (runes)

**Primary Dependencies**: SvelteKit 3.5, `@inlang/paraglide-js` 3.5.0, adapter-cloudflare 9, Tailwind 4. Ninguna nueva

**Storage**: ninguno nuevo. Sin migración ([data-model.md](data-model.md))

**Testing**: Vitest (catálogo, interpretación del valor, formatos, correos y render en inglés), Playwright en CI sin
cambios (español), capturas, correos de muestra y Lighthouse en inglés en local

**Target Platform**: Cloudflare Workers con `nodejs_als` (la AsyncLocalStorage de Paraglide ya la usa)

**Project Type**: monorepo pnpm; solo cambia `apps/portal` (y docs)

**Performance Goals**: sin cambio medible: resolver el idioma es leer una variable y comparar texto

**Constraints**: sin servicios externos (IX); instancia sin valor idéntica a hoy (US2); `.avances.yml`, payload, `/api/*`
y CLI sin cambios (FR-012); español de `es.json` intacto (solo claves nuevas); páginas con `csr = false` siguen sin
JavaScript

**Scale/Scope**: ~590 mensajes por traducir, 1 módulo nuevo, ~10 archivos del portal tocados, 2 pruebas de catálogo,
2 scripts de muestra con modo inglés, README en dos idiomas, 32 tareas

## Constitution Check

| Principio | Cumple | Cómo |
|---|---|---|
| I. Transparencia | Sí | El cálculo no cambia; el glosario fija "dropped" para las bajadas y la revisión (punto 4 de [contracts/revision.md](contracts/revision.md)) bloquea cualquier texto que suavice |
| II. Nada se queda fuera | Sí | Etiqueta "Technical" y nota de partes técnicas traducidas; mismas pantallas en los dos idiomas |
| III. Lo que no se muestra no se envía ni se guarda | Sí | Nada nuevo se guarda; la ingesta no cambia |
| IV. Aislamiento | Sí | Sin cambios en permisos; las pruebas de 404 corren igual |
| V. Mínima fricción | Sí | Quien instala pone un valor; el cliente no elige nada |
| VI. Una sola lógica | Sí | Core no cambia; `EMPTY_TASK_TEXT` se traduce al mostrarse (R7) |
| VII. Contratos | Sí | §9 y §10 de la especificación técnica al día; contratos de este spec; sin cambio de `schemaVersion` |
| VIII. Pruebas | Sí | Las de [contracts/](contracts/) |
| IX. Sin servicios nuevos | Sí | La traducción la escribe el agente; no hay servicio de traducción |
| X. Handoff | Sí | Última tarea |

**Enmienda necesaria (no excepción):** la sección "Stack y restricciones" dice "Paraglide (solo `es` en la v1)" y "lo que
escribe o ve una persona, en español". Se amplía a la versión 2.2.0 (MINOR) con el texto de research R12, en la primera
tarea, con `/speckit-constitution` y su entrada en `decisiones.md`. Ningún principio cambia.

Revisado después del diseño: sin violaciones. El punto delicado es que la estrategia por defecto de Paraglide incluye una
cookie, que con dos idiomas dejaría a cualquiera cambiar el idioma; se quita (R3) y se prueba.

## Project Structure

### Documentation (this feature)

```text
specs/014-idioma-ingles/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md · tasks.md
├── contracts/   idioma.md · formatos.md · catalogo.md · glosario.md · revision.md
├── revision-traduccion.md      (lo escribe el revisor en la Pausa 2)
└── checklists/requirements.md
```

### Source Code (repository root)

```text
apps/portal/
├── project.inlang/settings.json             locales ["es", "en"]
├── vite.config.ts                           strategy ["custom-instance", "baseLocale"]
├── messages/es.json                         solo claves nuevas (task_empty_text, valores del .avances.yml de ejemplo)
├── messages/en.json                         nuevo
├── messages/identicos.json                  nuevo: excepciones justificadas
├── messages/catalog.test.ts                 nuevo
├── src/lib/i18n/locale.ts                   resolvePortalLocale, instanceLocale, localeForRecipient, withLocale (nuevo)
├── src/lib/i18n/sin-espanol.test.ts         nuevo
├── src/hooks.server.ts                      define custom-instance (servidor)
├── src/hooks.client.ts                      define custom-instance (navegador) (nuevo)
├── src/lib/format.ts                        perfil por idioma
├── src/lib/task-text.ts                     taskText(): "Tarea técnica" → m.task_empty_text() (nuevo)
├── src/lib/server/email/templates.ts        lang del HTML según el idioma
├── src/lib/server/auth/index.ts             código de acceso con withLocale
├── src/lib/server/members/invite.ts         invitación con withLocale
├── src/lib/server/notifications/run.ts      un render por destinatario con withLocale
├── src/routes/api/admin/[...path]/+server.ts   withLocale('es')
├── src/lib/components/admin/github-text.ts  valores del .avances.yml de ejemplo desde el catálogo
├── e2e/setup.ts                             genera .dev.vars.e2e-en
├── e2e/demo-data.ts, capturas.ts, correos-muestra.ts, lighthouse.ts   modo --idioma en
├── e2e/fixtures/                            repo de ejemplo con contenido en inglés (nuevo)
├── .dev.vars.example                        PORTAL_LANG comentado
└── wrangler.jsonc                           comentario junto a vars
README.md · README.es.md                     sección "Portal language" / "Idioma del portal"
AGENTS.md                                    i18n: es y en, todo mensaje nuevo en los dos catálogos
docs/contexto/especificacion-tecnica.md      §9 (PORTAL_LANG) y §10 (idiomas, formatos, catálogo)
docs/contexto/decisiones.md                  T200 a T214
.specify/memory/constitution.md              2.2.0
```

**Structure Decision**: todo lo que decide el idioma vive en `#lib/i18n/locale.ts`; las pantallas y plantillas solo
llaman a `m.*()` y a `format.ts`, como hoy. La traducción es datos (`en.json`), no código.

## Tramos, agente y nivel

Un solo spec, tres tramos con dos pausas (research R13). Nivel **Medio-alto**.

1. **Mecanismo** (fases 1 a 3, T001 a T013): constitución, idioma de la instancia, estrategia, correos con `withLocale`, `/api/admin`
   en español, formatos, "Tarea técnica", pruebas del catálogo con un `en.json` aún incompleto (la prueba de completitud
   se activa en el tramo 2). Al final del tramo, la instancia sin valor es idéntica a hoy. Propuesta: Claude Code,
   Sonnet 5.5 · `high` (o Antigravity en razonamiento alto, W4). **Pausa 1**: revisión del orquestador del mecanismo.
2. **Traducción y muestras** (fases 4 a 8, T014 a T027): `en.json` completo por grupos, datos de ejemplo en inglés, capturas y correos de
   muestra. El mismo agente. **Pausa 2**: revisión independiente de la traducción (Opus 5.5 · `medium`,
   [contracts/revision.md](contracts/revision.md)), correcciones y aprobación del dueño de las capturas (SC-007).
3. **Cierre** (fases 9 y 10, T028 a T032): README, contrato, `AGENTS.md`, auditoría de textos fijos, quickstart, handoff. Revisión del
   código, Sonnet 5.5 · `high`.

El glosario ([contracts/glosario.md](contracts/glosario.md)) se aprueba junto con este plan: es la condición para empezar
el tramo 2 (FR-017).

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| Falta una clave en inglés y Paraglide pone el español sin avisar (verificado) | `catalog.test.ts` en `pnpm test`; quickstart §1 lo comprueba borrando una clave |
| Alguien cambia el idioma con la cookie `PARAGLIDE_LOCALE` | Estrategia sin cookie; prueba con la cookie puesta |
| `/login` hidrata en español en una instancia en inglés | Estrategia del navegador desde `lang`; prueba de hidratación |
| Un correo en segundo plano sale en español | `withLocale` en los tres correos; prueba de cada uno |
| `/api/admin` cambia de idioma | `withLocale('es')` en la ruta; prueba con `PORTAL_LANG=en` |
| Cambia algo para Astel | `es.json` solo con claves nuevas; suites de hoy y e2e en español sin cambios; correos de muestra comparados con `main` |
| Inglés literal o que suaviza las bajadas | Glosario aprobado, revisión independiente con lista fija, prueba de textos idénticos |
| Textos en inglés más largos rompen 360 px | Capturas a 360 px y Lighthouse en inglés; punto 10 de la revisión |
| Una instancia pierde `PORTAL_LANG` al desplegar porque lo cargó en el panel | El README dice dónde cargarlo (`vars` propio o secreto) y por qué |

## Complexity Tracking

Sin violaciones.
