# Contrato: inventario de funciones

Todo lo que hoy hace `/admin` y dónde queda. Cada fila tiene una prueba en su lugar nuevo (SC-005). Las rutas de la
columna "Prueba" son de `apps/portal/src/`, salvo `e2e/`.

| # | Hoy | Queda en | Prueba |
|---|---|---|---|
| 1 | Ver clientes con sus proyectos, fecha de alta e identificador | `/admin/clientes` | `routes/admin/clientes/page.server.test.ts`: "lista clientes con sus proyectos…" |
| 2 | Crear cliente, con identificador | Alta, paso 1; sin proyecto o con identificador propio: `/admin/clientes` | `routes/admin/nuevo/page.server.test.ts`: "crear redirige 303…"; `clientes`: "crearCliente genera identificador automático…"; `e2e/admin.e2e.ts`: "clientes sin JavaScript…" |
| 3 | Cambiar el nombre de un cliente | `/admin/clientes`, con enlace desde Ajustes | `routes/admin/clientes/page.server.test.ts`: "renombrarCliente cambia el nombre…"; `ajustes`: enlace a `/admin/clientes` en "proyecto con uso…" |
| 4 | Crear proyecto, con identificador | Alta, paso 1 ("Elegir la dirección") | `routes/admin/nuevo/page.server.test.ts`: "asigna cada error a su campo…"; `lib/server/admin/onboarding.integration.test.ts`: "dirección escrita a mano y libre…" |
| 5 | Ver estado, fecha de cierre y número de miembros de cada proyecto | Inicio; cierre, en terminados | `routes/admin/page.server.test.ts`: "agrupa y ordena los seis avisos…" (miembros, terminados y su fecha) |
| 6 | Ver identificador del proyecto | Ajustes, y paso 1 del alta | `routes/admin/proyectos/[slug]/ajustes/page.server.test.ts`: "proyecto con uso…"; `nuevo/[slug]`: "corregir (?paso=nombre)…" |
| 7 | Ver como cliente | Encabezado de las cuatro pestañas | `lib/components/admin/admin-page.test.ts`: "pinta la ruta, «Ver como cliente», las cuatro pestañas…" |
| 8 | Cambiar el nombre del proyecto | Ajustes, y paso 1 del alta | `routes/admin/proyectos/[slug]/ajustes/page.server.test.ts`: "renombrar, terminar, reabrir…"; `nuevo/[slug]`: "corregir (?paso=nombre)…" |
| 9 | Marcar como terminado / reabrir | Ajustes | `routes/admin/proyectos/[slug]/ajustes/page.server.test.ts`: "renombrar, terminar, reabrir…" |
| 10 | Ver miembros: correo, si entró, desde cuándo, si es administrador | Personas | `routes/admin/proyectos/[slug]/personas/page.server.test.ts`: "load devuelve proyecto y lista de personas…" |
| 11 | Invitar | Resumen, Personas y paso 3 | `routes/admin/proyectos/[slug]/page.server.test.ts`: "invitar: cuenta nueva…"; `personas`: "invitar envía correo…"; `nuevo/[slug]`: "paso 3 e invitar…" |
| 12 | Quitar, con confirmación | Personas | `routes/admin/proyectos/[slug]/personas/page.server.test.ts`: "quitarMiembro pide confirmación…" |
| 13 | Instalar la App y elegir repo | Repositorio y paso 2 | `lib/components/admin/repo-components.test.ts`: "0 repos…" y "8 repos…"; `nuevo/[slug]`: "paso 2 con App de GitHub…" |
| 14 | Actualizar la lista de repos | Repositorio y paso 2 ("No veo mi repo") | `routes/admin/proyectos/[slug]/repositorio/page.server.test.ts`: "releerRepo con error… actualizarRepos…"; `repo-components`: "0 repos…" |
| 15 | Conectar un repo, con lectura inmediata | Repositorio y paso 2 | `routes/admin/nuevo/[slug]/page.server.test.ts`: "paso 2 con App de GitHub…"; `flow.integration.test.ts`: "alta guiada completa con GitHub de prueba…" |
| 16 | Última lectura (fecha, rama, commit), error con su lista y "sin acceso" | Repositorio; resumen en Resumen | `lib/components/admin/repo-components.test.ts`: "conectado activo…" y "no_access…"; `[slug]/page.server.test.ts`: "proyecto con avance, repo con error…" |
| 17 | Volver a leer todo | Repositorio, y paso 2 si hubo error | `routes/admin/proyectos/[slug]/repositorio/page.server.test.ts`: "releerRepo con error…"; `repo-components`: "modo wizard tras error…" |
| 18 | Desconectar, con confirmación | Repositorio | `routes/admin/boundary.test.ts`: "las acciones que cortan algo no cambian nada sin confirmar=si…"; `e2e/admin.e2e.ts`: "cuatro pestañas y confirmación sin JavaScript…" |
| 19 | Aviso de dos caminos (repo y llave) | Repositorio | `routes/admin/proyectos/[slug]/repositorio/page.server.test.ts`: "repo conectado y llave vigente a la vez…" |
| 20 | Generar token, visto una sola vez, con cuántos otros hay | Repositorio, plegado; paso 2 sin App | `routes/admin/proyectos/[slug]/repositorio/page.server.test.ts`: "con llaves vigentes o recién generada…"; `admin-page.test.ts`: llave nueva con las otras vigentes |
| 21 | Ver tokens: prefijo, estado, fechas, último uso | Repositorio, plegado | `lib/components/admin/components.test.ts`: "llave vigente en SendKeys…" y "llave revocada en SendKeys…" |
| 22 | Revocar, con confirmación y aviso si es el único | Repositorio, plegado | `routes/admin/proyectos/[slug]/repositorio/page.server.test.ts`: "generarToken… revocarToken…"; `e2e/admin.e2e.ts`: "cuatro pestañas del proyecto…" (aviso de única) |
| 23 | Guía para conectar con workflow y token | Repositorio, "Pasos para preparar el repo" | `routes/admin/proyectos/[slug]/repositorio/page.server.test.ts`: "sin App configurada: muestra Llave de envío…" |
| 24 | Ver partes con avance guardado (id, estado, tareas, rama, fecha) | Ajustes, plegado; avance por parte en Resumen | `routes/admin/proyectos/[slug]/ajustes/page.server.test.ts`: "renombrar, terminar, reabrir y borrar avance…"; `lib/server/admin/overview.integration.test.ts` |
| 25 | Reiniciar un spec, con confirmación y registro del día | Ajustes, "Borrar el avance guardado de una parte" | `routes/admin/proyectos/[slug]/ajustes/page.server.test.ts`: "renombrar… borrar avance…"; `lib/server/admin/specs.integration.test.ts`: "resetSpec registra el día…" |
| 26 | Lista de administradores y comando para cambiarlos | `/admin/administradores` | `routes/admin/administradores/page.server.test.ts`: "lista administradores…" |
| 27 | Ver con qué cuenta entraste | `/admin/administradores`, "Tu cuenta" | `routes/admin/administradores/page.server.test.ts`: "lista administradores, marca Tu cuenta…" |
| 28 | Ir a tus proyectos y cerrar sesión | Logo y barra superior | `lib/components/brand-ui.test.ts`: barra de administración (logo, Proyectos, Cerrar sesión) |

Nuevo: avisos, volver a invitar, corregir la dirección, crear cliente y proyecto juntos.
