# Research: Portal en inglés por instancia

Verificado el 2026-12-21 contra lo instalado en este worktree: `@inlang/paraglide-js` 3.5.0 (runtime y servidor
generados en `apps/portal/src/lib/paraglide/`), SvelteKit 3.5, `wrangler.jsonc` con `nodejs_als`, y `Intl` de Node 24
(el mismo ICU de V8 que usa workerd). Las decisiones del clarify son T200 a T204; las de este plan, T205 a T214.

## R1 · Dónde vive el valor del idioma (T205)

**Decision**: el Worker lee `PORTAL_LANG` del `env` de `cloudflare:workers`, como ya hace con `BRAND_*`
(`src/lib/server/platform.ts`, `src/lib/server/brand.ts`). No se agrega a `vars` de `wrangler.jsonc`: ahí solo va un
comentario junto a `vars` que dice qué hace, sus valores y cómo cargarlo. Cada instancia lo carga de una de dos formas:
en `vars` de su propio `wrangler.jsonc` (lo normal para quien despliega su copia del repo) o con
`wrangler secret put PORTAL_LANG`, igual que la marca. En local va en `.dev.vars`; `.dev.vars.example` lo muestra comentado.

**Rationale**: la instancia de Astel no carga nada y sigue en español (FR-002, US2). Si estuviera en `vars` del repo,
todas las copias heredarían el valor de Astel. Un valor cargado a mano en el panel de Cloudflare como variable de texto se
pierde en el siguiente `wrangler deploy`, que reemplaza las variables con las de `wrangler.jsonc`; los secretos no se
pierden (por eso T153 usa secretos para la marca). La documentación lo advierte.

**Alternatives considered**: valor fijo al compilar (`experimentalStaticLocale` de Paraglide): obliga a compilar por
instancia y Workers Builds compila una sola vez. Guardarlo en la base: no es dato del cliente y complica el arranque.

## R2 · Cómo se interpreta el valor (T202)

**Decision**: una función pura `resolvePortalLocale(raw: unknown): { locale: 'es' | 'en'; invalid: string | null }` en
`apps/portal/src/lib/i18n/locale.ts`. Recorta espacios, pasa a minúsculas, toma lo anterior a `-` o `_` (`en-US` → `en`,
`es_MX` → `es`) y lo compara con los idiomas del catálogo. Sin valor o vacío → `es`, sin aviso. Otro valor → `es` y
`invalid` con el valor recibido (recortado a 40 caracteres). El aviso al registro sale una vez por isolate (una variable del
módulo), no en cada petición: `portal_lang_invalid` con el valor y los válidos.

**Rationale**: FR-004. Perdona lo obvio sin adivinar (`english` no es `en`). El portal nunca deja de responder por este
valor.

**Alternatives considered**: fallar al arrancar (rechazado en clarify); avisar en cada petición (llena los registros).

## R3 · Un solo lugar decide el idioma (FR-003, T206)

**Decision**: la estrategia de Paraglide pasa de `["cookie", "globalVariable", "baseLocale"]` (la que trae por defecto,
verificada en `runtime.js`) a `["custom-instance", "baseLocale"]`, configurada en `paraglideVitePlugin` de
`vite.config.ts`. `custom-instance` se define:

- en el servidor (`defineCustomServerStrategy`, al cargar `hooks.server.ts`): devuelve el idioma de la instancia (R2). La
  firma recibe la `Request`, así que una preferencia por persona futura se resuelve aquí mismo (leyendo la sesión o una
  cookie firmada) sin tocar pantallas ni correos;
- en el navegador (`defineCustomClientStrategy`, en un `src/hooks.client.ts` nuevo): lee `document.documentElement.lang`,
  que el servidor ya escribió con `%paraglide.lang%`, y su `setLocale` no hace nada.

El módulo `#lib/i18n/locale.ts` exporta también `localeForRecipient(recipient)`, que hoy devuelve el idioma de la
instancia y es el único punto que decidiría el idioma de un correo por persona (R4).

**Rationale**: con dos idiomas, la estrategia `cookie` dejaría que cualquiera cambiara el idioma poniendo la cookie
`PARAGLIDE_LOCALE`; el spec dice que el idioma es de la instancia. Las páginas que se hidratan (`/login`, `/` y las de
error; las demás tienen `csr = false`) necesitan el mismo idioma en el navegador que en el servidor, si no, al hidratar
los textos volverían al español. Leer `lang` del documento no necesita más datos ni JavaScript nuevo en las páginas sin
hidratación.

**Alternatives considered**: estrategia `url` (`/en/...`): cambia todas las direcciones y los enlaces de los correos ya
enviados, y es la base del idioma por persona, no por instancia. `globalVariable` con `overwriteGetLocale`: es global al
isolate, sirve por instancia pero no deja lugar al idioma por persona.

