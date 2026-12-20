# Research · 007-admin-web

Todo se verificó contra lo instalado en este worktree (`pnpm install --frozen-lockfile`, 2026-12-10),
no de memoria. Formato: decisión, por qué, alternativas.

## R1 · Versiones instaladas

`@sveltejs/kit` 3.5.0, `svelte` 5.60.2, `@sveltejs/adapter-cloudflare` 9.0.1, `@inlang/paraglide-js`
3.5.0, `better-auth` 1.7.30, `drizzle-orm` 0.45.4, `tailwindcss` 4.3.5, `vitest` 5.1.2,
`@playwright/test` 1.65.2, `lighthouse` 13.7.0, `wrangler` 4.171.1, TypeScript 6.0.3. Ninguna
dependencia nueva.

## R2 · Las actions corren antes que los `load` de los layouts

**Verificado** en `@sveltejs/kit/src/runtime/server/page/index.js` (líneas 63 a 80) y
`page/actions.js` (`handle_action_request`): en un POST, SvelteKit ejecuta la action **primero** y
después los `load` de layouts y página. Un guardia en `/admin/+layout.server.ts` **no** protege las
actions.

- **Decisión:** cada action llama a `requireAdmin` como primera línea, a través de un envoltorio único
  `adminAction(handler)` (`lib/server/admin/page.ts`). Una prueba recorre **todas** las claves del
  objeto `actions` de cada página y comprueba que con sesión de viewer responden 404 y sin sesión
  redirigen, sin tocar la base (FR-001, FR-002, SC-003). Agregar una action sin el envoltorio rompe esa
  prueba.
- Además, `/admin/+layout.server.ts` llama a `requireAdmin` en su `load`, para que toda la sección
  responda 404 o redirija.
- La guardia del layout **no basta** para las consultas: SvelteKit corre las `load` de layout y de
  página en paralelo. Por eso cada `load` de página llama primero a `requireAdmin(event)`, antes de
  leer nada.
- Alternativa descartada: un guardia en `hooks.server.ts` para `/admin/*`. Funciona para todo, pero
  `hooks.server.ts` es compartido por todo el portal y la regla quedaría lejos de las rutas.

## R3 · El 404 del viewer no debe distinguirse del de un proyecto inexistente

**Verificado** en `page/index.js` (líneas 170 a 300): cuando la action lanza un error, SvelteKit lo
vuelve a lanzar en la posición de la página (`node === leaf_node`) y pinta `+error.svelte` **dentro de
los layouts que están arriba de ella**. Si `/admin` tuviera `+layout.svelte`, el 404 de un viewer
saldría con la cabecera de la administración y revelaría que existe.

- **Decisión:** `/admin` **no** tiene `+layout.svelte`. Tiene solo `+layout.server.ts` (guardia,
  `csr = false` y cabeceras). Cada página pinta su cabecera con un componente
  (`AdminHeader.svelte`). No hay `+error.svelte` propio en `/admin`: se usa el de la raíz (002).
- Cuando el `load` del layout lanza el 404, el error se pinta con la raíz y nada más (la ruta no tiene
  layout visual). Cuando lo lanza la action, también, porque no hay layout de `/admin` entre la raíz y
  la página.
- Las pruebas de integración comprueban que el guardia lanza `error(404, 'Not found')` (el mismo
  mensaje fijo de `guards.ts`).
- **Contra qué se compara:** en SvelteKit 3.5 el error de la guardia (`{ message: 'Not found' }`) no
  produce el mismo HTML que una ruta que no existe (`{ status: 404, message: 'Not Found' }`). La
  referencia es `/p/no-existe`, que lanza el error desde una guardia igual, y se comparan el estado 404
  y el texto visible (no el HTML byte a byte: las rutas relativas a los assets cambian con la
  profundidad de la dirección). Se comprueba en la prueba de navegador y a mano con `curl`
  (quickstart §3). No se cambian `guards.ts` ni `hooks.server.ts` por esto.

## R4 · `/admin` sin JavaScript de cliente (`csr = false`)

Igual que `/p/[slug]` en 006 (T76, verificado en SvelteKit 3.5.0).

