# Contrato · `/api/admin/*`

Precisa §5.2 de `docs/contexto/especificacion-tecnica.md` (decisiones T60 a T64, research R2, R3, R12).
Implementación: `apps/portal/src/routes/api/admin/[...path]/+server.ts` (solo `fallback`) →
`handleAdminRequest(deps, request)` de `#lib/server/admin/api.ts`.

## Reglas comunes

- **Auth** (T60): `Authorization: Bearer <ADMIN_TOKEN>`. Comparación en tiempo constante sobre SHA-256
  (R4). `ADMIN_TOKEN` ausente o vacío en el Worker → nada pasa. La sesión del navegador no se lee
  (`isTokenRoute`, acuerdo A4).
- **Orden** (cada paso que falla responde y termina; ninguno escribe):
  1. Llave inválida o ausente → `404 not_found` (mismo cuerpo que una ruta que no existe).
  2. Ruta desconocida → `404 not_found`. Ruta conocida con otro método → `405 method_not_allowed` con
     `Allow`.
  3. Cuerpo de más de 16 KiB (por `Content-Length` o por bytes leídos) → `413 payload_too_large`.
  4. Cuerpo que no es JSON o fuera del esquema de core → `400 invalid_body` con `detail` = lista de
     `{ path, message }` (`formatIssues`). En rutas sin datos se acepta cuerpo vacío o `{}`; otro
     contenido es `400 invalid_body`.
  5. El servicio: `*_not_found`, `*_exists`, `invalid_email` o éxito.
  6. Excepción no prevista → `500 internal_error` (registro con `describeError`, correo enmascarado).
- **Formato**: JSON (`application/json; charset=utf-8`), errores `{ error, message, detail? }` con
  `message` desde Paraglide (`admin_error_<código>`). Fechas en ISO 8601 UTC. Toda respuesta lleva las
  cabeceras de §11 (`handleSecurityHeaders`).
- **Clientes**: el CLI manda `content-type: application/json` y un cuerpo JSON en todo método que no
  sea `GET` (R2: sin eso, SvelteKit responde `403` en producción antes de llegar aquí).
- **Segmentos de ruta**: se decodifican con `decodeURIComponent`; un segmento mal codificado → `404
  not_found`.

## Rutas

| Método y ruta | Cuerpo | Éxito | Errores propios |
|---|---|---|---|
| `GET /api/admin/clients` | | `200 { clients: AdminClient[] }` | |
| `POST /api/admin/clients` | `{ slug, name }` | `201 { client }` | `409 client_exists` |
| `PATCH /api/admin/clients/:slug` | `{ name }` | `200 { client, previousName, changed }` | `404 client_not_found` |
| `POST /api/admin/projects` | `{ clientSlug, slug, name }` | `201 { project }` | `404 client_not_found`, `409 project_exists` |
| `PATCH /api/admin/projects/:slug` | `{ status?, name? }` (al menos uno) | `200 { project, previousName, changed: { status, name } }` | `404 project_not_found` |
| `GET /api/admin/projects/:slug/members` | | `200 { members: AdminMember[] }` | `404 project_not_found` |
| `POST /api/admin/projects/:slug/members` | `{ email }` | `200 { email, userCreated, membershipCreated, notified }` (`201` si la membresía es nueva) | `404 project_not_found`, `400 invalid_email` |
| `DELETE /api/admin/projects/:slug/members/:email` | `{}` | `204` | `404 project_not_found`, `404 member_not_found`, `400 invalid_email` |
| `GET /api/admin/projects/:slug/tokens` | | `200 { tokens: AdminToken[] }` | `404 project_not_found` |
| `POST /api/admin/projects/:slug/tokens` | `{}` | `201 { id, token, prefix, createdAt, otherActive }` | `404 project_not_found` |
| `DELETE /api/admin/tokens/:id` | `{}` | `200 { token: AdminToken, changed }` | `404 token_not_found` |
| `POST /api/admin/projects/:slug/specs/:specId/reset` | `{}` | `204` | `404 project_not_found`, `404 spec_state_not_found` |
| `PUT /api/admin/admins/:email` | `{}` | `200 { user: AdminUser, userCreated, changed }` | `400 invalid_email` |
| `DELETE /api/admin/admins/:email` | `{}` | `200 { user: AdminUser, changed }` | `404 user_not_found`, `400 invalid_email` |

`status` en la API es `active` o `finished` (inglés, contrato interno); el CLI traduce.

## Códigos de error

| Código | HTTP | Mensaje (es, Paraglide) |
|---|---|---|
| `not_found` | 404 | No encontrado. Revisa `AVANCES_ADMIN_TOKEN` y `AVANCES_URL`. |
| `method_not_allowed` | 405 | Esa operación no acepta este método. |
| `payload_too_large` | 413 | La petición pesa demasiado. |
| `invalid_body` | 400 | Los datos enviados no son válidos. (+ `detail`) |
| `invalid_email` | 400 | El correo no tiene un formato válido. |
| `client_exists` | 409 | Ya existe un cliente con ese identificador. |
| `project_exists` | 409 | Ya existe un proyecto con ese identificador. |
| `client_not_found` | 404 | El cliente no existe. |
| `project_not_found` | 404 | El proyecto no existe. |
| `member_not_found` | 404 | Esa persona no es miembro del proyecto. |
| `user_not_found` | 404 | No hay ninguna cuenta con ese correo. |
| `token_not_found` | 404 | No hay ningún token con ese identificador. |
| `spec_state_not_found` | 404 | No había avance guardado para ese spec en ese proyecto. |
| `internal_error` | 500 | Error interno del portal. Vuelve a intentarlo. |

Los textos exactos los fija la implementación en `messages/es.json`; el código y el HTTP son contrato.
El mensaje de `not_found` no puede depender de la causa (llave o ruta): es el mismo texto siempre.
