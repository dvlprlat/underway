# Plan de specs · v1

La v1 se divide en cinco specs de Spec Kit y la v1.1 en dos más. Cada uno trae su alcance, dependencias, si se puede trabajar en paralelo, modelo y nivel de esfuerzo, y criterios de aceptación. El orquestador (Claude Code) usa este archivo para escribir cada `spec.md` y para asignar el trabajo.

Fecha objetivo de la v1: alrededor del 14 de diciembre de 2026 (arranque del primer proyecto de cliente que la usará).

**Alcance de la v1 mínima (decisión T27, 2026-12-08):** 001, 002, 003, 005 (comandos `admin` del CLI y `/api/admin`, sin página) y una 004 básica (etapas, specs, %, conteo y fechas). Pendientes del cliente, avisos de cambios, desplegable de tareas y la página `/admin` pasan a la v1.1 (specs 006 y 007). Los datos que esas pantallas usarán se reciben y se guardan desde la v1, así que la v1.1 no cambia el contrato de ingesta.

El repo del cliente no tiene que esperar al portal: puede arrancar con su `.avances.yml` y su workflow (sin el secreto `AVANCES_TOKEN`, el CLI solo valida). Cuando el portal esté en línea y el proyecto dado de alta, `avances push --all` carga lo acumulado.

## Orden y paralelismo

```
001-base ──┬── 002-acceso ──┬── 004-portal ──┬── 006-detalle-cliente   (v1.1)
           │                │                │
           └── 003-ingesta ─┴── 005-admin ───┴── 007-admin-web         (v1.1)
```

| Ola | Specs | Se puede en paralelo | Condición para empezar |
|---|---|---|---|
| 1 | 001-base | No | Repo creado, Workers Paid activo |
| 2 | 002-acceso, 003-ingesta | Sí, en dos worktrees | 001 con merge en `main` y su handoff escrito |
| 3 | 004-portal, 005-admin | Sí, en dos worktrees | 002 y 003 con merge y handoffs escritos |
| 4 (v1.1) | 006-detalle-cliente, 007-admin-web | Sí, en dos worktrees | 004 y 005 con merge y handoffs escritos |

Cada worktree es un worktree de Orca con rama `NNN-nombre` creada desde `main` (ver `AGENTS.md`).

Por qué funciona el paralelismo: el spec 001 define el esquema completo de base de datos, así que 002 y 003 no generan migraciones que choquen. 002 toca `auth` y `hooks`; 003 toca `packages/core`, `packages/cli` y `/api/ingest`. En la ola 3, 004 toca las rutas del cliente y 005 las de admin y los comandos `admin` del CLI.

Si dos specs paralelos necesitan cambiar el mismo archivo (por ejemplo `hooks.server.ts` o el esquema), el segundo en hacer merge resuelve el conflicto y lo anota en su handoff.

## Niveles de esfuerzo

| Nivel | Cuándo | Claude Code | Otro agente (Antigravity u otro) |
|---|---|---|---|
| Medio | Configuración conocida, CRUD | Sonnet 5.5 · `medium` | Modelo general, razonamiento medio |
| Medio-alto | UI con muchas reglas de presentación | Sonnet 5.5 · `high` | Modelo general, razonamiento alto |
| Alto | Seguridad, lógica de dominio, casos borde | Opus 5.5 · `high` | El modelo más capaz disponible, razonamiento alto |
| Orquestación | Escribir y revisar spec, plan y tareas; revisar handoffs | Opus 5.5 · `high` | No delegar: lo hace siempre Claude Code |

Para los niveles Medio, Medio-alto y Alto, el implementador puede ser Claude Code o Antigravity (decisiones W2 y W4): el orquestador propone uno con su motivo y el dueño decide. La revisión independiente sigue la tabla de abajo, sin importar quién implementó.

### Trabajo auxiliar (decisión W3)

Las tareas que no son implementar un spec se asignan según lo que exigen, no con el nivel del spec al que pertenecen:

