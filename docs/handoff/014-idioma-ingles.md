# Handoff · 014-idioma-ingles

- **Estado:** Terminado (32/32 tareas) y revisado; PR abierto, a la espera del merge del dueño.
- **Rama:** `014-idioma-ingles` · **Merge a main:** pendiente.
- **Agente y nivel:** Claude Code, Sonnet 5.5 · `high` (worker de Orca, tres tramos: T001 a T013, T014 a T027 y T028 a T032; T029 en una tanda aparte). Spec, clarify, plan, glosario y tasks: Claude Code, Opus 5.5 · `high` (orquestación). Revisión independiente de la traducción: Opus 5.5 · `medium` (`specs/014-idioma-ingles/revision-traduccion.md`). Revisión independiente del código: Sonnet 5.5 · `high` (`specs/014-idioma-ingles/revision-codigo.md`), sin hallazgos que bloqueen ni importantes; los 6 menores (R-01 a R-06) atendidos o anotados como límites.
- **Desbloquea:** nada planeado. Un idioma por persona (no incluido) queda preparado en `localeForRecipient()`.

## Qué quedó hecho

El portal puede hablar **inglés de EE. UU. por instancia** con un valor opcional del Worker, `PORTAL_LANG`. Sin él (o con `es`), todo sigue idéntico a hoy: la instancia de Astel no lo define. Rutas relativas a `apps/portal/`.

- **Idioma de la instancia:** `src/lib/i18n/locale.ts` (`resolvePortalLocale`, `instanceLocale`, `localeForRecipient`, `withLocale`). `es`/`en`, sin distinguir mayúsculas ni región; sin valor es `es` sin aviso; un valor inválido es `es` con un `portal_lang_invalid` una vez por isolate. Estrategia de Paraglide `["custom-instance", "baseLocale"]`: en el servidor `src/lib/server/locale-hook.ts` (importado por `hooks.server.ts`), en el navegador `src/hooks.client.ts` (lee el `lang` del documento). Ninguna cookie, dirección ni `Accept-Language` cambia el idioma.
- **Catálogo:** `messages/en.json` con las 595 claves de `es.json` (glosario aprobado en `specs/014-idioma-ingles/contracts/glosario.md`, con los términos agregados y los de la revisión). `messages/catalog.test.ts` + `catalog-rules.ts` (mismas claves, mismas variables, plurales `one`/`other`, nada idéntico sin razón en `messages/identicos.json`), `src/lib/i18n/sin-espanol.test.ts` (en inglés, ni los tres correos ni las pantallas con prueba de render traen español del catálogo; `messages/spanish-fragments.ts` es el detector, que también usa `e2e/capturas.ts`) y la prueba de claves sin uso de `admin_*`, que ahora mira también `en.json`.
- **Correos:** código, invitación y avance se arman dentro de `withLocale(localeForRecipient({ email }), …)`; el `lang` del HTML es el del correo. Instantáneas de los tres en español (`src/lib/server/email/__snapshots__/`), intactas.
- **Formatos:** `src/lib/format.ts` con un perfil por idioma (`es-MX` 24 h; `en-US` 12 h, "December 20, 2026", "2:05 PM", eje "Sep 21"). `taskText()` (`src/lib/task-text.ts`) presenta `EMPTY_TASK_TEXT` con `task_empty_text`. La zona horaria sigue siendo la de México.
- **Fuera del alcance a propósito:** `/api/admin` (`withLocale('es', …)`, su `message` siempre en español), `/api/ingest`, el aviso de GitHub, el CLI y los mensajes de validación de `.avances.yml`.
- **Herramientas en inglés:** `--idioma en` en `e2e/demo-data.ts`, `capturas.ts`, `correos-muestra.ts` y `lighthouse.ts`; `e2e/demo-language.ts` y `fixtures/demo-repo-en/` (contenido de ejemplo en inglés), `e2e/labels.ts`, `e2e/vars-en.ts` (`.dev.vars.e2e-en`, que escribe `e2e/setup.ts`). Script `pnpm --filter @avances/portal capturas:en`.
- **Documentación:** secciones "Portal language" (`README.md`) e "Idioma del portal" (`README.es.md`) con el mismo contenido; comentario junto a `vars` en `wrangler.jsonc` y `PORTAL_LANG` comentado en `.dev.vars.example`; especificación técnica §5.2, §9 y §10 ("Idioma del portal") y `AGENTS.md` (stack).
- **Constitución:** 2.2.0 (T001).

## Cómo probarlo