- **Decisión:** `export const csr = false` en `/admin/+layout.server.ts`, que aplica a toda la sección.
- Por qué:
  - Con hidratación, SvelteKit copia los datos de la página y el resultado de la action (`form`) en un
    `<script>` del HTML. El token recién generado viajaría dos veces en la respuesta.
  - Sin JavaScript, "funciona igual con y sin JavaScript" (FR-019) se cumple por construcción: no hay
    un segundo camino que probar.
  - Quita en estas páginas el aviso de CSP del anunciador de rutas (deuda de 004).
- Formularios nativos (`<form method="POST" action="?/nombre">`), sin `use:enhance`.
- Alternativa descartada: hidratar y usar `use:enhance`. Da transiciones sin recargar, pero duplica el
  token y suma un camino de pruebas.

## R5 · Resultado de cada action en la respuesta, sin redirigir

- **Decisión:** las actions devuelven su resultado (`return { ... }` o `fail(status, { ... })`) y
  SvelteKit pinta la misma página con `form` y con los `load` vueltos a correr (las listas salen al
  día). No se redirige después del POST.
- Por qué: el token solo puede existir en esa respuesta (FR-014: ni en la dirección ni en una cookie).
  Un aviso "Cliente creado" tras redirigir exigiría guardarlo en una cookie o en la dirección.
- Consecuencia aceptada (T83): si se recarga la respuesta, el navegador pregunta si reenviar el
  formulario. Reenviar repite la acción:
  - crear da "ya existe";
  - renombrar da "sin cambios";
  - invitar da "ya era miembro";
  - generar token crea otro token, y la pantalla dice cuántos otros vigentes hay.
- Riesgos aceptados (van al handoff):
  - Si una `load` falla después de que `generarToken` creó el token, la respuesta es un error y el
    token queda vivo sin haberse mostrado. Aparece en la lista por su prefijo y se puede revocar.
  - Algunos navegadores pueden volver a mostrar la página con el token al usar "Atrás" (bfcache), pese
    a `Cache-Control: private, no-store`.
- Alternativa descartada: Post/Redirect/Get con mensaje en la dirección (`?ok=cliente`). Sirve para
  todo menos el token, y tener dos mecanismos complica la página.

## R6 · Confirmación de las acciones que quitan algo (T81)

- **Decisión:** cada acción con confirmación (`quitarMiembro`, `revocarToken`, `reiniciarSpec`) es
  **una sola action** con dos pasos:
  1. Sin el campo `confirmar=si`, valida la entrada, lee lo necesario para describirla y devuelve
     `{ confirm: {...} }` **sin cambiar nada**.
  2. La página, al recibir `form.confirm`, muestra solo la pantalla de confirmación (`ConfirmPanel`).
     Esa pantalla dice qué se cambia y su consecuencia, y trae un formulario con los mismos campos
     ocultos más `confirmar=si` ("Sí, …") y un enlace "Cancelar" a la página del proyecto (GET, no
     cambia nada).
- Por qué:
  - Funciona sin JavaScript.
  - El correo del miembro viaja en el cuerpo del POST y no en la dirección: no queda en los registros
    de peticiones (FR-021).
  - La comprobación de permisos es la misma en los dos pasos.
  - El estado se lee en el momento: si el token es el único vigente, el aviso lo dice (FR-015).
- Alternativas descartadas:
  - Una página de confirmación por GET (`/admin/proyectos/x/quitar?email=...`): el correo quedaría en
    la dirección.
  - Casilla "Confirmo" (rechazada en clarify).

## R7 · Dependencias de los servicios desde las actions

- **Decisión:** `adminDeps(): AdminDeps` en `lib/server/admin/page.ts` arma
  `{ db, sendEmail, origin: baseURL, now: () => new Date() }` a partir de `getAuthDeps()`
  (`lib/server/platform.ts`, la única puerta a los bindings). `platform.ts` no cambia.
- Los servicios de 005 siguen puros: `page.ts` no es un servicio, es el adaptador entre SvelteKit y los
  servicios, como `api.ts` lo es para la API.
- En pruebas, `fillTestEnv({ db, mailbox })` (002) llena el `env` falso y `adminDeps()` funciona sin
  cambios.

## R8 · Validación de formularios y mensajes de error

- **Decisión:** cada action convierte el `FormData` en un objeto con **solo** los campos esperados y
  lo valida con los esquemas de `@avances/core`:
  - `createClientBodySchema`, `renameBodySchema`, `createProjectBodySchema` y
    `updateProjectBodySchema`;
  - para el correo, `emailSchema` y `normalizeEmail`, como `inviteMember`.
