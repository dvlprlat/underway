# Handoff · 005-admin

- **Estado:** Terminado (pendiente de revisión del orquestador y merge del dueño)
- **Rama:** `005-admin` · **Merge a main:** pendiente
- **Agente y nivel:** Antigravity (prueba de decisión W2, modelo Gemini 4 Neon · razonamiento medio, worker de Orca)
- **Desbloquea:** 007-admin-web (v1.1) y el alta del primer administrador y primer proyecto en producción (T28, SC-006 de 002)

## Qué quedó hecho

Las 84 tareas de `specs/005-admin/tasks.md` quedaron marcadas. Sin migraciones ni dependencias nuevas; ningún archivo de la lista C6 fue modificado.

- **`packages/core`**:
  - `src/admin.ts` + `src/admin.test.ts` (12 pruebas): esquemas zod estrictos (`displayNameSchema`, `clientSlugSchema`, `projectStatusValueSchema`, `createClientBodySchema`, `renameBodySchema`, `createProjectBodySchema`, `updateProjectBodySchema`, `memberBodySchema`, `emptyBodySchema`), constantes (`DISPLAY_NAME_MAX_LENGTH`, `PROJECT_STATUS_VALUES`, `ADMIN_ERROR_CODES`) y tipos compartidos (`AdminClient`, `AdminProjectSummary`, `AdminProject`, `AdminMember`, `AdminToken`, `AdminUser`, `AdminErrorCode`, `AdminErrorBody`).
  - Exportado en bloque separado al final de `src/index.ts` y verificado en `src/index.test.ts`.
- **`apps/portal`**:
  - `messages/es.json`: bloque de 14 claves `admin_error_*` insertado justo después de `"page_title"` (acuerdo C1).
  - `.dev.vars.example`: comentario operativo sobre `ADMIN_TOKEN` (`openssl rand -base64 32`).
  - `src/lib/server/admin/`:
    - `deps.ts` (`AdminDeps`), `errors.ts` (`AdminError`, `ADMIN_ERROR_STATUS`, `adminErrorMessage` vía Paraglide), `auth.ts` (`isAdminAuthorized` en tiempo constante con SHA-256 + XOR sobre Web Crypto, R4).
    - Servicios puros sin importar `cloudflare:workers`, `$app` ni `$env`: `admins.ts` (`grantAdmin`, `revokeAdmin`), `clients.ts` (`listClients`, `createClient`, `renameClient`), `projects.ts` (`createProject`, `updateProject` con regla T41), `members.ts` (`listMembers`, `addMember` delegando en `inviteMember` de 002 sin duplicar lógica, `removeMember`), `tokens.ts` (`listTokens`, `createToken` con `createIngestToken` y `otherActive` según T62, `revokeToken`), `specs.ts` (`resetSpec`).
    - `api.ts`: tabla `ADMIN_ROUTES` (14 rutas) y despachador único `handleAdminRequest` (llave → ruta → método `405` + `Allow` → tope 16 KiB `413` → JSON/esquema `400` con `formatIssues` → servicio → `500` seguro con `describeError`).
  - `src/routes/api/admin/[...path]/+server.ts` (solo `fallback`, lee `env` de `cloudflare:workers` sin tocar `platform.ts`, R8) + `server.test.ts`.
  - Pruebas de integración en `src/lib/server/admin/`: `auth.test.ts`, `catalog.integration.test.ts`, `people.integration.test.ts` (incluyendo login real con `createLoginHarness` y verificación de R11), `tokens.integration.test.ts` (incluyendo `handleIngest`), `api.integration.test.ts` (frontera de la llave en todas las rutas con sesión de viewer, SC-003 y FR-022) y `e2e.integration.test.ts` (flujo completo SC-002 desde `run` real del CLI hasta login del invitado).
- **`packages/cli`** (versión **0.2.0**):
  - `src/admin/http.ts` (un intento, timeout 30 s, sin reintentos, siempre `content-type: application/json` y cuerpo JSON en no-`GET` para CSRF R2), `format.ts` (`America/Mexico_City`), `args.ts` (los 14 comandos de §4 con validación previa usando esquemas de core) y `commands.ts` (`runAdmin`).
  - `src/args.ts` desvía `admin` a `parseAdminCli` antes de `parseArgs`; `src/index.ts` agrega `case 'admin'`.
  - Bundle regenerado en `templates/avances.mjs` (0.2.0, acuerdo C7).

## Cómo probarlo

```sh
pnpm install --frozen-lockfile
pnpm check && pnpm test && pnpm lint
node templates/avances.mjs --version    # 0.2.0
```

Resultados de la suite final (T081, 2026-12-09):

