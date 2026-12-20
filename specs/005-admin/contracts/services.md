# Contrato · servicios de `#lib/server/admin/` (para la API y para 007)

Funciones puras sobre sus dependencias (FR-003). La API (`api.ts`) las llama tras validar la llave; la
página `/admin` de 007 las llamará desde form actions tras `requireAdmin(event)` (T60). Ninguna importa
`cloudflare:workers`, `$app` ni `$env`.

```ts
// deps.ts
interface AdminDeps {
  db: Db;
  sendEmail: SendEmailFn;   // solo addMember (aviso de invitación de 002)
  origin: string;           // PUBLIC_ORIGIN, para el enlace del aviso
  now: () => Date;
}

// errors.ts
type AdminErrorCode = 'invalid_email' | 'client_exists' | 'project_exists' | 'client_not_found'
  | 'project_not_found' | 'member_not_found' | 'user_not_found' | 'token_not_found'
  | 'spec_state_not_found';
class AdminError extends Error { readonly code: AdminErrorCode }
const ADMIN_ERROR_STATUS: Record<AdminErrorCode | 'not_found' | 'method_not_allowed'
  | 'payload_too_large' | 'invalid_body' | 'internal_error', number>;
function adminErrorMessage(code): string;   // Paraglide: m.admin_error_<code>()

// clients.ts
listClients(deps): Promise<AdminClient[]>
createClient(deps, input: CreateClientBody): Promise<AdminClient>          // sin projects
renameClient(deps, slug, name): Promise<{ client; previousName; changed }>

// projects.ts
createProject(deps, input: CreateProjectBody): Promise<AdminProject>
updateProject(deps, slug, input: UpdateProjectBody):
  Promise<{ project: AdminProject; previousName: string; changed: { status: boolean; name: boolean } }>

// members.ts
listMembers(deps, projectSlug): Promise<AdminMember[]>
addMember(deps, projectSlug, email): Promise<{ email; userCreated; membershipCreated; notified }>
removeMember(deps, projectSlug, email): Promise<void>

// admins.ts
grantAdmin(deps, email): Promise<{ user: AdminUser; userCreated: boolean; changed: boolean }>
revokeAdmin(deps, email): Promise<{ user: AdminUser; changed: boolean }>

// tokens.ts
listTokens(deps, projectSlug): Promise<AdminToken[]>
createToken(deps, projectSlug): Promise<{ id; token; prefix; createdAt; otherActive: number }>
revokeToken(deps, id): Promise<{ token: AdminToken; changed: boolean }>

// specs.ts
resetSpec(deps, projectSlug, specId): Promise<void>

// auth.ts
isAdminAuthorized(request: Request, adminToken: string | undefined): Promise<boolean>

// api.ts
handleAdminRequest(deps: AdminDeps & { adminToken: string | undefined }, request: Request):
  Promise<Response>
```

- Los errores esperados se lanzan como `AdminError`; cualquier otra excepción sube y `api.ts` la
  convierte en `500 internal_error`.
- `addMember` delega en `inviteMember({ db, sendEmail, origin }, slug, email)` de 002 y traduce
  `InviteError.code` a `AdminError` con el mismo código; no reimplementa la inserción.
- Los resultados usan los tipos de `@avances/core` (`data-model.md`); las fechas salen como `Date` de
  Drizzle y `api.ts` las serializa a ISO (`toISOString()`), así 007 puede formatearlas a su gusto.