## R4 · Correos fuera de la página (T207)

**Decision**: un ayudante `withLocale(locale, fn)` en `#lib/i18n/locale.ts` que corre `fn` dentro de la
`AsyncLocalStorage` de Paraglide (`getServerAsyncLocalStorage()`, creándola con `overwriteServerAsyncLocalStorage` si
aún no existe, como hace `paraglideMiddleware`). Cada correo se arma dentro de
`withLocale(localeForRecipient(destinatario), …)`: código de acceso (`auth/index.ts`), invitación (`members/invite.ts`) y
avance (`notifications/run.ts`). El `<html lang="es">` fijo de `email/templates.ts:92` pasa a `getLocale()`.

**Rationale**: verificado en `runtime.js`: fuera del middleware, el servidor no consulta las estrategias personalizadas y
`getLocale()` cae en `baseLocale` (`es`). Hoy todos los correos se arman dentro de una petición (el cron entra por
`POST /_tareas/correos`, que pasa por `hooks.server.ts`), así que heredarían el idioma; pero el envío del código corre en
`waitUntil` y el idioma por persona necesitará cambiarlo por destinatario. Envolverlos ahora hace explícito el idioma de
cada correo y lo prueba.

**Alternatives considered**: pasar `{ locale }` a cada `m.*()` de las plantillas: son decenas de llamadas y es fácil
olvidar una.

## R5 · `/api/admin` sigue en español (T208)

**Decision**: el `message` de las respuestas de error de `/api/admin` (`admin/api.ts:215`, sale de Paraglide con
`adminErrorMessage`) se arma siempre con `es`, envolviendo el manejo de la ruta en `withLocale('es', …)`. Los correos que
mande `/api/admin` (una invitación) sí usan el idioma del destinatario (R4), porque los lee una persona.

**Rationale**: FR-012. Sin esto, `/api/admin` cambiaría de idioma en una instancia en inglés, porque sus textos ya salen
del catálogo (§5.2 de la especificación técnica). `/api/ingest` y el aviso de GitHub tienen sus textos fijos en el código y
no cambian.

## R6 · Fechas y números (T201, T209)

**Decision**: `format.ts` pasa de una región por idioma a un perfil por idioma: `es` → `es-MX` con `hourCycle: 'h23'`;
`en` → `en-US` con `hourCycle: 'h12'`. La zona sigue fija en `America/Mexico_City` (`calendar.ts`). Ejemplos verificados
con `Intl` en Node 24, el 15 de diciembre de 2026 a las 20:05 UTC:

| Formato | `es-MX` | `en-US` |
|---|---|---|
| `dateStyle: 'long'` | 15 de diciembre de 2026 | December 15, 2026 |
| `month: 'short', day: 'numeric'` | 15 dic | Dec 15 |
| `weekday: 'long', month: 'long', day: 'numeric'` | martes, 15 de diciembre | Tuesday, December 15 |
| hora | 14:05 | 2:05 PM |
| `month: 'long', year: 'numeric'` | diciembre de 2026 | December 2026 |
| `NumberFormat` | 10,000 | 10,000 |

Los ajustes que hoy hace `format.ts` sobre la salida en español (puntos, mayúsculas) se aplican solo a `es`. El signo de
porcentaje lo ponen los mensajes: "72 %" en español y "72%" en inglés.

**Rationale**: FR-007. El contrato completo, función por función, está en [contracts/formatos.md](contracts/formatos.md).

## R7 · "Tarea técnica" ya guardada (T210)

**Decision**: la ingesta sigue guardando `EMPTY_TASK_TEXT` (`'Tarea técnica'`, `packages/core/src/clean.ts`) como hoy. Al
mostrar el texto de una tarea, el portal usa un ayudante `taskText(text)` que cambia exactamente ese valor por
`m.task_empty_text()`. Según el esquema (`db/schema.ts`), es el único texto del portal que llega a la base: las demás columnas
guardan códigos (`status`, `type`, `last_error_code`), fechas, contenido del repo o JSON con datos. La tarea de auditoría
lo confirma leyendo qué escriben `events.detail_json`, `project_days.stages_json` y `notification_runs.digest_json`.

**Rationale**: FR-010 sin migración ni cambio en core, el CLI o el payload. Cubre también lo ya guardado.

**Alternatives considered**: guardar una marca vacía y traducir siempre: cambia core, el CLI y el contrato de la ingesta.

**Límite aceptado**: si alguien escribe literalmente "Tarea técnica" como texto de una tarea, en inglés se verá
"Technical task". Es el mismo significado.

## R8 · Textos fuera del catálogo (FR-011, T212)

Revisado con búsqueda en `apps/portal/src`:

- `INVITE_ERROR_MESSAGES` (`members/invite.ts:53`): no llega a pantalla; `InviteError` se convierte en `AdminError`, cuyo
  mensaje sale del catálogo. Se queda (es texto de registro).