| Trabajo | Claude Code |
|---|---|
| Revisión independiente de un spec de nivel Alto (seguridad, dominio) | Opus 5.5 · `high` |
| Revisión independiente de cualquier otro spec | Sonnet 5.5 · `high` |
| Aplicar correcciones ya detalladas punto por punto (specs o código) | Sonnet 5.5 · `medium` |
| Integrar `main` en una rama y resolver choques con instrucciones exactas | Sonnet 5.5 · `medium` |
| Actualizar documentos (`ESTADO.md`, handoffs, contratos) a partir de lo ya decidido | Sonnet 5.5 · `medium` |
| Buscar en el repo, leer registros, comprobaciones de una línea | Haiku 5.5 · `low` o `medium` |

Si una corrección pide decidir algo que el encargo no resuelve, el agente no improvisa: pregunta al orquestador (`ask`) y este lo decide en Opus.

Fases de Spec Kit por spec (en Spec Kit 1.4 los comandos llevan guion): `/speckit-specify`, `/speckit-clarify`, `/speckit-plan` y `/speckit-tasks` los ejecuta el orquestador en el worktree del spec (nivel Orquestación), siempre con `SPECIFY_FEATURE_DIRECTORY=specs/NNN-nombre`. `/speckit-implement` lo ejecuta el agente asignado, en el mismo worktree, con el nivel indicado en cada spec.

---

## 001-base · Fundación técnica

- **Nivel de implementación:** Medio (Sonnet 5.5 · `medium`).
- **Depende de:** nada. **Bloquea:** todo lo demás.
- **Etapa en `.avances.yml`:** Base (técnico).

Alcance:
- Monorepo pnpm: `apps/portal`, `packages/core`, `packages/cli`, `templates/`.
- SvelteKit 3 + `adapter-cloudflare` + TypeScript 6 + Tailwind + Paraglide (solo `es`).
- `wrangler.jsonc` con bindings `DB`, `EMAIL` e `INGEST_RATE_LIMITER` (sección 9), variables y nombres de secretos (sin valores).
- Esquema Drizzle **completo** de la sección 6 de la especificación técnica, incluidas las tablas de Better Auth generadas con su CLI (`user`, `session`, `account`, `verification`, `rateLimit`) y `is_admin` en `user`. Primera migración.
- Scripts del monorepo listados en `AGENTS.md` (`dev`, `check`, `test`, `lint`, `db:*`, `ci:deploy`). `ci:deploy` = `pnpm db:migrate:remote && wrangler deploy` para Workers Builds (decisión T20); se escribe pero no se ejecuta.
- `.node-version` con 24 y `packageManager` con la versión exacta de pnpm en `package.json` (los usa Workers Builds).
- Seed local: un admin, un cliente, un proyecto `demo` con un viewer y un token de ingesta impreso en consola.
- Cabeceras de seguridad y `noindex` en `hooks.server.ts`, CSP con `csp` de SvelteKit en modo `auto` (sección 11), `static/robots.txt`.
- Página `/` temporal que muestre "ok" y la versión.
- Workflow de GitHub Actions `ci` con `check`, `test` y `lint` en cada PR y push a `main` (decisión T29).
- `.avances.yml` del propio repo: ya existe desde la revisión del 8 de diciembre; 001 solo lo mantiene al día.

Fuera de alcance: auth, ingesta, UI real.

Aceptación:
- `pnpm install && pnpm check && pnpm test && pnpm lint` en verde desde un clon limpio.
- `pnpm db:migrate:local && pnpm db:seed:local && pnpm dev` levanta el portal y responde con `X-Robots-Tag: noindex`.
- El esquema coincide tabla por tabla con la especificación técnica.

## 002-acceso · Login con código y aislamiento

- **Nivel de implementación:** Alto (Opus 5.5 · `high`). Es la frontera de seguridad.
- **Depende de:** 001. **En paralelo con:** 003.
- **Etapa:** Acceso.

Alcance:
- Better Auth por request en `hooks.server.ts`, `emailOTP` con `disableSignUp`, 6 dígitos, 10 min, límite de intentos, envío con `EMAIL` vía `waitUntil`.
- Sesión de 30 días; `locals.user` y `locals.session` disponibles en todas las rutas.
- `/login` en dos pasos (correo, código), textos en Paraglide, mensajes de error claros.
- Respuesta idéntica para correos invitados y no invitados; solo los invitados reciben correo.
- Helpers de autorización: `requireUser`, `requireAdmin`, `requireProjectMember(slug)` (404 si no es miembro).
- Función de servicio `inviteMember(projectSlug, email)` que crea el usuario si no existe (la usará 005).
- Plantilla del correo del código.
- `/` redirige al proyecto único o lista los proyectos del usuario.

