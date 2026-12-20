# Contrato · adaptador de las páginas y lecturas nuevas (`#lib/server/admin/`)

## `page.ts` (nuevo): de SvelteKit a los servicios

Es el equivalente de `api.ts` (005) para las form actions. Importa `@sveltejs/kit` (`fail`,
`isRedirect`, `isHttpError`) y `../platform.js` para las dependencias reales; no importa `$app` ni
`cloudflare:workers` directamente. Los `redirect` y `error` de SvelteKit (los de `requireAdmin`) se
vuelven a lanzar tal cual: el envoltorio solo atrapa `AdminError` y excepciones comunes.

```ts
import type { RequestEvent } from '@sveltejs/kit';
import type { AuthUser } from '#lib/server/auth/types.js';
import type { AdminDeps } from './deps.js';

/** Dependencias reales a partir de getAuthDeps(): { db, sendEmail, origin: baseURL, now }. */
export function adminDeps(): AdminDeps;

/**
 * Envoltorio obligatorio de toda action de /admin (R2, R13).
 * 1. requireAdmin con la URL sin query (sin sesión: 303 /login?redirectTo=<pathname>;
 *    viewer: error(404, 'Not found'); sesión ilegible: 503). Nada se lee ni escribe antes.
 * 2. Llama a handler(event, { admin, deps }).
 * 3. AdminError → fail(ADMIN_ERROR_STATUS[code], { action, ok: false, message: adminErrorMessage(code),
 *    errors?: { <campo del código> }, values }).
 * 4. Otra excepción (que no sea redirect ni error de SvelteKit) → console.error('admin: falló <action>',
 *    describeError(err)) sin datos del formulario → fail(500, { action, ok: false,
 *    message: m.admin_error_internal_error() }).
 */
export function adminAction<T>(
  action: string,
  handler: (event: RequestEvent, ctx: { admin: AuthUser; deps: AdminDeps }) => Promise<T>
): (event: RequestEvent) => Promise<T | ActionFailure<AdminActionFailure>>;

/**
 * Lee solo los campos `names` del FormData como texto (un campo ausente es ''); nunca pasa campos
 * extra a los esquemas estrictos de core.
 */
export function readFields<N extends string>(form: FormData, names: readonly N[]): Record<N, string>;

/**
 * Valida con un esquema de core; si falla, devuelve fail(400, { action, ok: false, message,
 * errors: { campo: m.admin_field_<campo>() }, values }) con el primer error de cada campo.
 */
export function parseOrFail<T>(
  action: string,
  schema: ZodType<T>,
  input: Record<string, string>
): { ok: true; data: T } | { ok: false; failure: ActionFailure<AdminActionFailure> };

/** true si el formulario trae confirmar=si (paso 2 de T81). */
export function isConfirmed(form: FormData): boolean;
```

Campo asociado a cada código de `AdminError`, para marcarlo junto al formulario:

| Código | Campo |
|---|---|
| `client_exists`, `project_exists` | `slug` |
| `client_not_found` (en `crearProyecto`) | `clientSlug` |
| `invalid_email` | `email` |
| los demás | ninguno (mensaje general de la sección) |

El tipo `AdminActionResult` y sus variantes están en `data-model.md`.

## Lecturas nuevas en servicios de 005 (solo lectura, sin ruta en la API)

```ts
// admins.ts
export interface AdminListEntry { email: string; verified: boolean }
export async function listAdmins(deps: Pick<AdminDeps, 'db'>): Promise<AdminListEntry[]>;

// specs.ts
export interface SpecStateEntry {
  specId: string; status: SpecStatus; tasksDone: number; tasksTotal: number;
  branch: string; updatedAt: Date;
}
/** AdminError('project_not_found') si el slug no es válido o el proyecto no existe. */
export async function listSpecStates(
  deps: Pick<AdminDeps, 'db'>,
  projectSlug: string
): Promise<SpecStateEntry[]>;
```

- No cambian `api.ts`, `ADMIN_ROUTES`, `/api/admin/*` ni el CLI (contrato §5.2 intacto).
- Pruebas de integración en el archivo de pruebas existente del módulo correspondiente
  (`people.integration.test.ts` para admins y `catalog.integration.test.ts` o uno nuevo
  `specs.integration.test.ts` para specs).

## Lo que la página reutiliza sin cambios

| Pieza | De | Uso |
|---|---|---|
| `requireAdmin` | `auth/guards.ts` (002) | Dentro de `adminAction`, en el `load` del layout y como primera línea del `load` de cada página |
| `findProjectAccess` | `projects.ts` (002) | Encabezado de la página del proyecto |
| `getAuthDeps` | `platform.ts` (002) | Dentro de `adminDeps` |
| `describeError` | `auth/index.ts` (002) | Registro de errores inesperados |
| `listClients`, `createClient`, `renameClient` | `clients.ts` (005) | `/admin` |
| `createProject`, `updateProject` | `projects.ts` de admin (005) | Crear, renombrar, estado |
| `listMembers`, `addMember`, `removeMember` | `members.ts` (005) | Miembros |
| `listTokens`, `createToken`, `revokeToken` | `tokens.ts` (005) | Tokens |
| `resetSpec` | `specs.ts` (005) | Reiniciar |
| `AdminError`, `ADMIN_ERROR_STATUS`, `adminErrorMessage` | `errors.ts` (005) | Errores |
| Esquemas de entrada | `@avances/core` (`admin.ts`, `email.ts`) | Validación de formularios |
| `formatDate`, `formatTime`, `formatCount` | `#lib/format.js` (004) | Fechas y números |
| `LogoutButton` | `lib/components/` (002) | Cabecera |
| `renderHtml` | `lib/components/project/render-html.ts` (004) | Pruebas de componentes (solo se importa) |
