# Contrato · `POST /api/github/webhook`

Ruta: `apps/portal/src/routes/api/github/webhook/+server.ts` (`POST` y `fallback`). Lógica en
`apps/portal/src/lib/server/github/webhook.ts` (`handleGithubWebhook(deps)`), sin importar
`cloudflare:workers`: las dependencias (`db`, `config` de la App, `fetch`, `waitUntil`, `now`) llegan
como parámetro (mismo patrón que `handleIngest`).

`hooks`: `isTokenRoute` reconoce la ruta exacta `^/api/github/webhook$`, no el prefijo (no hay sesión). Cabeceras de seguridad de siempre
(`X-Robots-Tag: noindex` incluida). Respuestas en JSON `{ "error", "message", "detail"? }` como §5.

## Orden de comprobaciones (T107)

| Paso | Condición | Respuesta | Escribe |
|---|---|---|---|
| 1 | App sin configurar (falta alguna pieza de R6) | `404 not_found` | nada |
| 2 | `Content-Length` > 26 214 400 (25 MB) | `413 payload_too_large` | nada |
| 3 | Falta `X-GitHub-Event`, `X-GitHub-Delivery` o `X-Hub-Signature-256` | `400 bad_request` | nada |
| 4 | Cuerpo leído > 25 MB (cuenta bytes; no confía en `Content-Length`) | `413 payload_too_large` | nada |
| 5 | `X-Hub-Signature-256` no es `sha256=<64 hex>` o el HMAC-SHA256 del cuerpo crudo con `GITHUB_WEBHOOK_SECRET` no coincide (`crypto.subtle.verify`) | `401 invalid_signature` | nada |
| 6 | Cuerpo no es JSON o no cumple el esquema zod del evento | `400 invalid_payload` | nada |
| 7 | `delivery_id` ya registrado | `200 {"duplicate": true}` | nada |
| 8 | Evento | ver abajo | ver abajo |

Cualquier excepción no prevista antes de responder → `500 internal_error`; si ya se registró la
entrega, se borra.

Métodos distintos de `POST` → `405 method_not_allowed` con `Allow: POST`.

## Eventos

| `X-GitHub-Event` | Respuesta | Trabajo |
|---|---|---|
| `ping` | `200 {"ok": true}` | registra la entrega |
| `installation` | `200 {"ok": true}` | tabla de R10, antes de responder |
| `installation_repositories` | `200 {"ok": true}` | tabla de R10, antes de responder; tras `added` sin acceso a todos los repos, relee la lista en `waitUntil` (T133) |
| `push` | `202 {"accepted": true}` | en `waitUntil`: si el repo (`repository.id`) tiene conexión `active`, lectura de R4; si no, nada. La respuesta es la misma en los dos casos (FR-013). |
| otro | `200 {"ignored": true}` | registra la entrega |

Campos que se leen del push (esquema zod, `passthrough` para lo demás): `ref`, `before`, `after`,
`created`, `deleted`, `forced`, `repository.id`, `repository.full_name`, `repository.owner.id`, `installation.id`.
Del evento `installation`: `action`, `installation.id`, `installation.account.id`,
`installation.account.login`, `installation.account.type`, `repositories[].id`, `repositories[].full_name`. De
`installation_repositories`: `action`, `installation.id`, `installation.account.*`, `repositories_added[]`,
`repositories_removed[]` (`id`, `full_name`).

## Lectura de un push (en `waitUntil`)

1. Buscar la conexión por `repo_id`; si no está o es `no_access`, terminar.
2. Ignorar si `ref` no es `refs/heads/*` o `deleted: true`. Si `repository.owner.id` no es `owner_id`,
   la conexión pasa a `no_access` con `owner_changed` y termina (T123).
3. Actualizar `repo_full_name` e `installation_id` con los del aviso (ya firmado). Mirar
   `read_started_at` (T120):
   - de hace **más de 45 s**: la lectura anterior cuenta como `timeout`
     (`last_error_code = 'timeout'`, `last_error_at`, `needs_full_read = true`);
   - vacío o más reciente: no se toca `needs_full_read` ni `last_error_*`.
   Después, `last_attempt_at = read_started_at = ahora`. **Empezar a leer no pone `needs_full_read`.**
4. Si `needs_full_read` es true (por una falla, un `timeout` detectado en el paso 3 o una
   reactivación): lectura completa de la rama principal y guardado; si falla, se registra y termina; si
   va bien, se sigue con el push. Si es false: directo a la lectura incremental. Si el árbol pasa de
   150 specs, la completa no corre aquí: `limits_exceeded`, queda pendiente y termina (T125).
5. Elegir la base (R4) y comparar árboles; si nada cambió, terminar sin guardar (borrando la marca).
   Si cambió, bajar el `.avances.yml` del commit `after` (T121) y los `tasks.md` de los specs
   cambiados, con a lo más 6 peticiones a la vez.
6. Armar el `IngestPayload` y guardarlo con `applyIngest` (origen `github`).
7. Fin (R11): éxito → `last_read_*`, borra `read_started_at` si sigue siendo la suya, y
   `needs_full_read` / `last_error_*` solo según R11. Falla → `last_error_*`,
   `needs_full_read = true`, borra la marca y la fila de la entrega (R8).

Riesgo aceptado (T126): un reenvío manual desde GitHub de un aviso viejo, hecho después de una lectura
más nueva, guarda el estado viejo; la siguiente lectura lo corrige.