- Errores de `/api/ingest` (`ingest/errors.ts`), aviso de GitHub (`github/webhook.ts`), detalles de `/api/admin`: son
  respuestas para máquinas o para el CLI (FR-012). Se quedan.
- El `.avances.yml` de ejemplo de `/admin` (`github-text.ts`, `exampleAvancesYaml`): sus **claves** se quedan; sus
  **valores** de muestra ("Primera etapa", "Lo que leerá tu cliente") pasan al catálogo.
- La lista que acompaña un error `config_invalid` de la conexión con GitHub guarda los mensajes de validación de
  `.avances.yml` que arma core (`issues.ts`, `yaml.ts`), los mismos que imprime `underway validar`. **Se quedan en
  español** (son mensajes del CLI, FR-012); el texto que los presenta sí se traduce. Límite documentado en el README y el
  handoff.
- Respaldo `'Underway'` de los `+error.svelte` y `brand-defaults.ts`: es un nombre propio.

El implementador repite esta búsqueda al cerrar (tarea de auditoría), por si un spec posterior agregó textos.

## R9 · Comprobar el catálogo (FR-018, FR-019, T211)

**Decision**: dos pruebas de Vitest en `apps/portal`:

1. `messages/catalog.test.ts` compara `es.json` y `en.json`: mismas claves; mismas variables (`{name}` en textos simples;
   `declarations` de entrada en los mensajes con plural); en mensajes con `match`, las ramas que cada idioma necesita
   (`one` y `other` en los dos); y ningún texto en inglés idéntico al español salvo los de una lista de excepciones con su
   razón (`messages/identicos.json`, por ejemplo `page_title`, que solo tiene variables). Cada falla nombra la clave.
2. `src/lib/i18n/sin-espanol.test.ts` arma en inglés, con `withLocale('en')`, los tres correos y las pantallas principales
   que ya tienen pruebas de render, y comprueba que su texto no contiene ningún mensaje del catálogo español de más de 12
   caracteres que sea distinto de su versión en inglés.

**Rationale**: verificado en una compilación de prueba: si a `en.json` le falta una clave, Paraglide compila sin error y
usa el texto en español (solo imprime "590 missing translations"). Sin estas pruebas, un hueco llegaría al cliente sin que
nadie lo note.

## R10 · Capturas y correos de muestra en inglés (FR-020, SC-007, T213)

**Decision**: `e2e/capturas.ts` y `e2e/correos-muestra.ts` aceptan `--idioma en`. Con él, esperan un portal levantado
con `PORTAL_LANG=en` (un archivo `.dev.vars.e2e-en` generado por `e2e/setup.ts`, igual al de pruebas más esa línea),
cargan un proyecto de ejemplo con contenido en inglés (etapas, specs, tareas y pendientes) y dejan los PNG y los correos
en `e2e/.reports/capturas-en/` con un `index.html` para recorrerlos. Lighthouse (`pnpm test:a11y`) corre también contra
esa instancia. Las pruebas de navegador de CI siguen en español.

**Rationale**: las capturas son el criterio de aprobación del dueño (SC-007) y lo que lee el revisor de la traducción
(R11). Correr la suite de navegador dos veces en CI no aporta más que la prueba R9.2 y cuesta memoria (14 GB en local).

## R11 · Glosario y revisión de la traducción (T204)

**Decision**: el glosario está en [contracts/glosario.md](contracts/glosario.md) y lo aprueba el dueño junto con este
plan. La revisión independiente sigue [contracts/revision.md](contracts/revision.md): la hace un agente que no tradujo,
sobre `en.json` completo, los correos y las capturas de R10, y deja sus observaciones en
`specs/014-idioma-ingles/revision-traduccion.md`.

## R12 · Constitución (T214)

**Decision**: enmienda MINOR a 2.2.0 con `/speckit-constitution`: en "Stack y restricciones", "Paraglide (solo `es` en la
v1, …)" pasa a "Paraglide con `es` (base) y `en`, un idioma por instancia (`PORTAL_LANG`), cero textos fijos en
componentes"; y "lo que escribe o ve una persona, en español" pasa a "lo que escribe una persona en `.avances.yml` y lo que
leen el CLI y las API, en español; lo que ve una persona en el portal y sus correos, en el idioma de la instancia
(español por defecto)". Ningún principio cambia.

## R13 · Agente propuesto

Nivel **Medio-alto**: la parte técnica es corta (R2 a R7), pero son unos 590 textos que deben leerse naturales y respetar
la transparencia. Propuesta (la decide el dueño): implementación con Claude Code, Sonnet 5.5 · `high` (o Antigravity en
razonamiento alto, W4); revisión de la traducción con Opus 5.5 · `medium`, un modelo distinto del que tradujo; revisión
del código, Sonnet 5.5 · `high` (W3).