- Un error de esquema se traduce **por campo** a un mensaje de Paraglide propio de la página:
  `admin_field_slug`, `admin_field_name`, `admin_field_email` y `admin_field_status`. Los mensajes de
  zod de core son para el CLI y no se muestran. Se responde `fail(400, { action, ok: false, message,
  errors, values })` (`data-model.md`) y la página conserva lo escrito.
- Un `AdminError` del servicio se muestra con `adminErrorMessage(code)`, el mismo texto que el CLI
  (FR-004, FR-020). Para el error de duplicado (`client_exists`, `project_exists`) se marca el campo
  del identificador. `admin_error_not_found` (que menciona `AVANCES_ADMIN_TOKEN`) nunca se usa en la
  página: un proyecto inexistente en la dirección es el 404 de R3.
- Una excepción que no es `AdminError` → `console.error` con `describeError()` (002, sin correos ni
  códigos), sin los datos del formulario, y `fail(500, { message: admin_error_internal_error })`
  (FR-021).

## R9 · Lecturas que faltan en los servicios de 005

Los servicios de 005 no tienen "lista de administradores" ni "specs con estado guardado".

- **Decisión:** dos funciones nuevas, solo de lectura, en los archivos de 005:
  - `listAdmins(deps)` en `admins.ts`: correo y si ya entró, ordenados por correo.
  - `listSpecStates(deps, projectSlug)` en `specs.ts`: id, estado, tareas, rama y `updatedAt`,
    ordenados por id. Lanza `AdminError('project_not_found')` igual que los demás.
- No se agregan a `/api/admin` ni al CLI: el contrato §5.2 no cambia.
- Encabezado de la página del proyecto: `findProjectAccess(db, admin, slug)` de `lib/server/projects.ts`
  (002), que con un admin devuelve cualquier proyecto con nombre, estado, cierre y cliente. Devuelve
  `null` para un proyecto inexistente o un slug inválido → `error(404, 'Not found')`.
- `revocarToken` comprueba que el id pertenezca al proyecto de la página (`listTokens`) en los dos
  pasos, también cuando llega `confirmar=si`; si no, responde `token_not_found`. `revokeToken` no
  filtra por proyecto: sin esa comprobación, un `tokenId` ajeno se revocaría.
- `quitarMiembro` comprueba la membresía con `listMembers` antes de confirmar (`member_not_found`).

## R10 · Fechas, números y textos

- Las fechas de los servicios llegan como `Date`. Se muestran con `formatDate` y `formatTime` de
  `#lib/format.js` (004, `es-MX`, `America/Mexico_City`, T52 y T55); los conteos, con `formatCount`.
  007 no cambia `format.ts`; si necesita un formato nuevo, lo agrega al final.
