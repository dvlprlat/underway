# Contrato · páginas `/admin` (rutas, actions y pantallas)

Interfaz que ve el administrador. Todo se pinta en el servidor (`csr = false`, research R4) con
formularios nativos `method="POST"`. Textos solo en Paraglide (`admin_*`), fechas con `#lib/format.js`.

## Rutas

| Ruta | Archivo | Qué hace |
|---|---|---|
| `/admin/*` | `routes/admin/+layout.server.ts` | `requireAdmin(event)` en el `load`, `export const csr = false`, `setHeaders({ 'cache-control': 'private, no-store' })` y devuelve `{ adminEmail }`. **Sin `+layout.svelte`** (R3) |
| `/admin` | `routes/admin/+page.server.ts`, `+page.svelte` | Clientes y proyectos, nuevo cliente, nuevo proyecto, renombrar cliente, lista de administradores |
| `/admin/proyectos/[slug]` | `routes/admin/proyectos/[slug]/+page.server.ts`, `+page.svelte` | Un proyecto: nombre y estado, miembros, tokens y specs con estado guardado |

**Cada `load` de página de `/admin` empieza por `const admin = requireAdmin(event)`**, antes de
cualquier consulta. SvelteKit corre las `load` de página en paralelo con la del layout, así que la
guardia del layout no impide que la página consulte la base.

Acceso (FR-001, R2, R3, R13):

| Quién | `GET` | `POST ?/accion` |
|---|---|---|
| Sin sesión | 303 `/login?redirectTo=<ruta>` | 303 `/login?redirectTo=<ruta sin query>`; no se ejecuta nada |
| Sesión no leída (`authUnavailable`) | 503 | 503 |
| Viewer | 404, mismo texto visible que `/p/no-existe`; no se consulta nada | 404, mismo texto visible; no se ejecuta nada |
| Admin, proyecto inexistente o slug inválido | 404, mismo texto visible | 404 |
| Admin | 200 | 200 (éxito o confirmación) · 400/404/409/500 (`fail`) |
| `POST` con `Origin` ajeno | 403 de SvelteKit (CSRF, R12) | |

Toda action está envuelta en `adminAction` (ver `page-helpers.md`). Una action sin el envoltorio rompe
la prueba de frontera.

## `/admin`

Orden de la página, de arriba abajo:

1. `AdminHeader`: nombre del portal, enlace "Administración" (`AdminLink`, a `/admin`, T84), el correo
   del admin, enlace "Tus proyectos" (`/`) y "Cerrar sesión" (`LogoutButton` de 002).
2. Mensaje del resultado de la última action, si lo hay (`role="status"` para éxito; `role="alert"`
   para error).
3. **Clientes y proyectos.** Por cliente (orden por nombre): nombre, identificador y fecha de alta. Debajo,
   sus proyectos: nombre (enlace a `/admin/proyectos/[slug]`), identificador, estado ("Activo" o
   "Terminado · fecha") y "N miembros". Un cliente sin proyectos dice "Sin proyectos todavía".
   - "Cambiar nombre" del cliente: `<details>` cerrado con un formulario (`renombrarCliente`).
   - Sin clientes: mensaje "Todavía no hay clientes. Empieza por crear uno."
4. **Nuevo cliente** (`crearCliente`): identificador, nombre.
5. **Nuevo proyecto** (`crearProyecto`): cliente (`<select>` con los clientes, por nombre),
   identificador, nombre. Sin clientes, la sección explica que primero hay que crear uno y no muestra
   el formulario.
6. **Administradores** (solo lectura, T82): lista de correos con "ya entró" o "todavía no entra", y la
   nota con el comando `node templates/avances.mjs admin usuario admin --email <correo> [--quitar]`.

### Actions de `/admin`

| Action | Campos | Servicio | Éxito | Errores |
|---|---|---|---|---|
| `crearCliente` | `slug`, `name` | `createClient` | "Cliente {name} creado." | 400 por campo; 409 `client_exists` (en `slug`) |
| `renombrarCliente` | `slug` (oculto), `name` | `renameClient` | "Nombre cambiado: antes {previous}." o "El nombre ya era ese; no hubo cambios." | 400 `name`; 404 `client_not_found` |
| `crearProyecto` | `clientSlug`, `slug`, `name` | `createProject` | "Proyecto {name} creado." con enlace a su página | 400 por campo; 404 `client_not_found` (en `clientSlug`); 409 `project_exists` (en `slug`) |

## `/admin/proyectos/[slug]`

Orden:

1. `AdminHeader` con enlace "Volver a la administración" (`/admin`).
2. Título: nombre del proyecto; debajo, el cliente, el identificador, el estado y un enlace "Ver como
   cliente" (`/p/[slug]`).
