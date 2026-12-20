# Data model · 005-admin

005 no agrega tablas, columnas ni migraciones: usa las de §6 (spec 001) tal como están. Este archivo
dice qué lee y qué escribe cada operación, con qué reglas, y las formas de datos compartidas por el
portal y el CLI (`packages/core/src/admin.ts`, research R6).

## Tablas que toca

| Tabla | Lee | Escribe | Operaciones |
|---|---|---|---|
| `clients` | sí | `INSERT`, `UPDATE name` | crear, renombrar, listar |
| `projects` | sí | `INSERT`, `UPDATE name`, `UPDATE status, closed_at` | crear, renombrar, estado, listar |
| `user` | sí | `INSERT` (vía `inviteMember` o alta de admin), `UPDATE is_admin` | invitar, admins, miembros |
| `project_members` | sí | `INSERT` (vía `inviteMember`), `DELETE` | invitar, quitar, miembros |
| `ingest_tokens` | sí | `INSERT`, `UPDATE revoked_at` | crear, revocar, listar |
| `spec_states` | — | `DELETE` | reiniciar spec |
| `snapshots`, `events`, `session`, `account`, `verification`, `rate_limit` | — | — | no se tocan |

`projects.config_json` y `config_received_at` nunca se escriben desde aquí (nota del handoff de 003:
si alguien los escribe, que sea la salida de `avancesConfigSchema`).

## Reglas de validación (core)

| Dato | Esquema | Regla |
|---|---|---|
| Slug de cliente | `clientSlugSchema` (= `projectSlugSchema`) | `^[a-z0-9]+(-[a-z0-9]+)*$`, 1 a 64 |
| Slug de proyecto | `projectSlugSchema` | igual; es el `proyecto:` de `.avances.yml` |
| Nombre (cliente o proyecto) | `displayNameSchema` | se recortan los espacios al borde; 1 a 120 caracteres (`string.length`); sin saltos de línea |
| Correo | `normalizeEmail` + `emailSchema` | sin espacios al borde, minúsculas, máx. 254 |
| Estado (API) | `PROJECT_STATUS_VALUES` | `active` \| `finished`; el CLI traduce `activo` \| `terminado` |
| Id de spec | `specIdSchema` | el de `.avances.yml` (`SPEC_ID_PATTERN`: letras, números, `.`, `_` y `-`) |
| Id de token | texto | 1 a 64 caracteres; no se valida formato (UUID v7 de `newId()`) |

Un slug o id de spec con formato inválido en la ruta se trata como inexistente (`*_not_found`), igual
que `requireProjectMember` e `inviteMember` (002). Un correo inválido en la ruta o en el cuerpo es
`400 invalid_email`.

## Operaciones y sus escrituras

Todas reciben `{ db, now }` (y `sendEmail`, `origin` las que invitan). `now` es inyectable para las
pruebas. Patrón de escritura: research R7.

### Clientes

- **`listClients(db)`** → `AdminClient[]` ordenados por `name` (y `slug` para desempatar), cada uno con
  sus proyectos (`AdminProjectSummary[]`, ordenados por `name`) y el número de miembros por proyecto.
  Un cliente sin proyectos aparece con `projects: []`.
- **`createClient(db, { slug, name })`** → `INSERT clients (id = newId(), slug, name, created_at = now)
  ON CONFLICT(slug) DO NOTHING RETURNING`. Vacío → `AdminError('client_exists')`.
- **`renameClient(db, slug, name)`** → `UPDATE clients SET name WHERE slug = ? AND name <> ?
  RETURNING`. Vacío: si el cliente existe → `{ changed: false }`; si no → `client_not_found`. Devuelve
  también `previousName`.

### Proyectos

- **`createProject(db, { clientSlug, slug, name })`** → busca el cliente (`client_not_found`); `INSERT
  projects (id, client_id, slug, name, status = 'active', closed_at = NULL, config_json = NULL,
  config_received_at = NULL, created_at = now) ON CONFLICT(slug) DO NOTHING RETURNING`. Vacío →
  `project_exists`.
- **`updateProject(db, slug, { status?, name? }, now)`** → al menos uno (lo exige el esquema). Una sola
  lectura del proyecto (`project_not_found`) y un `UPDATE` con solo los campos que cambian:

  | Estado actual → pedido | Escribe | `changed.status` |
  |---|---|---|
  | `active` → `finished` | `status = 'finished'`, `closed_at = now` | `true` |
  | `finished` → `active` | `status = 'active'`, `closed_at = NULL` | `true` |
  | igual al actual | nada (conserva `closed_at`) | `false` |

  Mismo efecto que la config del repo (T41): gana el último cambio. Nombre igual al actual →
  `changed.name = false`. Si nada cambia, no se escribe.