Aceptación:
- Tests de integración: invitado recibe código y entra; no invitado no recibe correo y ve la misma pantalla; código vencido o incorrecto falla; tras N intentos se bloquea; viewer pide proyecto ajeno → 404; sesión sigue válida al día 29.
- Documentado en el handoff cómo se crean usuarios con registro deshabilitado en la versión instalada de Better Auth.

## 003-ingesta · Del repo al portal

- **Nivel de implementación:** Alto (Opus 5.5 · `high`). Es el núcleo del dominio.
- **Depende de:** 001. **En paralelo con:** 002.
- **Etapa:** Datos.

Alcance:
- `packages/core`: esquema zod de `.avances.yml` y del payload, parser de `tasks.md`, limpieza de texto, derivación de estado, cálculo de %, diff de estados que produce eventos.
- `packages/cli`: `avances validar`, `avances push` con la lógica de ramas (sección 4.1: config solo si `.avances.yml` cambió, respaldo a `merge-base` si el commit base no existe), `--all`, `--base`, `--dry-run`, `--version`. Sin `AVANCES_TOKEN`, `push` valida y sale con 0.
- Build del bundle de un solo archivo sin dependencias `templates/avances.mjs`, con la versión en la cabecera (decisión T19), y un test que compruebe que el bundle corre con `node` sin `node_modules`.
- `POST /api/ingest` completo (sección 5.1): hash de token, binding `INGEST_RATE_LIMITER`, `unknown_spec`, `missing_config`, cálculo previo y un solo `db.batch()`, `tasks_added` solo si el total anterior era mayor que 0.
- `templates/github-workflow.yml` (sección 4.2) y `templates/avances.yml`.
- El repo del portal se reporta a sí mismo con su propio workflow.

Aceptación:
- Tests de `core` con al menos 15 líneas reales de `tasks.md` de Spec Kit, casos de % con specs sin tareas, técnicos y redondeo.
- Test de integración: dos pushes simulados (rama de spec y luego `main` sin cambios en ese spec) no retroceden el avance; el merge lo deja en su estado final.
- `.avances.yml` con un spec faltante hace fallar a `avances validar` con la lista de faltantes.
- El payload de un spec `tecnico` no incluye `items`.
- Un payload con un spec fuera de la config responde `400 unknown_spec` y no escribe nada.
- Un spec que pasa de `planned` a `in_progress` no genera `tasks_added`; uno que pasa de 10 a 12 tareas sí.

## 004-portal · Lo que ve el cliente (básica)

- **Nivel de implementación:** Medio-alto (Sonnet 5.5 · `high`). UI con muchas reglas de presentación.
- **Depende de:** 002 y 003. **En paralelo con:** 005.
- **Etapa:** Portal.

Alcance (v1 básica, sección 10 de la especificación técnica): la vista `/p/[slug]` con encabezado (nombre, cliente, estado, %, conteo, última actualización), etapas con fecha estimada, % y conteo, y sus specs con estado, %, conteo y etiqueta "Técnico". "Sin tareas planeadas todavía" donde no hay tareas contables. Estado vacío para proyectos sin datos. Proyecto terminado. Responsive y accesible.

Fuera de alcance (v1.1, spec 006): pendientes del cliente, "Fecha ajustada", avisos de tareas agregadas, desplegable de tareas.

Aceptación:
- Con el seed y un push de ejemplo, la vista muestra todos los elementos de la v1 básica de la sección 10.
- Ningún texto fijo fuera de Paraglide.
- Prueba de Playwright: login con código (correo simulado) y vista del proyecto en 360 px y 1280 px.
- Lighthouse de accesibilidad ≥ 95 en la vista del proyecto.

## 005-admin · Alta de clientes, proyectos e invitaciones

- **Nivel de implementación:** Medio. **Agente:** Antigravity, como prueba (decisión W2); si la prueba falla, Sonnet 5.5 · `medium`.
- **Depende de:** 002 (sesión, `inviteMember`) y 003 (tokens, `spec_states`). **En paralelo con:** 004.
- **Etapa:** Administración.