3. Mensaje del resultado; o bien, si la action devolvió `confirm`, **solo** la pantalla de confirmación
   (`ConfirmPanel`) en lugar del resto de la página (T81).
4. Si la action fue `generarToken` con éxito: `TokenReveal` arriba de todo (ver abajo).
5. **Proyecto:** "Cambiar nombre" (`renombrarProyecto`) y "Marcar como terminado" o "Reabrir"
   (`cambiarEstado`, un botón según el estado actual).
6. **Miembros:** lista (correo; "ya entró" o "todavía no entra"; "Admin" si lo es; "miembro desde
   {fecha}"); cada uno con botón "Quitar" (`quitarMiembro`, paso 1). Formulario "Invitar" (`invitar`:
   correo). Sin miembros: "Nadie tiene acceso todavía."
7. **Tokens de ingesta:** lista (prefijo `avn_k3…`, creado {fecha y hora}, último uso {fecha y hora} o
   "nunca usado", "Vigente" o "Revocado el {fecha}"); cada vigente con botón "Revocar" (`revocarToken`,
   paso 1). Botón "Generar token" (`generarToken`). Sin tokens: "Este proyecto no tiene tokens; el
   repo no puede enviar avance."
8. **Specs con avance guardado:** lista (id, estado, "N de M tareas", rama, actualizado {fecha y
   hora}); cada uno con botón "Reiniciar" (`reiniciarSpec`, paso 1). Sin datos: "Todavía no llega
   avance de ningún spec."

### Actions de `/admin/proyectos/[slug]`

El slug sale siempre de `event.params.slug`, nunca de un campo del formulario.

| Action | Campos | Servicio | Éxito | Errores |
|---|---|---|---|---|
| `renombrarProyecto` | `name` | `updateProject({ name })` | "Nombre cambiado: antes {previous}." o "sin cambios" | 400 `name`; 404 `project_not_found` |
| `cambiarEstado` | `status` (`active` o `finished`) | `updateProject({ status })` | "Proyecto marcado como terminado." / "Proyecto reabierto." / "sin cambios" | 400 `status` |
| `invitar` | `email` | `addMember` | Según el resultado: "Invitaste a {email}." + ("Se creó su cuenta." si `userCreated`) + ("Le enviamos un aviso por correo." o, si `notified` es `false` con membresía nueva, `role="alert"`: "No se pudo enviar el aviso; avísale tú que ya puede entrar en {origin}/login."). Si ya era miembro: "{email} ya era miembro; no se envió otro aviso." | 400 `invalid_email` (en `email`) |
| `quitarMiembro` | `email`, `confirmar?` | `listMembers` (comprobar) → `removeMember` | "Quitaste a {email}. Su cuenta sigue existiendo." | 404 `member_not_found` |
| `generarToken` | (ninguno) | `createToken` | `reveal` (ver abajo) | 500 |
| `revocarToken` | `tokenId`, `confirmar?` | `listTokens(params.slug)` (comprobar que es de este proyecto, **con y sin** `confirmar=si`) → `revokeToken` | "Token {prefix}… revocado." o "Ese token ya estaba revocado." (`changed: false`) | 404 `token_not_found` |
| `reiniciarSpec` | `specId`, `confirmar?` | `listSpecStates` (comprobar) → `resetSpec` | "Se borró el avance guardado de {specId}. Volverá con el siguiente envío del repo." | 404 `spec_state_not_found` |

### Pantalla de confirmación (T81, research R6)

`quitarMiembro`, `revocarToken` y `reiniciarSpec` **sin** `confirmar=si` no cambian nada: comprueban
que el objeto exista y devuelven `{ action, confirm }`. La página muestra solo:

- título (`h2`, lo primero dentro de `main`, sin `autofocus`), por ejemplo "¿Revocar el token avn_k3…
  de Tienda en línea?";
- consecuencia:
  - quitar: "{email} dejará de ver este proyecto desde su siguiente visita. Su cuenta no se borra; puedes
    volver a invitarle.";
  - revocar: "El repo que use este token ya no podrá enviar avance." y, si es el único vigente, además:
    "Es el único token vigente: los envíos fallarán hasta que generes uno nuevo y lo guardes en el
    secreto AVANCES_TOKEN del repo.";
  - reiniciar: "Se borra el avance guardado de {specId}. El historial de envíos se conserva y el spec
    vuelve con el siguiente envío que lo incluya.";
- formulario `POST ?/<misma action>` con los campos ocultos (`email`, `tokenId` o `specId`) y
  `confirmar=si`, botón "Sí, quitar" / "Sí, revocar" / "Sí, reiniciar" (estilo de peligro);
- enlace "Cancelar" a `/admin/proyectos/[slug]` (GET).