| Comando | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos (`tsc` en core y cli; `wrangler types --check`, `paraglide`, `svelte-check` en portal) |
| `pnpm test` | core: 15 archivos, 162 pruebas; cli: 13 archivos, 110 pruebas; portal: 38 archivos, 323 pruebas (total 595 en verde) |
| `pnpm lint` | Prettier y ESLint sin errores ni avisos |

### Verificación manual en local (T078, `pnpm dev` en puerto 5173)

Recorrido completo de `specs/005-admin/quickstart.md` §2 con `node templates/avances.mjs admin`:
- `usuario admin`, `cliente crear`, `proyecto crear`, `proyecto renombrar`, `invitar` (aviso guardado en `apps/portal/.wrangler/tmp/email/`), `token crear` (token mostrado una sola vez), `proyecto listar`, `miembros`, `token listar`: todos con código 0 y salida en español.
- `push --all` desde repo temporal con `proyecto: tienda` → `Enviado: 1 spec (001-setup), 1 evento`.
- Login por `curl` como `cliente@example.com` (OTP leído del correo simulado en `.wrangler/tmp/email/`) → `GET /p/tienda` devolvió `200` con `"Tienda en línea"`.
- `proyecto estado` (`terminado` → `activo`) y `spec reiniciar` → código 0.
- Negativos: llave incorrecta → código 1 con `"Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL"`; `GET /api/admin/clients` sin llave → `404` JSON con `x-robots-tag: noindex`; `token revocar` + `push --all` → `401 unauthorized`.

### Verificación CSRF de producción (T079, `pnpm build && pnpm --filter @avances/portal preview` en puerto 4173)

Ejecutados contra el build de producción (con `paths.origin = 'https://avances.astel.mx'`):
- `PUT`: `admin usuario admin --email csrf@example.com` → código 0
- `PATCH`: `admin proyecto renombrar --proyecto tienda --nombre "Tienda CSRF"` → código 0
- `POST`: `admin invitar` y `admin token crear` → código 0
- `DELETE`: `admin token revocar`, `admin quitar` y `admin usuario admin --quitar` → código 0
- Ninguno respondió `403`.

### Comprobación con 004-portal (T082, acuerdo C7)

Al cierre de 005, `004-portal` todavía no se ha integrado a `main`. La comprobación de que `pnpm demo:local` de 004 funciona con el bundle `0.2.0` (`templates/avances.mjs`) le toca a `004-portal` al hacer merge segundo (o tras integrar `main`).

## Decisiones tomadas durante la implementación

- **`memberBodySchema` valida `email` como `z.string()` y delega el formato a `addMember` (`inviteMember`)**: así un correo mal formado en `POST /projects/:slug/members` responde `400 invalid_email` (contrato `data-model.md` y `contracts/admin-api.md`) en lugar de `400 invalid_body`, mientras que un cuerpo sin `email` o con claves desconocidas responde `400 invalid_body`.
- **Registros en `500` de `api.ts`**: se imprime solo el patrón de la ruta (`route.pattern.join('/')`, p. ej. `/admins/:email`), nunca `request.url`, para evitar filtrar correos que viajan en la ruta (FR-022).
- **Actualización de dos pruebas de versión en `packages/cli`** (`src/index.test.ts` y `src/validar.test.ts`): fijaban `'0.1.0'` desde 003; se actualizaron a `'0.2.0'` en T077.

## Desviaciones del plan o de la especificación técnica

Ninguna. `docs/contexto/especificacion-tecnica.md` §4 y §5.2 coinciden con lo implementado (T080). El acuerdo de coordinación C1 a C7 se cumplió sin excepciones y ningún archivo de la lista C6 fue tocado.

## Resolución de los riesgos del plan

| Riesgo | Cómo quedó |
|---|---|
| `403` de CSRF (R2) en producción si falta `Content-Type` | **Cerrado.** Probado en `http.test.ts` y verificado contra `pnpm preview` en T079 para `POST`, `PATCH`, `PUT` y `DELETE` (cero `403`). |
| Paraglide dentro de `/api/admin` en el Worker real | **Cerrado.** Probado en `server.test.ts` y verificado con `curl` en T078 y `pnpm preview` en T079 (mensajes en español). |
| `paths.origin` de producción en `pnpm preview` sobre `/api/admin` | **Cerrado** en T079: todas las peticiones JSON del CLI pasan sin `Origin`. |
| Fuerza y largo del `ADMIN_TOKEN` real de producción | **Pendiente del dueño** (quickstart §4): verificar o rotar a 32 bytes (`openssl rand -base64 32`). |
| Rutas con correo (`/admins/ana@x.com`) y assets de Cloudflare | **Pendiente de producción** (quickstart §4.1): se confirma con el primer `admin usuario admin` en `avances.astel.mx`. |
| Entrega real de correos (SC-006 de 002) | **Pendiente del dueño** tras el merge (quickstart §4.1 y §4.2). |
| `demo:local` de 004 con el bundle 0.2.0 | **Pendiente del segundo merge** (acuerdo C7, anotado en T082). |