Alcance:
- Servicios en `apps/portal/src/lib/server/admin/` y rutas `/api/admin/*` (sección 5.2) con doble auth: `ADMIN_TOKEN` o sesión con `is_admin`.
- Comandos `avances admin ...` del CLI (sección 4), incluido `avances admin usuario admin --email` para crear el primer admin en producción (decisión T28).

Fuera de alcance (v1.1, spec 007): la página `/admin`.

Aceptación:
- Desde el CLI: crear cliente, proyecto, invitar, generar token, hacer push con ese token y ver el proyecto como el invitado.
- Un viewer no puede acceder a `/api/admin/*` (404).

---

## v1.1

Se planean con el mismo flujo cuando la v1 esté en producción. No cambian el contrato de ingesta: los datos ya se guardan desde la v1.

### 006-detalle-cliente · Pendientes, avisos y detalle de tareas

- **Nivel de implementación:** Medio-alto (Sonnet 5.5 · `high`).
- **Depende de:** 004. **En paralelo con:** 007.
- **Etapa:** Portal v1.1.

Alcance: lo que la sección 10 marca como v1.1. Pendientes del cliente con "desde hace N días"; "Fecha ajustada · antes X" (eventos `date_changed` de los últimos 30 días); aviso "Se agregaron N tareas · fecha" (eventos `tasks_added` de los últimos 30 días) y, desde el clarify (decisión T72), "Se quitaron N tareas · fecha" (`tasks_removed`); desplegable cerrado con la lista de tareas para specs con `detalle` true, sin JavaScript obligatorio. La prueba de navegador de la vista pasa al CI (decisión T74).

Aceptación: con eventos de prueba, la vista muestra cada aviso y lo oculta pasados 30 días; un spec técnico o con `detalle: false` no muestra desplegable; Lighthouse de accesibilidad ≥ 95.

### 007-admin-web · Página de administración

- **Nivel de implementación:** Medio. **Agente (plan de 007):** Antigravity, el modelo más capaz disponible en razonamiento medio (W2, W4); respaldo Sonnet 5.5 · `medium`. Revisión independiente: Sonnet 5.5 · `high`.
- **Depende de:** 005. **En paralelo con:** 006.
- **Etapa:** Administración v1.1.

Alcance: página `/admin` mínima sobre los mismos servicios de 005: listas y formularios para cada operación; el token nuevo se muestra una sola vez; enlace "Administración" en la cabecera del portal solo para admins (T84). Excepción (T82): dar o quitar el permiso de administrador sigue solo en el CLI; la página muestra la lista de administradores.

Aceptación: el flujo de aceptación de 005 completo desde `/admin`; un viewer que pide `/admin` recibe 404.

---

## Mejoras (después de la v1.1)

Ajustes pedidos por el dueño con la v1.1 en producción. Etapa "Mejoras" en `.avances.yml` (decisión T93). Se planean con el mismo flujo, uno por spec.

### 008-ayuda-admin · Ayuda en las pantallas de administración

- **Nivel de implementación:** Medio. **Agente (plan de 008, research R6):** Antigravity, el modelo más capaz disponible en razonamiento medio (W2, W4); respaldo Sonnet 5.5 · `medium`. Revisión independiente: Sonnet 5.5 · `high`.
- **Depende de:** 007. **En paralelo con:** ninguno.
- **Etapa:** Mejoras.

Alcance: textos de ayuda en `/admin` y `/admin/proyectos/[slug]`, sin cambios de base de datos, servicios, permisos, rutas, CLI ni vista del cliente. Formato mixto: frase visible bajo cada campo y bloque plegable "¿Cómo funciona?" por sección (T90). Explica el identificador de cliente y de proyecto (T63), nombres, invitar y miembros, tokens de ingesta (secreto `AVANCES_TOKEN` en GitHub), estado del proyecto, reiniciar spec y la lista de administradores (T91); guía "Conectar el repo" abierta hasta el primer envío (T92). Todo texto en Paraglide, incluido el comando de alta de admins que estaba escrito en la página.

Aceptación: cada campo de identificador, nombre e invitación tiene su ayuda asociada al campo; las secciones del proyecto tienen su "¿Cómo funciona?"; cero textos fijos en los componentes de `/admin`; Lighthouse de accesibilidad ≥ 95 en `/admin` y `/admin/proyectos/demo`.

### 009-conexion-github · Conexión del repositorio con GitHub