Desde un clon limpio, con `pnpm install`:

```sh
pnpm check && pnpm lint && pnpm test            # incluye catalog.test.ts y sin-espanol.test.ts
pnpm test:e2e                                    # español, sin cambiar ninguna prueba de navegador
git diff f452a60 -- apps/portal/messages/es.json # solo 4 líneas agregadas (task_empty_text y admin_github_example_*)
```

En inglés (quickstart §3 a §5; nunca dos portales a la vez). `apps/portal/.dev.vars.e2e` se crea como en `.github/workflows/ci.yml` y `e2e/vars-en.ts` genera `.dev.vars.e2e-en`:

```sh
cd apps/portal
npx tsx e2e/vars-en.ts
AVANCES_ENV_FILE=.dev.vars.e2e-en pnpm dev --port 5174 --strictPort    # en otra terminal
pnpm capturas:en                  # apps/portal/e2e/.reports/capturas-en/index.html y .../correos/
pnpm test:a11y --idioma en        # Lighthouse en inglés (100 esperado)
```

Con `PORTAL_LANG=en` en `apps/portal/.dev.vars`: `pnpm demo:local -- --idioma en` y `pnpm dev`. `PORTAL_LANG=EN-us` es inglés sin aviso; `PORTAL_LANG=english` es español y un `portal_lang_invalid`.

Resultados del cierre (2026-12-21):

| Comprobación | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos |
| `pnpm lint` | verde |
| `pnpm test` | core 303, cli 152 y portal 1203 en verde tras la revisión del código (incluidas `catalog.test.ts`, `sin-espanol.test.ts` y las instantáneas de los correos en español) |
| `pnpm test:e2e` | 22/22 en español, sin cambiar ninguna prueba |
| `git diff f452a60 -- apps/portal/messages/es.json` | 4 líneas agregadas, 0 quitadas |
| Quickstart §1 | borrar `prefs_empty` de `en.json` hace fallar `catalog.test.ts` nombrando la clave y la regla 1 (SC-003); restaurado |
| Quickstart §2 | correos de avance de muestra en español generados en `f452a60` y en la rama: los 7 archivos son idénticos |
| Quickstart §3 | `PORTAL_LANG=en` en `.dev.vars`: `<html lang="en">`; `EN-us` es inglés sin aviso; `english` es español y un solo `portal_lang_invalid` aunque haya varias peticiones |
| Quickstart §4 | `pnpm capturas:en`: 46 pantallas a 360 y 1280 px (cliente, `/admin`, `/baja`, `/correos`, errores) sin texto en español del catálogo ni contenido recortado a 360 px; correos de muestra (código, invitación, avance con hitos, con bajada y proyecto terminado) en `apps/portal/e2e/.reports/capturas-en/`. Aprobadas por el dueño (SC-007) |
| Quickstart §5 | Lighthouse en inglés (`pnpm test:a11y --idioma en`): 100 en accesibilidad en las 74 mediciones (móvil y escritorio) |
| Revisión de la traducción | `specs/014-idioma-ingles/revision-traduccion.md`: 2 observaciones que bloqueaban (B1, B2) y 21 de mejora; aplicadas en T029, salvo M19 y M20 (pendientes fuera de 014)

## Decisiones tomadas durante la implementación

- Un idioma por instancia con `PORTAL_LANG` leído del `env` de `cloudflare:workers`; la estrategia no usa cookie ni URL (así un cliente no puede cambiar el idioma de la instancia ni una caché guarda dos versiones).
- Los correos y `/api/admin` usan `withLocale` (la `AsyncLocalStorage` de Paraglide), no un parámetro por función: el idioma del correo es el de la persona que lo recibe (hoy, el de la instancia) y `localeForRecipient()` es el único punto que cambiará con un idioma por persona.
- Inglés de EE. UU. natural, no palabra por palabra: la bajada se dice "dropped", nunca "adjusted"; las fechas movidas, "moved"; lo que vuelve a desarrollo, "is back in progress".
- Sin copiar ninguna decisión a `docs/contexto/decisiones.md`: las de este spec (T200 a T214) ya están en su `spec.md` y `plan.md`.

## Desviaciones del plan o de la especificación técnica

Todas aceptadas por el orquestador (1 a 8 en la Pausa 1; 9 a 17 en la Pausa 2; 18 a 20 al aplicar la revisión). El contrato (`especificacion-tecnica.md` §5.2, §9 y §10, y `AGENTS.md`) ya está actualizado en T030.

