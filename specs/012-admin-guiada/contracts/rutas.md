# Contrato: rutas y acciones

Toda página: `requireAdmin(event)` en la primera línea de su `load`; sin `+layout.svelte` ni `+error.svelte` en `/admin`
(007 R3); `csr = false`; `Cache-Control: private, no-store`. Toda acción: envuelta en `adminAction`. Un proyecto inexistente
responde el mismo 404.

| Ruta | Muestra | Acciones |
|---|---|---|
| `/admin` | Inicio. `?terminados=1` lista los terminados. `?state=<dirección>` de un proyecto existente → 303 a su paso 2 | |
| `/admin/nuevo` | Paso 1. `?cliente=<identificador>` lo deja elegido | `crear` |
| `/admin/nuevo/[slug]` | Pasos 1 a 3 y final. `?paso=nombre\|repo\|cliente` | `corregir`, `conectarRepo`, `actualizarRepos`, `releerRepo`, `generarToken`, `invitar` |
| `/admin/proyectos/[slug]` | Resumen | `invitar`, `reenviarInvitacion` |
| `/admin/proyectos/[slug]/personas` | Personas | `invitar`, `reenviarInvitacion`, `quitarMiembro`* |
| `/admin/proyectos/[slug]/repositorio` | Repositorio y llaves | `conectarRepo`, `actualizarRepos`, `releerRepo`, `desconectarRepo`*, `generarToken`, `revocarToken`* |
| `/admin/proyectos/[slug]/ajustes` | Ajustes | `renombrarProyecto`, `cambiarDireccion`, `cambiarEstado`, `reiniciarSpec`* |
| `/admin/clientes` | Clientes | `crearCliente`, `renombrarCliente` |
| `/admin/administradores` | Administradores, solo lectura | |

\* Confirmación en dos pasos (T81). "Cancelar" vuelve a la misma pestaña.

Las rutas de hoy (`/admin`, `/admin/proyectos/[slug]`) siguen sirviendo; ninguna necesita redirección. `/api/admin/*`,
`/api/ingest`, `/api/github/webhook` y el CLI no cambian.

## Dentro del alta

- `crear`: 303 a `/admin/nuevo/{slug}`.
- `conectarRepo`: lectura correcta → 303 a `?paso=cliente`; con error → paso 2 con el repo conectado, el error y "Seguir".
- `invitar`: muestra el final, con lo que quedó pendiente.
- "Hacerlo después": paso 2 → `?paso=cliente`; paso 3 → página del proyecto.
- Sin App de GitHub: el paso 2 muestra la llave de envío. Con App, la llave se ofrece en Repositorio.
- `corregir` (y `cambiarDireccion` en Ajustes) envían oculto `projectId`. Con doble clic, el segundo envío llega a la dirección
  vieja: si ese mismo proyecto, sin estrenar, ya tiene la dirección (y el nombre) pedidos, 303 a la nueva; si no, 404.

## Lista de repos

Primero los que comparten una palabra de 3 letras o más con el nombre del proyecto o del cliente (con `slugFromName`), luego
por cuenta y nombre. Con más de 8, el resto va en "Ver otros N repos", dentro del mismo grupo de opciones. Ninguno viene
elegido. Se muestra la cuenta junto a cada uno (T124).

## Archivos

```
lib/server/admin/  facts.ts · attention.ts · steps.ts · onboarding.ts · overview.ts
lib/server/admin/actions/  people.ts · repo.ts · keys.ts · settings.ts
lib/components/admin/  AdminPage · ProjectPage · ProjectRow · NoticeBanner · Stepper · Disclosure · RepoPicker
                       RepoStatus · RepoError · SendKeys · PeopleList · InviteForm
                       (se conservan ActionMessage, ConfirmPanel, FieldError, FieldHelp, TokenReveal, con los colores nuevos)
```

`AdminPage` pinta fondo, `TopBar` y título; `ProjectPage` agrega ruta, pestañas y "Ver como cliente". Son componentes, no
layouts. `TopBar` recibe `adminSection` y, con él, muestra Proyectos, Administradores y Cerrar sesión; sin él no cambia.
Se borran `AdminHeader`, `AdminLink`, `LogoutButton`, `HowItWorks`, `RepoGuide`, `GithubSection` y `ProjectStatusText`.

## Pruebas de frontera

`boundary.test.ts` descubre con `import.meta.glob` cada `+page.server.ts` bajo `routes/admin`:

1. Cada `load` y cada acción, como cliente → 404 idéntico al de una página inexistente, sin escribir, sin correo, sin llamar a
   GitHub y sin el dato del proyecto en la respuesta; sin sesión → 303 a `/login`.
2. Cada acción de proyecto con un proyecto inexistente: nada cambia.
3. Ninguna cambia `user.is_admin`.
4. Las marcadas con * no cambian nada sin `confirmar=si`.
5. La lista de acciones encontradas es exactamente la de la tabla: una nueva sin contrato rompe la prueba.
6. Revocar, quitar y borrar avance con un objeto de **otro** proyecto: error y nada cambia.
7. La respuesta de `generarToken` es la única que contiene la llave; ni un `load` posterior ni los registros la llevan.