La comprobación de que el objeto es del proyecto de la URL se hace en los **dos** pasos. En
`revocarToken` es indispensable también con `confirmar=si`: `revokeToken` recibe solo el id y no filtra
por proyecto, así que un `tokenId` ajeno responde `token_not_found` sin revocar nada.

Si al confirmar el objeto ya no existe (otro admin se adelantó), la respuesta es el error de la tabla
de arriba, no un 500.

### Token recién generado (FR-014, T62, T83)

`generarToken` devuelve `{ action, ok: true, message, reveal: { token, prefix, otherActive } }`. La
página muestra `TokenReveal` arriba de todo:

- título "Token nuevo para {proyecto}";
- el token completo en un `<code>` (o un `<input readonly>` seleccionable), con `wrap-anywhere`;
- aviso destacado: "Cópialo ahora: no se volverá a mostrar.";
- "Guárdalo en el repo del proyecto como secreto de GitHub Actions con el nombre AVANCES_TOKEN.";
- según `otherActive`: "Este proyecto no tiene otros tokens vigentes." o "Este proyecto tiene N
  token(s) vigente(s) más. Cuando el repo use el nuevo, revoca los que ya no sirvan." (plural de
  Paraglide);
- nota de recarga (T83): "Si recargas esta página, el navegador puede generar otro token."

El token solo vive en esa respuesta: no se guarda en `values`, en la dirección, en cookies ni en
registros. Con `csr = false` no se copia a un `<script>` de hidratación (R4). Cualquier GET posterior
de la página solo muestra el prefijo.

## Enlace "Administración" en la cabecera (FR-005, T84)

Aparece en todas las páginas con sesión que tienen cabecera, junto a "Cerrar sesión":

| Página | Cómo llega el dato |
|---|---|
| `/` | `routes/+page.server.ts` agrega `isAdmin: true` solo si la persona es admin |
| `/p/[slug]` | `routes/p/[slug]/+page.server.ts` agrega `isAdmin: true` solo si es admin |
| `/admin`, `/admin/proyectos/[slug]` | Siempre: ya pasaron `requireAdmin`; lo pinta `AdminHeader` |

- Para un viewer el campo **no existe** en los datos de la `load` (no es `isAdmin: false`): no recibe
  nada sobre la administración.
- Las páginas lo pintan con `AdminLink` (`lib/components/AdminLink.svelte`), pasándole
  `resolve('/admin')`.
- La redirección de `/` a `/p/<slug>` con un solo proyecto no cambia; por eso el enlace también va en
  la página del proyecto.
- La página de error y `/login` no lo llevan.

## Accesibilidad y diseño (FR-023, SC-006, SC-007)

- Cada campo con `<label>` visible; errores asociados con `aria-describedby` y `aria-invalid="true"`.
- Un `h1` por página; secciones con `h2`; listas como `<ul>` o `<table>` con encabezados (`<th
  scope="col">`). En 360 px las tablas se vuelven listas apiladas o se reemplazan por `<ul>`: nada de
  desplazamiento horizontal de la página.
- Botones de peligro (Quitar, Revocar, Reiniciar, "Sí, …") con texto, no solo color; contraste AA.
- Estilos con Tailwind y las clases comunes de `routes/layout.css` (`field`, `button`, `link`, `error`),
  sin `style=` en línea (CSP). Si hace falta una clase común nueva (por ejemplo `button-danger`), se
  define en `lib/components/admin/` con utilidades de Tailwind en el componente, sin tocar
  `layout.css`.
- Textos largos (nombres, correos y tokens) con `wrap-anywhere`.

## Componentes (`lib/components/admin/`)

| Componente | Props | Notas |
|---|---|---|
| `AdminHeader.svelte` | `adminEmail`, `adminHref`, `backHref?`, `backLabel?` | Usa `AdminLink` y `LogoutButton` de 002 |
| `../AdminLink.svelte` | `href` | Enlace "Administración" (T84); fuera de `admin/` porque también lo usan `/` y `/p/[slug]` |
| `ActionMessage.svelte` | `result` (o `null`), `action` | Muestra el mensaje si `result.action === action`; `role` según `ok` |
| `FieldError.svelte` | `id`, `message?` | Texto del error de un campo |
| `ConfirmPanel.svelte` | `confirmation`, `action`, `cancelHref` | Pantalla de T81 |
| `TokenReveal.svelte` | `reveal`, `projectName` | Pantalla del token |
| `ProjectStatusText.svelte` | `status`, `closedAt` | "Activo" o "Terminado · fecha" con `project_status_*` |

Ningún componente importa `$app/*` (así se prueban con `renderHtml`); las rutas les pasan los enlaces ya
resueltos.