1. **El script `paraglide` lleva `--strategy custom-instance baseLocale`** (`apps/portal/package.json`). El compilador
   por línea de comandos, que corren `check` y `test` antes que Vite, no lee `vite.config.ts`: sin la bandera generaba
   el runtime con la estrategia por defecto (con cookie). Las dos configuraciones deben coincidir.
2. **`PORTAL_LANG` agregado a `scripts/local-config.ts`** (`LANGUAGE_NAMES`, dentro de `OPTIONAL_SECRET_NAMES`).
   wrangler descarta de `.dev.vars` toda clave que no esté en `vars` ni en `secrets.required`, así que en local
   `PORTAL_LANG` nunca llegaba al Worker (lo mismo que ya pasaba con `BRAND_*`, T129). Sin esto el quickstart §3 y
   `.dev.vars.e2e-en` (T025) no funcionarían. En producción no hace falta: `wrangler secret put` o `vars` del
   `wrangler.jsonc` propio.
3. **El hook de idioma vive en `src/lib/server/locale-hook.ts`** (con `defineCustomServerStrategy`), y
   `hooks.server.ts` solo lo importa. Es lo que permite probarlo sin el almacén de peticiones de SvelteKit
   (`sequence` lo exige). La estrategia queda definida al cargar `hooks.server.ts`, como pedía T006.
4. **`messages/` entra en Vitest y en `tsconfig`** (`vite.config.ts` y `tsconfig.json`) para que
   `messages/catalog.test.ts` corra en `pnpm test` y lo revise `pnpm check`. Las reglas viven en
   `messages/catalog-rules.ts` (puras, con pruebas con catálogos de juguete).
5. **`.avances.yml` no tenía el spec 014** y `underway validar` (prueba de `packages/cli`) fallaba con
   "Faltan en .avances.yml: 014-idioma-ingles". Agregado a la etapa "Mejoras".
6. **`.prettierignore` ignora `apps/portal/src/lib/server/email/__snapshots__/`**: son la salida exacta de las
   plantillas y prettier los reformateaba.
7. **Pruebas de navegador en local necesitan `apps/portal/.dev.vars.e2e`** (lo genera el CI; en local hay que
   crearlo con los mismos comandos de `.github/workflows/ci.yml`). Está en `.gitignore`.
8. **Nuevas claves de `es.json`** (solo agregadas): `task_empty_text`, `admin_github_example_stage_name`,
   `admin_github_example_spec_id` ("001-nombre-de-la-carpeta", un valor de muestra) y
   `admin_github_example_spec_title`. T014 y T019 los traducen.

9. **`e2e/capturas.ts` no compara contra maquetas en inglés.** Las maquetas aprobadas (011, 012 y 013) están en
   español, así que con `--idioma en` se capturan solo las pantallas del portal, y la comparación es contra el
   catálogo: `assertLanguage` falla si el `lang` del documento no es el pedido o si en lo que se ve aparece algún
   texto del catálogo español de más de 12 caracteres (`messages/spanish-fragments.ts`, el mismo detector de
   `sin-espanol.test.ts`). Con `/login` (captura después de hidratar, con una espera de 1 s) esto detecta un portal que
   al cargar su JavaScript vuelve al español.
10. **`e2e/labels.ts` y `e2e/vars-en.ts`** (nuevos). `labels.ts` lee del catálogo del idioma de la corrida los
    textos que `login.ts` y `capturas.ts` buscan en pantalla (antes eran literales en español); así el español no
    cambia y el inglés usa el mismo código. `vars-en.ts` genera `.dev.vars.e2e-en` (las variables de pruebas más
    `PORTAL_LANG=en`); `e2e/setup.ts` lo escribe al correr, y a mano sirve `pnpm tsx e2e/vars-en.ts`.
11. **El seed compartido (`scripts/seed-local.ts`) no se tradujo**: lo usan las pruebas, que lo esperan en español.
    Con `--idioma en`, `loadDemoData()` renombra después los registros del seed (`Proyecto demo` → "Demo project",
    etc.). Los identificadores (`demo`, `ejemplo`, `aviso-*`) siguen en español: aparecen en direcciones, no son texto.
12. **Contenido de ejemplo en inglés** en `e2e/fixtures/demo-repo-en/` y `demo-repo-antes-en/` (tareas, specs y
    `.avances.yml` en inglés, con las mismas fechas, `tecnico`/`detalle` y pendientes) y `e2e/demo-language.ts`
    (`d()` traduce lo que arma `history-data.ts`/`demo-data.ts`; en inglés falla si falta una entrada, para que nada
    se cuele en español). Las claves de `.avances.yml` (`nombre`, `etapas`, `specs`...) siguen en español.
