---

description: "Lista de tareas de 014-idioma-ingles"
---

# Tasks: Portal en inglés por instancia

**Input**: `specs/014-idioma-ingles/`: plan.md, spec.md, research.md (R1 a R13), data-model.md, contracts/ (`idioma.md`,
`formatos.md`, `catalogo.md`, `glosario.md`, `revision.md`) y quickstart.md

**Implementa**: lo decide el dueño (plan, "Tramos, agente y nivel"). Propuesta: Claude Code, Sonnet 5.5 · `high` (o
Antigravity en razonamiento alto, W4) en los tres tramos; relevos solo en las pausas.

**Tests**: incluidos; los contratos traen pruebas obligatorias.

**Regla del repo**: una tarea por commit, marcada en **ese mismo commit** (`feat(014): … (T0NN)`). Sin agrupar. El portal
lee estos checkboxes.

**Mientras implementas**: corre solo las pruebas del archivo que tocas; `pnpm check` y `pnpm lint` al cerrar cada fase.
Vitest, Playwright y Lighthouse, uno a la vez (14 GB de RAM). Rutas sin prefijo: dentro de `apps/portal/`.

**Siempre**: el español existente de `messages/es.json` no cambia (solo se agregan claves); cero textos fijos; nada de
`style="…"` en páginas. `.avances.yml`, el payload, `/api/ingest`, `/api/admin` (su `message` sigue en español), el aviso
de GitHub y el CLI no cambian. Nunca corras `wrangler deploy` (ni `--dry-run`), `pnpm ci:deploy` ni migraciones remotas.
Los textos en inglés siguen [contracts/glosario.md](contracts/glosario.md); si aparece un término que no está, anótalo en
su sección "Agregados durante la traducción".

---

## Phase 1: Setup

**Purpose**: gobierno, catálogo vacío y la red que protege el español de hoy.

- [X] T001 Enmendar la constitución a 2.2.0 con `/speckit-constitution`, con el texto de research R12 (solo la sección "Stack y restricciones"; ningún principio cambia), en `.specify/memory/constitution.md`; T214 ya está en `docs/contexto/decisiones.md`
- [X] T002 Fijar con `toMatchFileSnapshot` el asunto, el HTML y el texto plano en español de los tres correos (código, invitación, avance con hitos y con bajada), con datos fijos, en `src/lib/server/email/templates-es.snapshot.test.ts` y `src/lib/server/email/__snapshots__/`, **antes de tocar el mecanismo**. Estos archivos no se regeneran en este spec: son la prueba de SC-002 para los correos
- [X] T003 Agregar `en` a `project.inlang/settings.json` (`"locales": ["es", "en"]`, `baseLocale` sigue en `es`) y crear `messages/en.json` (solo `$schema`) y `messages/identicos.json` (`{}`); `pnpm paraglide` compila (con avisos de traducciones faltantes, esperados hasta la fase 7)

---

## Phase 2: Foundational (el mecanismo)

**Purpose**: decidir el idioma en un solo lugar y aplicarlo a pantallas, correos, formatos y textos guardados. Bloquea
todas las historias. Al terminar, la instancia sin valor es idéntica a hoy.