## Tareas no completadas o justificadas

Ninguna sin marcar (84/84). Nota sobre T082: `004-portal` aún no está en `main`, por lo que la integración con `main` y la prueba de `demo:local` quedan para quien haga merge segundo (C7).

## Deuda técnica y riesgos

- Los puntos pendientes de producción listados en la tabla de riesgos (primer admin, SC-006 de 002 en Gmail/Outlook, SC-002 en producción y rotación de `ADMIN_TOKEN` si fuera corto).
- En local quedaron creados `apps/portal/.dev.vars` (ignorado por git) y datos de prueba en la D1 local de `.wrangler/` por las verificaciones manuales T078/T079.

## Lo que el siguiente agente necesita saber

- **Para 007 (`admin-web`, v1.1):** todos los servicios están en `apps/portal/src/lib/server/admin/` (`clients.ts`, `projects.ts`, `members.ts`, `admins.ts`, `tokens.ts`, `specs.ts`) con la interfaz de `specs/005-admin/contracts/services.md`. Llámalos directo desde form actions tras `requireAdmin(event)` — nunca pases por `/api/admin/*` (decisión T60). Las fechas salen como `Date` para que 007 las formatee, y los errores esperados son `AdminError` con `error.code` y `adminErrorMessage(error.code)` en Paraglide.
- **Primer admin en producción (T28, quickstart §4.1):**
  ```sh
  read -rs AVANCES_ADMIN_TOKEN && export AVANCES_ADMIN_TOKEN
  node templates/avances.mjs admin usuario admin --email <tu-correo>
  unset AVANCES_ADMIN_TOKEN
  ```
- **Pendientes del dueño tras el merge a `main`:**
  1. Darse de alta como primer admin (arriba) y entrar en `https://avances.astel.mx/login` (cierra la primera parte de SC-006 de 002).
  2. Crear el primer cliente, proyecto, invitación y token (`quickstart.md` §4.2) y comprobar el aviso en Gmail y Outlook sin spam (segunda parte de SC-006 de 002) y el flujo completo en producción (SC-002 de 005).
- **Prueba W2 (Antigravity):** completada con éxito en el primer intento; las 84 tareas, las 595 pruebas, `pnpm check`, `pnpm lint` y las verificaciones manuales T078/T079 pasaron sin necesidad de recurrir al respaldo.

## Experiencia del agente

- **Qué funcionó muy bien:** la separación entre `spec.md`, `plan.md`, `data-model.md`, `research.md`, `contracts/*` y `tasks.md` dejó cero ambigüedades de diseño. El hallazgo R2 (CSRF de SvelteKit 3.5 sobre peticiones sin `Content-Type`) y la nota de R13 (`pnpm --filter @avances/portal exec vitest --run <ruta>` en lugar de `pnpm --filter @avances/portal test -- <ruta>`) evitaron pérdidas de tiempo reales. La comprobación C5 detectó en vivo a `004-portal` corriendo `e2e/lighthouse.ts` justo antes de T081 y permitió esperar 15 s sin saturar la RAM.
- **Qué costó o podría mejorar para otro agente:**
  1. **Reglas estrictas de ESLint en pruebas**: `@typescript-eslint/require-await`, `no-base-to-string` y `no-unnecessary-type-assertion` están activas en todo el repo (incluidos `*.test.ts`), pero `pnpm lint` solo aparece en el checkpoint de la Fase 7 y al final. Mencionar en `AGENTS.md` (o en "Antes de empezar" de `tasks.md`) que las pruebas eviten `async () =>` sin `await` y `String(input)` sobre `RequestInfo | URL` ahorraría una pasada de corrección.
  2. **Pruebas heredadas que fijan la versión del CLI**: `packages/cli/src/index.test.ts` y `packages/cli/src/validar.test.ts` comparaban contra `'0.1.0'` literal; al subir a `0.2.0` en T077 fallaron hasta actualizarlas. Anotar en T077 (o usar `VERSION` en `validar.test.ts`) evitaría la sorpresa al siguiente bump.
  3. **Comprobación C5 y `wrangler types --check`**: `pgrep -af "vitest|playwright|lighthouse"` también coincide con `wrangler` del otro worktree porque su ruta en `node_modules/.pnpm/` contiene `_vitest@5.1.2_`. Sugerir `pgrep -af "(bin/vitest|playwright|lighthouse)"` en el acuerdo C5 reduciría falsos positivos.