13. **Nuevas excepciones en `messages/identicos.json`** (todas con razón escrita): textos que son solo variables
    (`page_title`, `report_parts_bar_label`, `report_fact_next_date_value`, `report_stage_meta`,
    `admin_project_tab_title`, `admin_settings_spec_meta`, `email_progress_kicker`), «Error: {title}», rutas y
    flechas de archivos (`admin_guide_file_*`), la línea de YAML `proyecto: {slug}`, `AVANCES_ADMIN_TOKEN` y `--quitar`.
14. **Términos agregados al glosario** (sección "Agregados durante la traducción" de `contracts/glosario.md`):
    la lista está allí para que el revisor la valide.
15. **`admin_admins_cli_command` en inglés** dice `--email <email>` (el marcador); `admin usuario admin` y
    `--quitar` son del CLI, que sigue en español.
16. **Las filas de `formatWhen` en inglés** (T018) y "Technical task" (T014) se agregaron a `format.test.ts` y
    `task-text.test.ts`. `REQUIRE_EVERY_KEY = true` desde T022.
17. **Cobertura de `sin-espanol.test.ts` (T023)**: los tres correos (código, invitación, avance con hitos / con bajada /
    terminado), inicio, login, `/correos`, `/baja`, el reporte (encabezado, resumen, etapas, cambios), el inicio vacío de
    `/admin`, el marco de administración, avisos y confirmaciones. Las pantallas de administración con datos
    (alta, proyecto, repositorio, ajustes) se cubren con las capturas (`assertLanguage`), no con pruebas de render: sus
    datos vienen de la base y armarlos a mano duplicaría las pruebas de integración de 012.

18. **B1 (`/correos` a 360 px).** El párrafo del aviso de baja global lleva `basis-24` (6 rem) además de
    `min-w-0 flex-1`: si no le quedan ~96 px junto al botón, el botón pasa a su propia línea. Se eligió 6 rem y no
    más porque en español el párrafo mide ~101 px junto a «Volver a recibirlos» y el español debía quedar igual; con
    un mínimo mayor el botón en español también bajaría. Efecto en inglés: a 360 px el botón baja y el párrafo ocupa
    todo el ancho. En anchos intermedios en los que el párrafo en inglés quede entre 96 y ~110 px seguiría angosto
    (igual que hoy en español).
19. **Aplicadas** en `en.json`: B2 y M1 a M18 y M21, tal como las propone la revisión (M5 «is complete»; M12 solo el
    título, el botón sigue «Mark as completed»; M13 «full report»). Los términos nuevos están en el glosario.
20. **Pendientes fuera de 014** (no se aplican aquí, FR-002: `es.json` no cambia):
    - **M19 (resuelto en `fix-textos`).** «{done} de {total} tareas» sin plural en español («0 de 1 tareas») en `report_tasks_count`,
      `admin_summary_progress_heading` y `admin_spec_tasks`. En inglés tampoco se aplicó: `total` llega ya
      formateado como texto (`formatCount`), así que un plural en `en.json` necesitaría que los lugares de uso pasen
      el número (`totalCount`, como `email_progress_tasks_count`), lo que cambia las variables de la clave y,
      por la regla 2 del catálogo, también la de `es.json`. Necesita decisión del orquestador.
    - **M20. RESUELTO** (rama `fix-textos`): `es.json` ahora dice «Llave de envío» y «Volver a leer». Texto original: `es.json` citaba textos que ya no existen en pantalla: «Tokens de ingesta»
      (`admin_guide_step_token`) y «Volver a leer todo» (`admin_github_error_limits_background`). El inglés cita los
      que sí se ven. Corregir el español: «Llave de envío» y «Volver a leer».