### Miembros

- **`listMembers(db, projectSlug)`** → `project_not_found` o `AdminMember[]` ordenados por `email`:
  `{ email, isAdmin, verified (user.email_verified), addedAt (project_members.created_at) }`.
- **`addMember(deps, projectSlug, email)`** → llama a `inviteMember` de 002 sin duplicar nada y
  traduce `InviteError.code` (`project_not_found`, `invalid_email`) a `AdminError` con el mismo código.
  Devuelve `{ email (normalizado), userCreated, membershipCreated, notified }`.
- **`removeMember(db, projectSlug, email)`** → proyecto (`project_not_found`), correo
  (`invalid_email`); `DELETE FROM project_members WHERE project_id = ? AND user_id = (SELECT id FROM
  user WHERE email = ?) RETURNING`. Vacío → `member_not_found`. La fila de `user` y sus sesiones no se
  tocan.

### Administradores

- **`grantAdmin(db, email)`** → `batch([INSERT user (id = newId(), name = '', email, email_verified =
  false, is_admin = true) ON CONFLICT(email) DO NOTHING RETURNING, UPDATE user SET is_admin = true
  WHERE email = ? AND is_admin = false RETURNING])`. `userCreated` = la primera devolvió fila;
  `changed` = `userCreated` o la segunda devolvió fila. No envía correo (FR-004). La fila tiene la
  misma forma que la de `inviteMember` (handoff de 002); `created_at`/`updated_at` los pone el valor
  por defecto del esquema de Better Auth.
- **`revokeAdmin(db, email)`** → `UPDATE user SET is_admin = false WHERE email = ? AND is_admin = true
  RETURNING`. Vacío: si la persona existe → `{ changed: false }`; si no → `user_not_found`. No borra la
  cuenta ni sus membresías; surte efecto en la siguiente petición (research R11).

### Tokens

- **`listTokens(db, projectSlug)`** → `project_not_found` o `AdminToken[]` del más nuevo al más viejo:
  `{ id, prefix, createdAt, lastUsedAt, revokedAt }`. Nunca `token_hash`.
- **`createToken(db, projectSlug, now)`** → `createIngestToken()` de core; `batch([INSERT
  ingest_tokens (id = newId(), project_id, token_hash, prefix, created_at = now) RETURNING, SELECT
  count(*) FROM ingest_tokens WHERE project_id = ? AND revoked_at IS NULL AND id <> ?])`. Devuelve `{
  id, token, prefix, createdAt, otherActive }`. El token en claro solo existe en esta respuesta.
- **`revokeToken(db, id, now)`** → `UPDATE ingest_tokens SET revoked_at = now WHERE id = ? AND
  revoked_at IS NULL RETURNING`. Vacío: si existe → `{ changed: false }` con su `revokedAt` original;
  si no → `token_not_found`. Desde ese momento `/api/ingest` responde `401` con ese token (003 solo
  acepta tokens no revocados).

### Specs

- **`resetSpec(db, projectSlug, specId)`** → proyecto (`project_not_found`); `DELETE FROM spec_states
  WHERE project_id = ? AND spec_id = ? RETURNING`. Vacío (o `specId` inválido) →
  `spec_state_not_found`. `snapshots` y `events` se conservan.

## Formas compartidas (`@avances/core`, `admin.ts`)

Fechas como texto ISO 8601 (UTC) en el JSON; `null` cuando no hay.

```ts
type ProjectStatusValue = 'active' | 'finished';

interface AdminProjectSummary { slug: string; name: string; status: ProjectStatusValue;
  closedAt: string | null; memberCount: number; createdAt: string }
interface AdminClient { slug: string; name: string; createdAt: string; projects: AdminProjectSummary[] }
interface AdminProject { slug: string; name: string; clientSlug: string; status: ProjectStatusValue;
  closedAt: string | null; createdAt: string }
interface AdminMember { email: string; isAdmin: boolean; verified: boolean; addedAt: string }
interface AdminToken { id: string; prefix: string; createdAt: string; lastUsedAt: string | null;
  revokedAt: string | null }
interface AdminUser { email: string; isAdmin: boolean }
interface AdminErrorBody { error: AdminErrorCode; message: string; detail?: unknown }
```

`AdminErrorCode` y sus códigos HTTP: `contracts/admin-api.md`.
