# Data model: Administración guiada

**Sin migración.** Todo se calcula. Tablas leídas: `projects`, `clients`, `project_members`, `user`, `ingest_tokens`,
`github_connections`, `github_repositories`, `github_installations`, `spec_states`. Se escribe en las mismas que hoy, más
`rate_limit` para los límites de envío.

## `ProjectFacts` (`lib/server/admin/facts.ts`)

| Campo | Origen |
|---|---|
| `id`, `slug`, `name`, `clientName`, `status`, `closedAt`, `createdAt` | `projects`, `clients` |
| `progress`: `GroupProgress \| null` | `projectProgress(config, estados)`; `null` sin config legible |
| `lastUpdatedAt` | la mayor entre `config_received_at` y `spec_states.updated_at`; `null` sin config |
| `people`: `{ total, clients, entered, firstInvitedAt }` | `clients`: no administradores; `entered`: de ellos, con `email_verified`; `firstInvitedAt`: la primera de ellos |
| `activeKeys`: `{ count, firstCreatedAt }` | `ingest_tokens` sin revocar |
| `connection`: `{ repoFullName, status, error, connectedAt, lastReadAt } \| null` | `github_connections`; `error` con la regla de `section.ts` (incluye lectura cortada), extraída a una función común |

`loadProjectFacts(db, now, { status } | { projectId })`: una tanda, sin listas de ids y sin `items_json`.

## `Notice` (`lib/server/admin/attention.ts`)

`{ kind: 'no_access' | 'read_failed' | 'no_source' | 'no_progress' | 'no_people' | 'not_entered', since: Date }`

`projectNotices(facts, now): Notice[]`, función pura, en orden de importancia. Vacía si `status = 'finished'`.

## Pasos del alta (`lib/server/admin/steps.ts`)

`currentStep(facts, requested): 'name' | 'repo' | 'client' | 'done'`

- `requested` (`?paso=nombre|repo|cliente`) manda si es válido.
- Sin él: `repo` si no hay fuente o el repo conectado tiene error o quedó sin acceso; `client` si no hay personas; si no, `done`.

Hecho: paso 1, siempre; paso 2, con fuente, con acceso y sin error; paso 3, con alguna persona.

## Sin estrenar

`config_json IS NULL` y ninguna fila en `project_members`, `github_connections`, `ingest_tokens` (ni revocadas) ni
`snapshots`. Irreversible en la práctica: una llave revocada ya la deja fija.

## Errores nuevos (solo de la página; `/api/admin` conserva los suyos)

| Código | HTTP | Campo |
|---|---|---|
| `client_name_exists` | 409 | cliente nuevo |
| `project_name_exists` | 409 | nombre, con enlace |
| `slug_unusable` | 400 | dirección |
| `slug_locked` | 409 | dirección |
| `member_already_entered` | 409 | |
| `invite_rate_limited` | 429 | con la hora en que se podrá |