- [X] T004 Crear `src/lib/i18n/locale.ts` con `resolvePortalLocale(raw)` e `instanceLocale()` (lee `PORTAL_LANG` del `env` de `cloudflare:workers`, como `src/lib/server/brand.ts`) y el aviso `portal_lang_invalid` una sola vez por isolate, según [contracts/idioma.md](contracts/idioma.md) ("Interpretación"; data-model.md, `Idioma de la instancia.PORTAL_LANG`). Pruebas en `src/lib/i18n/locale.test.ts`: cada fila de la tabla y el aviso único con muchas llamadas
- [X] T005 Agregar a `src/lib/i18n/locale.ts` `withLocale(locale, fn)` (sobre `getServerAsyncLocalStorage()`, creándola con `overwriteServerAsyncLocalStorage` si no existe, research R4) y `localeForRecipient(persona)` (hoy devuelve `instanceLocale()`). Pruebas en `src/lib/i18n/locale.test.ts`: `getLocale()` dentro y fuera de `withLocale`, anidado y con `await` dentro
- [X] T006 Cambiar la estrategia de Paraglide a `["custom-instance", "baseLocale"]` en `vite.config.ts`, definir `custom-instance` en el servidor al cargar `src/hooks.server.ts` (devuelve `instanceLocale()`) y en el navegador en un `src/hooks.client.ts` nuevo (lee `document.documentElement.lang`; `setLocale` no hace nada), research R3. Pruebas en `src/hooks.server.test.ts` (o el archivo de pruebas de hooks que ya exista): con `PORTAL_LANG=en`, `<html lang="en">` aunque la petición traiga la cookie `PARAGLIDE_LOCALE=es` o `Accept-Language: es`; sin valor y con la cookie `PARAGLIDE_LOCALE=en`, `lang="es"`; ninguna respuesta pone la cookie `PARAGLIDE_LOCALE`
- [X] T007 [P] Reemplazar `INTL_REGION` por el perfil por idioma de [contracts/formatos.md](contracts/formatos.md) en `src/lib/format.ts` (data-model.md, `Perfil regional`), con la coma tras el día de la semana y el eje "mes día" en inglés. Pruebas en `src/lib/format.test.ts`: cada fila de la tabla en los dos idiomas con `withLocale`; las pruebas de hoy en español no cambian
- [X] T008 Armar cada correo dentro de `withLocale(localeForRecipient(destinatario), …)`: código en `src/lib/server/auth/index.ts`, invitación en `src/lib/server/members/invite.ts` y avance en `src/lib/server/notifications/run.ts` (un render por destinatario); el `<html lang="es">` de `src/lib/server/email/templates.ts` pasa a `getLocale()`. Pruebas: los tres correos armados con `en` llevan `lang="en"`; sin valor, las instantáneas de T002 siguen iguales
- [X] T009 [P] Envolver el manejo de `src/routes/api/admin/[...path]/+server.ts` en `withLocale('es', …)` (research R5); prueba con `PORTAL_LANG=en` de que un error de `/api/admin` devuelve el mismo `message` en español que hoy, en el archivo de pruebas de la ruta
- [X] T010 [P] Crear `src/lib/task-text.ts` con `taskText(text)`, que cambia exactamente `EMPTY_TASK_TEXT` de `@avances/core` por `m.task_empty_text()` (clave nueva en `messages/es.json`: "Tarea técnica"), y usarlo en cada lugar que muestra el texto de una tarea (`src/lib/components/report/PartTasks.svelte`, la página de impresión y cualquier otro que encuentres buscando dónde se pinta el texto de las tareas); data-model.md, "Textos guardados que se traducen al mostrarse". Prueba en `src/lib/task-text.test.ts`
- [X] T011 [P] Pasar al catálogo los valores de muestra del `.avances.yml` de ejemplo (`exampleAvancesYaml` en `src/lib/components/admin/github-text.ts`): claves nuevas en `messages/es.json` con el texto de hoy; las claves YAML (`proyecto`, `etapas`, `nombre`, `specs`, `id`, `titulo`) siguen fijas. La prueba existente del ejemplo da la misma salida en español
- [X] T012 Crear `messages/catalog.test.ts` con las reglas 2, 3 y 4 de [contracts/catalogo.md](contracts/catalogo.md) sobre las claves presentes en los dos catálogos, y la mitad de la regla 1 que ya se puede exigir: ninguna clave en `en.json` que no exista en `es.json`. Cada falla nombra la clave y la regla. La otra mitad (toda clave de `es.json` está en `en.json`) se activa en T022

---

## Phase 3: User Story 2 - La instancia de Astel sigue exactamente igual (Priority: P1)

**Goal**: sin `PORTAL_LANG`, todo idéntico a hoy.

**Independent Test**: quickstart §2.

- [X] T013 [US2] Verificar quickstart §1 y §2 sin valor y con `PORTAL_LANG=es`: `pnpm check`, `pnpm test` (instantáneas de T002 intactas), `pnpm lint`, `pnpm test:e2e` en verde sin cambiar ninguna prueba de navegador, y `git diff main -- apps/portal/messages/es.json` con solo líneas agregadas. Anotar los resultados en `docs/handoff/014-idioma-ingles-notas.md` (archivo de notas para el handoff)

**Checkpoint · Pausa 1**: fin del tramo 1. El orquestador revisa el mecanismo (estrategia, `withLocale`, `/api/admin`,
formatos) antes de traducir. El glosario ya está aprobado con el plan.

---

## Phase 4: User Story 1 - Un cliente que habla inglés lee su avance en inglés (Priority: P1)

**Goal**: login, inicio, reporte, historial, impresión, errores y el correo de código, en inglés.

**Independent Test**: con `PORTAL_LANG=en` y el proyecto de ejemplo en inglés, recorrer quickstart §3 pasos 3 y 4 en las
pantallas del cliente.