21. **Búsqueda repetida al cierre** en `apps/portal/src` (cadenas con tildes o `¿ ¡`, texto entre etiquetas de Svelte,
    `aria-label`, `title`, `alt`, `placeholder`, `fail()` y `error()` con texto, palabras como "Hoy" o "Tarea"). No
    apareció ningún texto para personas fuera del catálogo; nada pasó al catálogo y `es.json` no cambió. Lo que sigue
    en español, con su razón:
    - Respuestas para máquinas o para el CLI (FR-012): `ingest/errors.ts`, `github/webhook.ts`, los `detail` de
      `/api/ingest` y de `/api/admin`, y `InviteError` (`INVITE_ERROR_MESSAGES`; se convierte en `AdminError`, cuyo
      mensaje sale del catálogo).
    - Texto de registro, que lee quien opera y no la persona: `console.error`/`console.warn` y los `throw new Error`
      internos (por ejemplo `brand:`, `auth:`, `notifications:`, `portal_lang_invalid`).
    - `error(404, 'Not found')` en las rutas de `/admin`: el mensaje nunca se pinta; `+error.svelte` muestra el texto
      del catálogo según el código (y no revela nada del proyecto).
    - `project-view-fixtures.ts`: datos de prueba, solo lo importan pruebas.
    - Mensajes de validación de `.avances.yml` (core): se guardan en español con un error `config_invalid` de GitHub;
      son los mismos que imprime `underway validar`. El texto que los presenta sí está en el catálogo. Límite conocido.
    - El respaldo `'Underway'` de `+error.svelte` y `brand-defaults.ts`: nombre propio.
22. **Lo que escriben `events.detail_json`, `project_days.stages_json` y `notification_runs.digest_json`** (R7): solo
    datos estructurados (`{ from, to }` de números, estados y fechas; ids, nombres de etapas y partes que vienen del repo;
    conteos). Ninguna frase para personas: las frases se arman al leer, con el catálogo del idioma vigente. La única
    cadena de dominio en español guardada es `EMPTY_TASK_TEXT` ("Tarea técnica") en el texto de las tareas, que
    `taskText()` presenta con `task_empty_text`.

23. **Quickstart (`specs/014-idioma-ingles/quickstart.md`).** Sus comandos de §4 y §5 no existían tal cual (`pnpm capturas -- --idioma en`, `pnpm test:a11y -- --port 5174`): los reales son `pnpm capturas:en` y `pnpm test:a11y --idioma en`, y el portal de §4 se levanta con `.dev.vars.e2e-en`. §3 se probó con un `apps/portal/.dev.vars` temporal (copia de `.dev.vars.e2e-en`, borrado al terminar). La comparación de §2 de los correos de muestra en español contra `f452a60` se hizo con un worktree temporal de esa revisión: los 7 archivos de `correos/` son idénticos. (Ese worktree temporal tocó por error los enlaces de `node_modules`; se rehizo con `pnpm install --frozen-lockfile --offline`, sin cambios en el repo.)

24. **La hidratación de `/login` en inglés no la prueba el CI** (revisión del código, R-04; frente a «Pruebas obligatorias» de `contracts/idioma.md`). `src/hooks.client.test.ts` cubre la estrategia (`getLocale` lee el `lang` del documento y `setLocale` no hace nada), pero que la página siga en inglés tras hidratar solo lo comprueba `pnpm capturas:en` (`assertLanguage`, tras esperar 1 s), que es local y manual; el trabajo de navegador del CI corre solo en español. Tampoco hay prueba de `/_tareas/correos` con `PORTAL_LANG=en` que mire el asunto y el cuerpo (`locale.integration.test.ts` solo mira `lang="en"`). Aceptado como límite.
25. **`/correos` en español a 320 px cambia a mejor** (revisión del código, R-03). El arreglo de B1 agregó `basis-24` al párrafo del aviso de baja global, y esa clase aplica también en español. Medido con el aviso de baja global a 320 px (un solo portal, el mismo código con y sin la clase): antes el párrafo se apretaba a una columna de 61 px y 360 px de alto, con el botón al lado ("No / recibes / correos…" una palabra por línea); ahora el botón baja a su propia línea y el párrafo ocupa 240 px (96 px de alto). A 360 px el diseño es idéntico (párrafo de 101 px, botón al lado, en ambos casos); a 1280 px no cambia. Se deja así. Capturas (ignoradas por git): `apps/portal/e2e/.reports/correos-320/correos-global-320-antes.png` y `…-despues.png`. El HTML sí cambió (una clase), así que lo que se afirmó en T029 como «idéntico byte a byte» son las capturas a 360 y 1280 px, no el HTML.

## Tareas no completadas o justificadas

Ninguna: T001 a T032 marcadas.

## Deuda técnica y riesgos

**Límites conocidos** (no son errores; están en los README y la especificación técnica):

