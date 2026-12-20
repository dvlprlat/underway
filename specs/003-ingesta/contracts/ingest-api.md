# Contrato: `POST /api/ingest`

Fuente de verdad: `docs/contexto/especificacion-tecnica.md` §5 y §5.1 (con T41 a T45). Aquí, el
orden de las comprobaciones y los ejemplos que usan las pruebas.

## Petición

```
POST /api/ingest
Authorization: Bearer avn_<43 caracteres base64url>
Content-Type: application/json

{ "schemaVersion": 1, "project": "...", "branch": "...", "commit": "...", "baseCommit": "...",
  "sentAt": "...", "full": false, "config": { ... }?, "specs": [ ... ] }
```

`Content-Type` debe ser `application/json`: SvelteKit rechaza con 403 los tipos de formulario de otro
origen (research R5). Esquema completo: `data-model.md` §3.

## Orden de comprobaciones (T45)

Cada paso que falla responde y termina; ninguno escribe en la base.

| # | Comprobación | Respuesta si falla |
|---|---|---|
| 1 | Cabecera `Content-Length` > 1 048 576 (sin leer el cuerpo ni consultar D1) | `413 payload_too_large` |
| 2 | `Authorization` ausente, sin `Bearer`, formato de token inválido, hash no encontrado, token revocado | `401 unauthorized` |
| 3 | `INGEST_RATE_LIMITER.limit({ key: token.id })` → `success: false` | `429 rate_limited` |
| 4 | Leer el cuerpo contando bytes: pasa de 1 048 576 (con `Content-Length` ausente o falso) | `413 payload_too_large` |
| 5 | Cuerpo no es JSON o no cumple `ingestPayloadSchema` (incluidos `schemaVersion ≠ 1` y los límites de abajo) | `400 invalid_payload` con `detail` = lista `{ path, message }` |
| 6 | `payload.project` ≠ slug del proyecto del token | `403 project_mismatch` |
| 7 | Sin `config` en el envío y `projects.config_json` es `NULL` | `400 missing_config` |
| 8 | `config.proyecto` (efectiva) ≠ slug del proyecto del token | `403 project_mismatch` |
| 9 | Algún `specs[].id` no está en la config efectiva | `400 unknown_spec` con `detail: { "specs": ["..."] }` |

Después: cálculo completo y un solo `db.batch()` (data-model §4).

Cualquier excepción no prevista, en las lecturas o en el `batch`, responde `500 internal_error` y no
guarda nada (atomicidad del batch verificada, research R4). `handleIngest` envuelve todo en un
`try/catch`: sin él, SvelteKit respondería un error que no tiene la forma de §5.

Por qué este orden: rechazar por tamaño declarado no cuesta nada; autenticar y limitar antes de leer
el cuerpo evita que alguien sin token haga leer 1 MB al Worker; la lectura con tope cubre a quien
miente en `Content-Length` o no lo manda.

## Límites del payload (T45)

Forman parte de `ingestPayloadSchema` (data-model §3); si no se cumplen, `400 invalid_payload`.

| Campo | Límite |
|---|---|
| `specs` | 0 a 500, ids únicos |
| `specs[].tasks.total` | entero de 0 a 10 000 |
| `specs[].tasks.done` | entero de 0 a `tasks.total` |
| `specs[].items` | si viene: `items.length` = `tasks.total` y los `done: true` = `tasks.done` |
| `items[].text` | 1 a 500 caracteres (el CLI ya recorta con `…`, T44) |
| `items[].phase` | hasta 300 caracteres o `null` (el CLI ya recorta, T44) |

## Métodos distintos de `POST`

`+server.ts` exporta `POST` y un `fallback` que responde `405 method_not_allowed` en JSON con la
cabecera `Allow: POST`. Sin `fallback`, SvelteKit respondería `405` en texto plano, fuera de la forma
de §5 (FR-026).

## Respuestas

Éxito:

```json
{ "snapshotId": "0193...", "updatedSpecs": ["003-carrito"], "events": 2 }
```

`updatedSpecs` = todos los ids del envío, en su orden. `events` = filas de `events` creadas.

Error (todas): `{ "error": "<codigo>", "message": "<texto en español>", "detail": <opcional> }`,
`content-type: application/json`, y las cabeceras de seguridad de 001 (`X-Robots-Tag: noindex`).


## Mensajes (español, fijos en el servidor)

No pasan por Paraglide: los lee el CLI en un log de GitHub Actions, no una persona en el portal, y
`messages/es.json` es para la interfaz. Se centralizan en `#lib/server/ingest/errors.ts`.

| Código | `message` |
|---|---|
| `payload_too_large` | El envío pesa más de 1 MB. |
| `unauthorized` | Token de ingesta ausente, inválido o revocado. |
| `rate_limited` | Demasiados envíos en el último minuto. Intenta de nuevo en un momento. |
| `invalid_payload` | El envío no tiene el formato esperado. (Con `schemaVersion ≠ 1`: "Versión de envío no soportada. Actualiza .github/avances.mjs con la última de templates/avances.mjs.") |
| `project_mismatch` | El token pertenece a otro proyecto. |
| `missing_config` | El portal todavía no tiene la configuración de este proyecto. Corre avances push --all. |
| `unknown_spec` | Hay specs que no están en .avances.yml. |
| `method_not_allowed` | Solo se acepta POST en /api/ingest. |
| `internal_error` | Error interno del portal. Vuelve a intentar el envío. |