- [X] T014 [US1] Traducir en `messages/en.json` las claves `page_*`, `login_*`, `logout`, `home_*`, `project_*`, `error_*` y `task_empty_text`, con el glosario
- [X] T015 [US1] Traducir en `messages/en.json` las claves `report_*` (114), con el glosario; las bajadas, fechas movidas y partes que vuelven a desarrollo se dicen igual de claro que en español (principio I)
- [X] T016 [US1] Traducir en `messages/en.json` las claves del correo de código y las compartidas por los correos (`email_otp_*`, `email_footer` y las demás `email_*` que no son de invitación ni de avance)
- [X] T017 [P] [US1] Crear el proyecto de ejemplo con contenido en inglés (etapas, specs, tareas, pendientes, un spec técnico, una fecha movida y una bajada en el historial) en `e2e/fixtures/` y la opción `--idioma en` de `e2e/demo-data.ts`

---

## Phase 5: User Story 3 - El administrador trabaja en inglés (Priority: P1)

**Goal**: `/admin` completo y la invitación, en inglés.

**Independent Test**: quickstart §3 paso 4 en `/admin`: alta guiada, conexión, invitación y cada pestaña.

- [X] T018 [US3] Traducir en `messages/en.json` las claves `admin_onboarding_*`, `admin_home_*`, `admin_notice_*`, `admin_summary_*`, `admin_step_*`, `admin_new_*`, `admin_field_*`, `admin_slug_*`, `admin_when_*`, `admin_sr_*`, `admin_title_*`, `admin_nav_*` y `admin_view_*`
- [X] T019 [US3] Traducir en `messages/en.json` las claves `admin_github_*`, `admin_repo_*`, `admin_token_*`, `admin_keys_*` y `admin_guide_*`, incluidos los valores del `.avances.yml` de ejemplo de T011 (las claves YAML no se traducen)
- [X] T020 [US3] Traducir en `messages/en.json` las demás claves `admin_*` (`admin_error_*`, `admin_settings_*`, `admin_people_*`, `admin_admins_*`, `admin_clients_*`, `admin_project_*`, `admin_notify_*`, `admin_invite_*`, `admin_member_*`, `admin_spec_*`, `admin_rename_*` y las sueltas) y las del correo de invitación (`email_invite_*`)

---

## Phase 6: User Story 4 - Los correos de avance y la baja, en inglés (Priority: P2)

**Goal**: correo de avance, `/baja/*` y `/correos` en inglés, con la misma transparencia.

**Independent Test**: correos de muestra en inglés con hitos y con bajada, y la baja desde el enlace del pie.

- [X] T021 [US4] Traducir en `messages/en.json` las claves `email_progress_*`, `unsubscribe_*`, `prefs_*` y `nav_*`. Prueba en `src/lib/server/email/templates.test.ts`: el correo de avance en inglés con una bajada dice "dropped from … to …" y su causa

---

## Phase 7: User Story 6 - Nadie deja una frase sin traducir (Priority: P2)

**Goal**: la red que impide huecos, hoy y en los specs que vengan.

**Independent Test**: quickstart §1, "prueba de la red".

- [X] T022 [US6] Activar en `messages/catalog.test.ts` la regla 1 completa (toda clave de `es.json` está en `en.json`) y dejar `messages/identicos.json` solo con excepciones justificadas; `pnpm paraglide` ya no avisa de traducciones faltantes
- [X] T023 [US6] Crear `src/lib/i18n/sin-espanol.test.ts` según [contracts/catalogo.md](contracts/catalogo.md) ("Pruebas"): los tres correos y las pantallas con prueba de render, en inglés, sin textos del catálogo español
- [X] T024 [US6] Comprobar que la prueba de claves sin uso de `admin_*` (`src/lib/components/admin/components.test.ts`, T033 de 012) mira también `en.json`, y ajustarla si no

---

## Phase 8: Muestras en inglés (criterio de aprobación)

**Purpose**: lo que revisan el revisor de la traducción y el dueño (FR-020, SC-001, SC-006, SC-007).

- [X] T025 [US1] Generar `.dev.vars.e2e-en` desde `e2e/setup.ts` (el de pruebas más `PORTAL_LANG=en`) y agregar `--idioma en` a `e2e/capturas.ts`: pantallas del cliente, `/admin`, `/baja`, `/correos` y de error, a 360 px y en escritorio, en `e2e/.reports/capturas-en/` con su `index.html`; la captura de `/login` se toma después de hidratar y la prueba falla si la página vuelve al español
- [X] T026 [P] [US4] Agregar `--idioma en` a `e2e/correos-muestra.ts`: código, invitación y avance (con hitos y con bajada) en `e2e/.reports/capturas-en/correos/`
- [X] T027 [US1] Agregar a `e2e/lighthouse.ts` la opción de medir la instancia en inglés (quickstart §5); 100 en accesibilidad en las pantallas medidas y nada cortado a 360 px en las capturas de T025; corregir lo que falle

