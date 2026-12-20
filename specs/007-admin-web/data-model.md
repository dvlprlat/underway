# Data model · 007-admin-web

**Sin cambios de esquema ni migraciones.** Se usan las tablas de §6 tal como están (`clients`,
`projects`, `project_members`, `user`, `ingest_tokens` y `spec_states`). Este archivo describe los datos
que leen y devuelven las páginas.

## Lecturas nuevas (servicios, solo lectura)

Se agregan en `apps/portal/src/lib/server/admin/`, con la misma forma que los servicios de 005:
dependencias inyectadas, `Date` de Drizzle y `AdminError` si algo no existe.

### `listAdmins(deps): Promise<AdminListEntry[]>` · `admins.ts`

| Campo | Tipo | Origen |
|---|---|---|
| `email` | `string` | `user.email` |
| `verified` | `boolean` | `user.email_verified` (ya entró alguna vez) |

Filtra `user.is_admin = 1` y ordena por `email`. Una consulta.

### `listSpecStates(deps, projectSlug): Promise<SpecStateEntry[]>` · `specs.ts`

| Campo | Tipo | Origen |
|---|---|---|
| `specId` | `string` | `spec_states.spec_id` |
| `status` | `SpecStatus` de core | `spec_states.status` |
| `tasksDone` | `number` | `spec_states.tasks_done` |
| `tasksTotal` | `number` | `spec_states.tasks_total` |
| `branch` | `string` | `spec_states.branch` |
| `updatedAt` | `Date` | `spec_states.updated_at` |

Proyecto inexistente o slug inválido: `AdminError('project_not_found')`. Ordena por `spec_id`. Una
consulta con `JOIN` a `projects` por slug (o dos sentencias en un `db.batch()`).

`SpecStatus` es el tipo que ya exporta `@avances/core` (`status.ts`, mismo arreglo que
`SPEC_STATUSES` del esquema). Las etiquetas se reutilizan de los mensajes `project_spec_status_*` de 004
(solo se leen; 007 no los edita), y las del estado del proyecto de `project_status_*`.

## Datos de las páginas (`load`)

### `/admin/+layout.server.ts`

Solo guardia, `csr = false` y `Cache-Control`. Devuelve `{ adminEmail: string }` (el correo del admin
con sesión, para la cabecera).

### `/admin` (`+page.server.ts`)

| Campo | Tipo | Servicio |
|---|---|---|
| `clients` | `ClientWithProjectsRecord[]` | `listClients` (005): clientes por nombre, cada uno con sus proyectos (`slug`, `name`, `status`, `closedAt`, `memberCount`, `createdAt`) |
| `admins` | `AdminListEntry[]` | `listAdmins` (nuevo) |

### `/admin/proyectos/[slug]` (`+page.server.ts`)

| Campo | Tipo | Servicio |
|---|---|---|
| `project` | `ProjectAccess` (`id`, `slug`, `name`, `status`, `closedAt`, `clientName`) | `findProjectAccess(db, admin, slug)` (002); `null` → `error(404, 'Not found')` |
| `members` | `MemberRecord[]` (`email`, `isAdmin`, `verified`, `addedAt`) | `listMembers` (005) |
| `tokens` | `TokenRecord[]` (`id`, `prefix`, `createdAt`, `lastUsedAt`, `revokedAt`) | `listTokens` (005) |
| `specs` | `SpecStateEntry[]` | `listSpecStates` (nuevo) |

La primera línea del `load` es `const admin = requireAdmin(event)`: de ahí sale el `admin` que recibe
`findProjectAccess`. No basta la guardia del layout, porque SvelteKit corre las dos `load` en paralelo.
Las cuatro lecturas se hacen después de esa línea. Las tres listas pueden ir en paralelo
(`Promise.all`); con pocos datos no hace falta juntarlas en un `batch`. La `load` de `/admin` empieza
igual, con `requireAdmin(event)`, antes de `listClients` y `listAdmins`.

## Resultado de las actions (`form`, `ActionData`)

Todas las actions devuelven un objeto con `action` (el nombre de la action), para que la página sepa
junto a qué formulario poner el mensaje. Forma común:

```ts
type AdminActionResult =
  | { action: string; ok: true; message: string; reveal?: TokenReveal }   // éxito o "sin cambios"
  | { action: string; ok: false; message: string;                          // error (fail 400/404/409/500)
      errors?: Partial<Record<FieldName, string>>;                         // por campo
      values?: Partial<Record<FieldName, string>> }                        // lo escrito, para no perderlo
  | { action: string; confirm: Confirmation };                             // paso 1 de T81, nada cambió

type FieldName = 'slug' | 'name' | 'clientSlug' | 'email' | 'status';

interface TokenReveal {      // solo en la respuesta de generarToken (FR-014)
  token: string;             // en claro; nunca en values, en la dirección ni en los registros
  prefix: string;
  otherActive: number;       // T62
}

interface Confirmation {
  kind: 'removeMember' | 'revokeToken' | 'resetSpec';
  fields: Record<string, string>;   // campos ocultos del formulario "Sí, …" (email | tokenId | specId)
  title: string;                    // "¿Quitar a ana@x.com de Tienda en línea?"
  consequence: string;              // texto de la consecuencia (Paraglide)
  confirmLabel: string;             // "Sí, quitar"
}
```

- `message`, `title`, `consequence`, `confirmLabel` y los textos de `errors` salen de Paraglide en el
  servidor. Los componentes no arman textos.
- No hay un campo `fields` en los fallos: los campos con error son las claves de `errors`. (`fields`
  solo existe en `Confirmation`, para los campos ocultos.)
- `values` nunca incluye un token. El correo sí (es lo que la persona escribió y se le devuelve a ella
  en la misma respuesta).
- Códigos de estado: validación 400, `AdminError` con `ADMIN_ERROR_STATUS[code]` (409 duplicado, 404
  no existe), inesperado 500, éxito y confirmación 200.

## Reglas que se aplican (sin cambios)

| Regla | Dónde vive |
|---|---|
| Formato de identificador (slug, máx. 64) y nombre (1 a 120, sin saltos de línea) | `@avances/core` (`clientSlugSchema`, `projectSlugSchema`, `displayNameSchema`) |
| Correo normalizado y validado | `@avances/core` (`normalizeEmail`, `emailSchema`) vía `addMember` → `inviteMember` |
| Estado y fecha de cierre (T41) | `updateProject` (005) |
| Invitar sin duplicar, aviso solo si la membresía es nueva (T31) | `inviteMember` (002) |
| Token: 32 bytes, solo hash guardado, conviven al generar (T62) | `createToken` (005) con `createIngestToken` de core |
| Revocar: `changed: false` si ya estaba revocado | `revokeToken` (005) |
| Reiniciar spec: borra `spec_states`, conserva snapshots y eventos | `resetSpec` (005) |
| Permiso de admin: solo CLI/API (T82) | `grantAdmin` y `revokeAdmin` (005), sin uso desde la página |