- **Nivel de implementación:** Alto (firmas, llaves y acceso a repos privados). **Agente (decidido por el dueño, 2026-12-14):** Claude Code, Opus 5.5 · `high`. Revisión independiente: Opus 5.5 · `high`.
- **Depende de:** 003 (ingesta y reglas de cálculo), 005 y 007 (administración). **En paralelo con:** ninguno.
- **Etapa:** Mejoras.

Alcance (diseño "B + actual" elegido por el dueño): una GitHub App en modelo pull. El desarrollador instala la App y elige los repos en la pantalla de GitHub; el administrador asigna repo → proyecto en `/admin/proyectos/[slug]`; en cada push, el webhook avisa al portal y este lee `.avances.yml` y `specs/*/` con un token de instalación, con las mismas reglas de cálculo y eventos que `/api/ingest`. El método actual (workflow + CLI + token de ingesta) se conserva y no cambia. OIDC de Actions queda fuera. Si el alcance resulta grande, se parte antes de `/speckit-tasks` (por ejemplo, 009 conexión y lectura completa, 010 lectura automática por webhook).

Aceptación: un repo nuevo queda conectado y con su avance visible sin agregar workflow, CLI ni secreto al repo; un push actualiza el avance; un webhook sin firma válida no cambia nada; el envío con token sigue funcionando igual.

### 010-nombre-licencia · Nombre (Underway) y licencia

- **Nivel de implementación:** Medio. **Agente (plan de 010, research R7):** Claude Code, Sonnet 5.5 · `medium`; respaldo Antigravity en razonamiento medio. Revisión independiente: Sonnet 5.5 · `high`.
- **Depende de:** 009. **En paralelo con:** ninguno.
- **Etapa:** Mejoras.

Alcance: `LICENSE` (MIT, T140) y `README.md` en la raíz; el CLI se presenta como `underway` 0.3.0, con los avisos de licencia dentro del bundle (T142, T143); el nombre en `AGENTS.md`, constitución, especificación técnica y guías; lista de pasos para que el dueño renombre el repo (T144). No cambian la marca que ve el cliente, los recursos de producción, los paquetes `@avances/*` ni el contrato con los repos (T141). Fuera: hacer público el repo, npm, logotipo, dominio y segundo idioma.

Aceptación: el README explica qué es, para quién y cómo montar una instancia; la ayuda del CLI dice `underway`; el CLI anterior y el nuevo producen el mismo envío; sin cambios de texto para el cliente; tras renombrar el repo, un merge a `main` se despliega.

### 011-reporte-cliente · El portal se lee como un reporte

- **Nivel de implementación:** Medio-alto. **Agente (propuesto en el plan de 011, research R12; lo decide el dueño):** Antigravity, el modelo más capaz disponible en razonamiento alto (W4); respaldo Sonnet 5.5 · `high`. Revisión independiente: Sonnet 5.5 · `high`.
- **Depende de:** 006, 007 y 009. **En paralelo con:** ninguno. **Bloquea:** 012.
- **Etapa:** Mejoras.

Alcance: reporte con encabezado fijo y pestañas Resumen, Etapas e Historial, más "Imprimir completo" (T150 a T159); tabla `project_days` con relleno de lo anterior; entrada, portada, error y correos con la identidad nueva; base visual común y marca de la instancia fuera del repo (T153, T161). No cambian el cálculo del porcentaje, `.avances.yml`, el payload ni la estructura de `/admin`. 45 tareas en tres tramos con dos pausas de revisión.

Aceptación: accesibilidad 100 y AA; teclado y lector de pantalla; sin desborde a 360 px; pruebas con un proyecto corto y uno de 33 partes; comparación con las maquetas en escritorio y celular; el texto de tareas ocultas nunca aparece en el historial ni en las páginas.

### 012-admin-guiada · Administración guiada

- **Nivel de implementación:** Medio-alto. **Agente (propuesto en el plan de 012, research R12; lo decide el dueño):** Antigravity, el modelo más capaz disponible en razonamiento alto (W4), si su cuota alcanza para el tramo; si no, Sonnet 5.5 · `high`. Revisión independiente: Opus 5.5 · `high` para el tramo 1 (permisos, llaves y límites), Sonnet 5.5 · `high` para el resto.
- **Depende de:** 011. **En paralelo con:** ninguno.
- **Etapa:** Mejoras.