**Checkpoint · Pausa 2**: fin del tramo 2. El orquestador lanza la revisión independiente de
[contracts/revision.md](contracts/revision.md) (Opus 5.5 · `medium`), que escribe
`specs/014-idioma-ingles/revision-traduccion.md`. El dueño revisa las capturas y los correos de `capturas-en/`.

---

## Phase 9: User Story 5 - Quien instala sabe cómo activarlo (Priority: P2)

**Goal**: documentación para activar el inglés.

**Independent Test**: quickstart §3 siguiendo solo el README.

- [X] T028 [US5] Escribir la sección "Portal language" en `README.md` y "Idioma del portal" en `README.es.md`, con el mismo contenido (FR-021): el valor, cómo cargarlo (en `vars` del `wrangler.jsonc` propio o con `wrangler secret put`, y por qué no en el panel), los idiomas válidos, qué pasa sin valor o con uno inválido, qué no se traduce (contenido del repo, claves de `.avances.yml`, CLI, `/api/*`, mensajes de validación de `.avances.yml`), que la zona horaria sigue siendo la de México, y la invitación a proponer mejoras (FR-017b). Corregir la nota "the portal is in Spanish only for now" / "el portal está solo en español por ahora" en los dos. Agregar el comentario junto a `vars` en `wrangler.jsonc` y `PORTAL_LANG` comentado en `.dev.vars.example` (FR-022)

---

## Phase 10: Polish & cierre

- [X] T029 Aplicar las observaciones de `specs/014-idioma-ingles/revision-traduccion.md`: corregir en `messages/en.json` todas las que bloquean y las de mejora que se acepten; las de mejora que no se acepten, justificadas en `docs/handoff/014-idioma-ingles-notas.md`; regenerar capturas y correos de muestra
- [X] T030 Actualizar la especificación técnica (`docs/contexto/especificacion-tecnica.md` §9: `PORTAL_LANG`; §10: idiomas, estrategia, formatos por idioma, catálogo y la regla de mensajes nuevos en los dos catálogos; §5.2: el `message` de `/api/admin` siempre en español) y `AGENTS.md` (stack: Paraglide con `es` y `en`, un idioma por instancia; todo mensaje nuevo nace en `es.json` y `en.json`)
- [X] T031 Auditar de nuevo los textos fuera del catálogo (research R8) y lo que escriben `events.detail_json`, `project_days.stages_json` y `notification_runs.digest_json` (research R7); cualquier texto para personas que aparezca pasa al catálogo con su prueba, o queda justificado en las notas
- [X] T032 Correr el quickstart completo (§1 a §5), escribir `docs/handoff/014-idioma-ingles.md` desde `docs/handoff/_plantilla.md` (con las notas de `014-idioma-ingles-notas.md`, que se borra, y los límites conocidos: zona horaria fija, mensajes de validación de `.avances.yml` en español) y actualizar `docs/ESTADO.md`

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → Phase 3** (tramo 1). T002 va antes que cualquier cambio a correos o al mecanismo. T004 → T005 → T006 → T008; T007, T009, T010 y T011 solo dependen de T005 y pueden ir en paralelo; T012 después de T010 y T011 (agregan claves).
- **Pausa 1** antes de la fase 4.
- **Phases 4, 5 y 6** dependen del tramo 1 y no entre sí (archivos distintos de claves, mismo `en.json`: si se trabajan en paralelo, en ramas de trabajo que se integran en orden). T017 es independiente de las traducciones.
- **Phase 7** después de 4, 5 y 6 (T022 exige el catálogo completo).
- **Phase 8** después de 7 y de T017.
- **Pausa 2** antes de las fases 9 y 10. T029 necesita `revision-traduccion.md`.
- **Phase 10** al final; T032 es la última tarea.

### Parallel Opportunities

- Fase 2: T007, T009, T010 y T011 (archivos distintos).
- Fase 4: T017 junto con T014 a T016.
- Fase 8: T026 junto con T025.

## Implementation Strategy

- **Tramo 1 (T001 a T013)**: mecanismo sin traducción. Se puede integrar solo: sin `PORTAL_LANG` nada cambia.
- **Tramo 2 (T014 a T027)**: traducción y muestras. El MVP visible es la fase 4 (cliente en inglés); `/admin` y los correos
  de avance completan la instancia.
- **Tramo 3 (T028 a T032)**: documentación, correcciones de la revisión, contrato y handoff. Revisión del código
  (Sonnet 5.5 · `high`) antes del PR.