- Todos los textos van en `messages/es.json`, con el prefijo `admin_` y en un bloque insertado justo
  después de `admin_error_internal_error`. Los plurales ("1 token vigente más", "3 tokens vigentes
  más") usan `declarations` y `match`, como el bloque `project_*` de 004 (probado con 0, 1 y 2).

## R11 · Caché y cabeceras

- `/admin/+layout.server.ts` llama a `setHeaders({ 'cache-control': 'private, no-store' })` en su
  `load`. Como los `load` vuelven a correr después de cada action (R2), la respuesta con el token
  también la lleva.
- Las cabeceras de §11 (`noindex`, CSP con nonce) las pone `hooks.server.ts` sin cambios.
- Una prueba comprueba la cabecera del `load`; la prueba de navegador la comprueba en la respuesta real
  de "Generar token".

## R12 · CSRF

La protección es la de SvelteKit para formularios: un POST con `Content-Type` de formulario y un
`Origin` distinto de `paths.origin` (`https://avances.astel.mx`) responde 403 antes de llegar a la
action. La verificó 002 (riesgo cerrado) y la fija `paths-origin.test.ts`. En `pnpm dev` SvelteKit no
la revisa. En `pnpm preview` rechaza incluso `localhost`, por la misma razón que en `/login` (deuda
conocida de 002).

- **Decisión:** sin código propio. Verificación manual en `pnpm preview` con `curl` y un `Origin`
  ajeno → 403 (quickstart §5).

## R13 · Sesión perdida a mitad de un formulario

- `requireAdmin` sin sesión redirige a `/login?redirectTo=<ruta y query>`. En un POST, la query trae
  `?/crearCliente`. Volver ahí después de entrar abriría la página con un parámetro sin sentido.
- **Decisión:** `adminAction` llama a `requireAdmin` con la URL **sin query**. Tras entrar, la persona
  vuelve a la página (GET), no al envío (spec, Edge Cases). Si la sesión no se pudo leer
  (`authUnavailable`), 503 como en el resto del portal.
- El permiso se lee de la base en cada petición: Better Auth no tiene `cookieCache` configurado y el
  hook toma `isAdmin` de `getSession` (`hook.ts:50`). Quitar el permiso por CLI surte efecto en la
  siguiente petición (US6, escenario 3).

## R14 · Pruebas

- **Integración (Vitest):** por página, contra D1 local con `createTestD1()` y `fillTestEnv()`,
  llamando a `load` y a `actions[nombre]` con un `RequestEvent` falso. Es el patrón de
  `login/page.server.test.ts`.
  - Una prueba de frontera recorre todas las actions con viewer y sin sesión.
  - Una prueba recorre el flujo SC-002: crear cliente, proyecto, invitar y generar token con las
    actions; enviar con `handleIngest` de 003 usando el token devuelto; entrar como el invitado con
    `createLoginHarness` y ver el proyecto con `requireProjectMember`.
- **Componentes:** `renderHtml()` de `lib/components/project/render-html.ts` (004; se importa sin
  cambios).
- **Navegador:** `e2e/admin.e2e.ts` con la configuración de Playwright que ya está en `main`:
  - entrar como admin, crear y generar token;
  - el token se ve una vez;
  - confirmar y cancelar;
  - el viewer recibe en `/admin` el mismo 404 (estado y texto visible) que en `/p/no-existe`;
  - el enlace "Administración" lo ve el admin y no el viewer;
  - 360 px sin desplazamiento y JavaScript desactivado.
  Corre en el job `navegador` del CI (de 006) en el PR.
- **Accesibilidad:** `e2e/lighthouse.ts` agrega `/admin` y la página de un proyecto, medidas con
  sesión de admin (SC-007, ≥ 95). Solo en local (T50).
- RAM: solo pruebas del archivo que se toca durante el trabajo; suite completa, Playwright o
  Lighthouse de uno en uno entre worktrees (D6).

## R15 · Enlace "Administración" en la cabecera (T84)

Con un solo proyecto, `/` redirige a `/p/<slug>`, así que un enlace puesto solo en la página de inicio
no se vería. El dueño decidió que vaya en la cabecera de todas las páginas con sesión.

- **Decisión:** un componente `AdminLink.svelte` en las cabeceras de `/`, `/p/[slug]` y (dentro de
  `AdminHeader`) las de `/admin`. Las `load` de `/` y `/p/[slug]` agregan `isAdmin: true` solo para un
  admin; para un viewer el campo no existe.
- La redirección de `/` no cambia. `page.server.test.ts` de las dos rutas se amplía con el caso
  admin/viewer.
- Alternativa descartada: una `load` en el layout raíz. Mandaría el dato a todas las páginas, incluidas
  `/login` y la de error.

## R16 · Agente implementador

**Propuesta: Antigravity** (worker de Orca `--agent antigravity`, el modelo más capaz disponible en
razonamiento medio, nivel Medio). **Respaldo:** Sonnet 5.5 · `medium`.

- Antigravity implementó 005 (los servicios que 007 usa) con éxito en el primer intento: 84 tareas,
  check, test y lint en verde, y solo observaciones menores en la revisión (W2). W4 lo deja disponible
  también para niveles más altos.
- 007 es CRUD sobre servicios probados, con las piezas delicadas ya resueltas en este plan (R2, R3,
  R6).
- Reparte el consumo entre proveedores.
- **Condiciones del encargo:**
  - repetir la regla de una tarea por commit (en 005 agrupó hasta 15);
  - respetar D6 (RAM: una suite pesada a la vez);
  - revisión independiente con Sonnet 5.5 · `high` (W3: spec de nivel Medio que toca la frontera de
    admin).