Alcance: inicio con los proyectos que necesitan atención (seis avisos calculados, T170), alta en tres pasos (cliente y nombre, repo, invitación) con la dirección creada del nombre (T172 a T174), proyecto en cuatro pestañas y listas de clientes y administradores. Se agrega volver a invitar, con límite (T175). Ninguna función de hoy se pierde (`contracts/inventario.md`). Sin migración, sin JavaScript y sin cambios a `/api/admin`, el CLI, `.avances.yml`, el payload ni la vista del cliente. 36 tareas en tres tramos con dos pausas.

Aceptación: un proyecto creado, conectado e invitado sin salir del recorrido; cada función del inventario con su prueba; 404 a quien no es administrador en cada ruta y acción; accesibilidad 100, teclado y 360 px; comparación con las maquetas.

### 013-notificaciones · Correos de avance

- **Nivel de implementación:** Alto en el tramo 1 (reglas, línea base, idempotencia, enlace firmado, CSRF), Medio-alto en los tramos 2 y 3. **Agente (propuesto en el plan de 013, research R12; lo decide el dueño):** tramo 1 Claude Code, Opus 5.5 · `high` (o Antigravity, el modelo más capaz en razonamiento alto, si su cuota alcanza); tramos 2 y 3 Antigravity en razonamiento alto o Sonnet 5.5 · `high`. Revisión independiente: Opus 5.5 · `high` en la pausa 1, Sonnet 5.5 · `high` al cierre.
- **Depende de:** 011 y 012. **En paralelo con:** ninguno.
- **Etapa:** Mejoras.

Alcance: un correo al día como máximo por persona y proyecto, a las 8:00 de México, cuando una parte, una etapa o el proyecto terminan, el proyecto se reabre, una fecha se mueve o el avance baja 5 puntos o más (T190, T191); el correo dice también lo que no salió bien. Encendido por proyecto (T192), baja sin sesión de uno o de todos los proyectos y página `/correos` (T193), Cron Trigger con envoltorio del Worker (T194, T195), comparación con `project_days` (T196). Migración aditiva de cinco tablas. Sin cambios a `.avances.yml`, el payload, `/api/admin`, el CLI ni el reporte.

Aceptación: casos de `contracts/resumen.md` y `contracts/tarea.md` en pruebas; ningún correo con texto de tareas ni a quien no es del proyecto; baja en un clic con confirmación; correos en Gmail y Outlook; accesibilidad 100 y 360 px en las páginas nuevas; comparación con las maquetas.

### 014-idioma-ingles · Portal en inglés por instancia

- **Nivel de implementación:** Medio-alto. **Agente (propuesto en el plan de 014, research R13; lo decide el dueño):**
  Claude Code, Sonnet 5.5 · `high`, o Antigravity en razonamiento alto (W4), en los tres tramos. Revisión de la
  traducción: Opus 5.5 · `medium` (otro modelo que el que tradujo); revisión del código, Sonnet 5.5 · `high`.
- **Depende de:** 013. **En paralelo con:** ninguno.
- **Etapa:** Mejoras.

Alcance: un valor opcional del Worker, `PORTAL_LANG`, pone toda la instancia en inglés de EE. UU. (T200 a T202); sin él,
español idéntico a hoy. Pantallas del cliente y de `/admin`, baja, `/correos`, los tres correos, fechas (12 horas, mes
escrito), títulos y `lang`. Un solo módulo decide el idioma, listo para un idioma por persona (T206, T207). Glosario
aprobado por el dueño y revisión independiente (T204); pruebas que impiden claves faltantes o texto en español (T211).
Sin cambios a `.avances.yml`, el payload, `/api/*` ni el CLI; sin migración. 32 tareas en tres tramos con dos pausas.

Aceptación: instancia sin valor idéntica (instantáneas de correos, suites y e2e sin cambios); capturas y correos de muestra
en inglés aprobados por el dueño; revisión de la traducción sin observaciones que bloqueen; accesibilidad 100 y 360 px en
inglés; README en los dos idiomas explica cómo activarlo.

---

## Después de la v1.1 (no planear todavía)

Borradores de texto con IA y aprobación; GitHub Action en el Marketplace; publicación del CLI en npm; idioma por persona (014 dejó el camino listo); hacer público el repo (revisando antes su historial).