- **Zona horaria fija (México).** Las fechas, el cierre del día de los correos de avance y su envío de las 8:00 siguen `America/Mexico_City` en los dos idiomas. Cambiarla es editar `format.ts`, `calendar.ts` y `triggers.crons`.
- **Mensajes de validación de `.avances.yml` en español** (vienen de core, los mismos que imprime `underway validar`), también los que se guardan en un error `config_invalid` de una conexión de GitHub; y el **CLI** en español.
- **`/api/admin` en español**: su `message` no cambia con `PORTAL_LANG` (es un contrato para el CLI).
- **Plurales de conteo: «0 of 1 tasks»** (revisión del código, R-02; es M19). Con un total de 1, tres claves dicen «{done} of {total} tasks» (`report_tasks_count`, `admin_summary_progress_heading`, `admin_spec_tasks`), y el español dice «0 de 1 tareas». Es una excepción conocida a FR-009 en inglés, y se corrige junto con el español fuera de 014 (ver M19 abajo).
- Lo que mandan los repos (títulos, tareas, pendientes) se muestra tal como se escribió; las claves de `.avances.yml` siguen en español.

**Pendientes fuera de 014** (decididos por el orquestador; FR-002: este spec no cambia ningún texto existente de `es.json`):

- **M19. RESUELTO** (rama `fix-textos`): plural según `totalCount` en `report_tasks_count`, `report_tasks_count_with_pending` (dos selectores: total y pendientes), `admin_summary_progress_heading` y `admin_spec_tasks`, en `es.json` y `en.json`; prueba en `src/lib/i18n/plural-tareas.test.ts`. Texto original: sin plural en "{done} de {total} tareas" (`report_tasks_count`, `admin_summary_progress_heading`, `admin_spec_tasks`): con `total` = 1 dice "0 de 1 tareas" y, en inglés, "0 of 1 tasks". Un plural necesita que los lugares de uso pasen el número (`totalCount`, como `email_progress_tasks_count`), lo que cambia las variables de la clave y, por la regla 2 del catálogo, también `es.json`.
- **M20.** `es.json` cita textos que ya no existen en pantalla: «Tokens de ingesta» (`admin_guide_step_token`) y «Volver a leer todo» (`admin_github_error_limits_background`). Corregir el español a «Llave de envío» y «Volver a leer» (el inglés ya cita los que se ven).

Riesgos: nada impide hoy un texto fijo en un componente nuevo (revisión del código, R-06). `catalog.test.ts` y `sin-espanol.test.ts` solo miran el catálogo y lo que renderizan las pantallas con prueba (correos y pantallas del cliente); las de `/admin` con datos (alta, proyecto, repositorio, ajustes) se cubren con `assertLanguage` en `capturas:en`, que es manual. Un `<p>Guardado</p>` en un componente nuevo de `/admin` pasaría `pnpm test`; la auditoría de T031 no encontró ninguno hoy. Una prueba que recorra `src/**/*.svelte` buscando texto entre etiquetas o letras del español entraría limpia y queda como mejora. Además, una frase nueva en `es.json` sin su par en `en.json` rompe `pnpm test` (es lo que se busca). El detector de español (`messages/spanish-fragments.ts`) solo mira fragmentos de más de 12 caracteres sin variables; una frase corta olvidada no lo dispararía, pero `catalog.test.ts` (regla 4) sí detecta que un texto en inglés es idéntico al español.

## Lo que el siguiente agente necesita saber

- **Todo mensaje nuevo nace en `es.json` y `en.json`** en el mismo commit (con las mismas variables y las ramas `one`/`other` del plural en inglés). No pongas texto para personas fuera del catálogo (T031 lo auditó: nada quedó fuera salvo respuestas para máquinas, registros y las validaciones de `.avances.yml`).
- **La estrategia vive en tres lugares que deben coincidir:** `vite.config.ts`, el script `paraglide` de `apps/portal/package.json` (el compilador por línea de comandos no lee Vite) y `src/lib/server/locale-hook.ts`/`src/hooks.client.ts`.
- **`PORTAL_LANG` en local** pasa por `scripts/local-config.ts` (`LANGUAGE_NAMES`), igual que los `BRAND_*`: wrangler descarta de `.dev.vars` lo que no está en `vars` ni en `secrets.required`.
- En producción **no** se carga solo en el panel de Cloudflare: el siguiente deploy lo reemplaza. `vars` de tu `wrangler.jsonc` o `wrangler secret put`.
- Las pruebas de navegador (español) esperan los datos del seed (`scripts/seed-local.ts`) en español; `loadDemoData()` los renombra solo con `--idioma en` y los vuelve a español en la corrida siguiente.
- Para tomar las muestras en inglés, nunca dos portales a la vez (RAM); `e2e/.reports/` está ignorado por git.
