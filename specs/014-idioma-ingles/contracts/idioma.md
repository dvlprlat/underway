# Contrato: el idioma de la instancia

## Valor de configuración

| | |
|---|---|
| Nombre | `PORTAL_LANG` |
| Dónde | `env` del Worker: `vars` del `wrangler.jsonc` de cada instancia, o `wrangler secret put PORTAL_LANG`. En local, `.dev.vars` |
| No secreto | Puede ir en el repo de la instancia. No va en el `wrangler.jsonc` de este repo: ahí solo un comentario |
| Sin valor o vacío | `es`, sin aviso |

Interpretación (`resolvePortalLocale`, `apps/portal/src/lib/i18n/locale.ts`):

| Valor recibido | Idioma | Aviso en registros |
|---|---|---|
| sin valor, `""`, `"  "` | `es` | no |
| `es`, `ES`, `es-MX`, `es_MX`, ` es ` | `es` | no |
| `en`, `EN`, `en-US`, `en-GB`, `en_US` | `en` | no |
| `english`, `ingles`, `fr`, `pt-BR`, `e`, `1` | `es` | sí, una vez por isolate |

Aviso: `console.warn` con el código `portal_lang_invalid`, el valor recibido (recortado a 40 caracteres) y la lista de
valores válidos. Nunca lanza ni cambia la respuesta.

## Quién decide el idioma

Un solo módulo, `#lib/i18n/locale.ts`:

| Función | Hoy | Con idioma por persona (futuro, no en este spec) |
|---|---|---|
| `instanceLocale()` | `resolvePortalLocale(env.PORTAL_LANG).locale` | igual |
| Estrategia de Paraglide `custom-instance` en el servidor | `instanceLocale()` | preferencia de la sesión, si hay; si no, `instanceLocale()` |
| Estrategia `custom-instance` en el navegador | `document.documentElement.lang` | igual (el servidor ya decidió) |
| `localeForRecipient(persona)` | `instanceLocale()` | preferencia guardada de la persona, si hay; si no, `instanceLocale()` |
| `withLocale(locale, fn)` | corre `fn` con ese idioma (AsyncLocalStorage de Paraglide) | igual |

Estrategia configurada en `paraglideVitePlugin`: `["custom-instance", "baseLocale"]`. Ninguna cookie, URL ni cabecera
`Accept-Language` cambia el idioma.

## Dónde se aplica

| Superficie | Idioma |
|---|---|
| Páginas (`lang` del HTML, `<title>`, textos), incluidas las de error, `/baja/*` y `/correos` | instancia |
| Correo de código de acceso | `localeForRecipient` |
| Correo de invitación (desde `/admin` o desde `/api/admin`) | `localeForRecipient` |
| Correo de avance | `localeForRecipient`, uno por destinatario |
| `lang` del HTML de cada correo | el del correo |
| `message` de `/api/admin` | siempre `es` (`withLocale('es')`) |
| `/api/ingest`, `/api/github/webhook`, CLI | sin cambio (textos fijos en español) |
| Mensajes de validación de `.avances.yml` guardados en una conexión de GitHub | español (vienen de core, como en el CLI); el texto que los presenta, en el idioma de la instancia |

## Pruebas obligatorias

- Cada fila de la tabla de interpretación.
- El aviso sale una sola vez aunque haya muchas peticiones.
- Con `PORTAL_LANG=en`: `<html lang="en">`; una petición con la cookie `PARAGLIDE_LOCALE=es` o con
  `Accept-Language: es` sigue en inglés. Con el valor sin poner y la cookie `PARAGLIDE_LOCALE=en`, sigue en español.
- `/login` en inglés hidrata sin volver al español (prueba de render del cliente o de navegador).
- Los tres correos, armados en inglés, llevan `lang="en"`, asunto, HTML y texto plano en inglés; armados sin valor, son
  idénticos a los de hoy.
- `/api/admin` con `PORTAL_LANG=en` responde el mismo `message` en español que hoy.
