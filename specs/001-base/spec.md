# Feature Specification: Fundación técnica del portal

**Feature Branch**: `001-base`

**Created**: 2026-12-08

**Status**: Draft

**Input**: Descripción del orquestador: "001-base según `docs/plan/specs-v1.md`: monorepo con portal,
core, CLI y plantillas; esquema de base de datos completo de la especificación técnica §6 con su
primera migración; scripts del monorepo; seed local; cabeceras de seguridad, `noindex` y CSP; página
temporal con 'ok' y la versión; configuración del Worker y scripts de deploy para Workers Builds.
Fuera de alcance: autenticación, ingesta y UI real."

**Etapa en `.avances.yml`**: Base (técnico). **Nivel de implementación**: Medio (Sonnet 5.5 ·
`medium`). **Bloquea**: todos los demás specs.

## Contexto

Este spec no entrega nada que vea un cliente: deja el terreno listo para que 002-acceso y
003-ingesta trabajen en paralelo sin chocar. Por eso sus "usuarios" son quienes desarrollan el
portal (personas y agentes) y el dueño del repo. El stack está fijado por la constitución y por
`AGENTS.md`; este spec define qué debe quedar funcionando, no cómo.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §6 (base de datos), §8 y §9
(correo y configuración del Worker, incluido el deploy), §11 (seguridad).

## Clarifications

### Session 2026-12-08

- Q: ¿Cómo se crea el primer administrador en producción? → A: Con un comando del CLI en 005
  (`avances admin usuario admin --email`, sobre `/api/admin` con `ADMIN_TOKEN`). 001 no crea admins
  en producción; su seed es solo local. Registrado como decisión T28.
- Q: ¿Se agrega un workflow que corra check, test y lint en cada PR y push a `main`? → A: Sí, en 001
  (FR-015). Registrado como decisión T29.
- Aclaración del orquestador: SC-003 compara solo tablas del dominio y de autenticación; las tablas
  internas del motor de migraciones y de la base (por ejemplo, el registro de migraciones aplicadas)
  no cuentan como "tablas fuera de §6".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Arrancar el proyecto desde un clon limpio (Priority: P1)

Quien desarrolla clona el repo, instala dependencias y corre las verificaciones del monorepo
(tipos, pruebas y lint) sin pasos manuales extra. Todas pasan.

**Why this priority**: es la condición para que cualquier otro spec empiece. Si las verificaciones
no corren desde un clon limpio, ningún agente puede cumplir la regla de "check, test y lint en verde
antes del merge".

**Independent Test**: en un directorio vacío, clonar la rama, correr instalación y los tres comandos
de verificación; los tres terminan con código 0.

**Acceptance Scenarios**:

1. **Given** un clon limpio con Node 24 y pnpm, **When** se corre la instalación, **Then** termina
   sin errores y sin pedir datos.
2. **Given** las dependencias instaladas, **When** se corren `check`, `test` y `lint` desde la raíz,
   **Then** los tres terminan en verde y cubren el portal, `core` y el CLI.
3. **Given** un error de tipos introducido a propósito en cualquiera de los tres paquetes, **When**
   se corre `check`, **Then** falla y señala el archivo.

---

### User Story 2 - Base de datos local con el esquema completo y datos de ejemplo (Priority: P1)

Quien desarrolla crea la base local aplicando las migraciones versionadas y la llena con datos de
ejemplo: un administrador, un cliente, un proyecto `demo` con un miembro de solo lectura y un token
de ingesta que se imprime una sola vez en consola.

**Why this priority**: 002 y 003 dependen de que todas las tablas existan desde ahora; así no generan
migraciones que choquen. El seed les da datos para probar acceso e ingesta.

**Independent Test**: aplicar migraciones y seed sobre una base local vacía; consultar la base y
comparar tablas, columnas e índices contra §6 de la especificación técnica; confirmar que existen el
administrador, el cliente, el proyecto `demo`, su miembro y un token activo.

**Acceptance Scenarios**:

1. **Given** una base local vacía, **When** se aplican las migraciones, **Then** existen todas las
   tablas de §6 (las de la app y las de autenticación, incluida la de límites de intentos), con sus
   columnas, llaves e índices, y `user` tiene el indicador de administrador con valor por defecto
   falso.
2. **Given** la base migrada, **When** se corre el seed, **Then** queda un usuario administrador, un
   cliente, el proyecto `demo` ligado a ese cliente, un usuario miembro del proyecto sin permisos de
   administrador, y un token de ingesta del proyecto; el token en claro se imprime en consola y en la
   base solo queda su hash y su prefijo.
3. **Given** que el seed ya se corrió, **When** se corre otra vez, **Then** no duplica datos ni falla:
   deja el mismo administrador, cliente, proyecto y miembro, revoca el token anterior e imprime uno
   nuevo.

---

### User Story 3 - Portal local que responde con las protecciones activas (Priority: P1)

Quien desarrolla levanta el portal en local. La raíz muestra "ok" y la versión del portal. Toda
respuesta, incluidas las de error y los archivos estáticos, lleva las cabeceras de no indexación y de
seguridad, y `robots.txt` prohíbe todo.

**Why this priority**: las reglas de producto 6 (sin indexación) y la frontera de seguridad deben
existir antes de que haya datos reales; agregarlas después es fácil de olvidar en alguna ruta.

**Independent Test**: con el portal en local, pedir `/`, `/robots.txt`, una ruta inexistente y un
archivo estático; revisar el cuerpo y las cabeceras de cada respuesta.

**Acceptance Scenarios**:

1. **Given** el portal corriendo en local, **When** se pide `/`, **Then** responde 200 con "ok" y la
   versión del portal, con el texto servido desde el sistema de traducciones (español).
2. **Given** el portal corriendo, **When** se pide cualquier ruta (existente, inexistente o archivo
   estático), **Then** la respuesta lleva `X-Robots-Tag: noindex`, `Referrer-Policy: same-origin` y
   `X-Content-Type-Options: nosniff`.
3. **Given** el portal corriendo, **When** se pide una página, **Then** la respuesta lleva una
   política de seguridad de contenido con las directivas base de §11 y la autorización de los
   scripts inline que la página usa (un nonce por respuesta en páginas renderizadas en el servidor;
   hashes en las prerenderizadas); la página carga sin errores de esa política en la consola.
4. **Given** el portal corriendo, **When** se pide `/robots.txt`, **Then** responde
   `User-agent: *` / `Disallow: /`.

---

### User Story 4 - Listo para desplegar cuando existan los recursos externos (Priority: P2)

El dueño del repo, cuando tenga Workers Paid, la base de producción y Workers Builds conectado,
solo tiene que llenar identificadores y secretos: la configuración del Worker y el script de deploy
ya existen y documentan qué falta.

**Why this priority**: el deploy no bloquea el trabajo local (decisión T20 y `docs/ESTADO.md`), pero
dejarlo preparado evita que 002 o 003 tengan que tocar la configuración del Worker.

**Independent Test**: revisar la configuración del Worker y los scripts contra §9 de la
especificación técnica; correr la compilación de producción en local sin credenciales de Cloudflare.

**Acceptance Scenarios**:

1. **Given** el repo, **When** se revisa la configuración del Worker, **Then** declara los bindings
   `DB`, `EMAIL` e `INGEST_RATE_LIMITER` (60 por 60 s), las variables `PUBLIC_ORIGIN` y `MAIL_FROM`,
   y nombra los secretos `BETTER_AUTH_SECRET` y `ADMIN_TOKEN` sin sus valores.
2. **Given** el repo, **When** se revisan los scripts, **Then** existe `ci:deploy`, que aplica las
   migraciones remotas y después despliega, y nadie lo ejecuta durante este spec.
3. **Given** un clon sin credenciales de Cloudflare, **When** se corre la compilación de producción,
   **Then** termina sin errores.
4. **Given** el repo, **When** se buscan las versiones fijadas, **Then** hay un archivo de versión de
   Node con 24 y la versión exacta de pnpm declarada en el manifiesto raíz.

### Edge Cases

- Ruta inexistente o error 500: la respuesta de error también lleva las cabeceras de no indexación y
  seguridad.
- Archivos estáticos: el servidor de archivos estáticos de Cloudflare no pasa por el código del
  portal, así que las cabeceras deben declararse también para esos archivos.
- Secretos ausentes en local: el portal arranca y `/` responde aunque `BETTER_AUTH_SECRET` y
  `ADMIN_TOKEN` no tengan valor; existe un archivo de ejemplo con sus nombres para el entorno local, y
  el archivo real está ignorado por git.
- Migraciones aplicadas dos veces: la segunda vez no cambia nada ni falla.
- Seed sobre una base sin migrar: falla con un mensaje que dice que primero se apliquen las
  migraciones.
- Un spec nuevo en `specs/` (por ejemplo, `001-base` al crearse): ya está en el `.avances.yml` del
  portal; este spec lo mantiene al día si cambia algún título.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El repo MUST ser un monorepo con cuatro áreas: portal (`apps/portal`), lógica de
  dominio (`packages/core`), CLI (`packages/cli`) y plantillas para repos de cliente (`templates/`).
  `core` y el CLI MAY quedar como paquetes mínimos que compilan y tienen al menos una prueba; su
  lógica llega en 003.
- **FR-002**: Desde la raíz MUST existir los comandos `dev`, `check`, `test`, `lint`, `db:generate`,
  `db:migrate:local`, `db:migrate:remote`, `db:seed:local` y `ci:deploy`, con el significado de
  `AGENTS.md`. `check`, `test` y `lint` MUST cubrir los tres paquetes.
- **FR-003**: El esquema de base de datos MUST coincidir tabla por tabla, columna por columna e
  índice por índice con §6 de la especificación técnica: `clients`, `projects`, `project_members`,
  `ingest_tokens`, `snapshots`, `spec_states`, `events`, y las tablas de autenticación `user`,
  `session`, `account`, `verification` y `rate_limit` (modelo `rateLimit` de la librería) generadas
  con la herramienta oficial de la librería de autenticación, más el indicador `is_admin` en `user` (falso por defecto).
- **FR-004**: El esquema MUST crearse con una primera migración versionada en el repo. Las fechas MUST
  guardarse como enteros en milisegundos y los ids como texto, según §6.
- **FR-005**: El seed local MUST crear, de forma repetible, un usuario administrador, un cliente, el
  proyecto `demo` de ese cliente, un usuario miembro de `demo` sin permisos de administrador y un token
  de ingesta de `demo`; MUST imprimir el token en claro una sola vez y guardar solo su hash SHA-256 y
  su prefijo; al repetirse MUST revocar el token anterior y emitir uno nuevo sin duplicar el resto.
  Los tokens MUST tener el formato de §11 (prefijo `avn_` y 32 bytes aleatorios en base64url).
- **FR-006**: La ruta `/` MUST responder "ok" y la versión del portal. Todo texto visible MUST venir
  del sistema de traducciones, con español como único idioma.
- **FR-007**: Toda respuesta del portal, incluidas las de error y los archivos estáticos, MUST llevar
  `X-Robots-Tag: noindex`, `Referrer-Policy: same-origin` y `X-Content-Type-Options: nosniff`.
- **FR-008**: `robots.txt` MUST responder `User-agent: *` y `Disallow: /`.
- **FR-009**: Las páginas MUST llevar la política de seguridad de contenido de §11, generada por el
  framework en modo automático (nonce por respuesta en páginas renderizadas en el servidor, hashes
  en las prerenderizadas) y no armada a mano.
- **FR-010**: La protección contra envíos de formularios desde otros orígenes MUST quedar configurada
  con el origen público del portal (§9).
- **FR-011**: La configuración del Worker MUST declarar los bindings `DB`, `EMAIL` e
  `INGEST_RATE_LIMITER`, las variables `PUBLIC_ORIGIN` y `MAIL_FROM`, y los nombres de los secretos
  `BETTER_AUTH_SECRET` y `ADMIN_TOKEN` sin valores. Ningún secreto MUST quedar en el repo.
- **FR-012**: MUST existir un script `ci:deploy` que aplique las migraciones remotas y luego
  despliegue (decisión T20), un archivo de versión de Node (24) y la versión exacta de pnpm en el
  manifiesto raíz. Durante este spec MUST NOT ejecutarse ninguna migración remota ni deploy.
- **FR-013**: MUST existir un archivo de ejemplo de variables locales con los nombres de los secretos,
  y el archivo real de variables locales MUST estar ignorado por git.
- **FR-014**: Este spec MUST NOT implementar autenticación, ingesta, administración ni UI real; solo
  la página temporal de FR-006. Tampoco crea administradores en producción (decisión T28, lo cubre
  005).
- **FR-015**: MUST existir un workflow de integración continua en GitHub que corra instalación,
  `check`, `test` y `lint` en cada pull request y en cada push a `main`, con la misma versión de Node
  y pnpm fijadas en el repo; un fallo en cualquiera de los tres marca el PR en rojo. No usa secretos
  ni credenciales de Cloudflare.

### Key Entities *(include if feature involves data)*

Todas definidas en §6 de la especificación técnica; este spec las crea vacías salvo lo que llena el
seed.

- **Cliente**: empresa o persona que contrata. Tiene proyectos.
- **Proyecto**: pertenece a un cliente; guarda su estado (activo o terminado), la última
  configuración recibida y la fecha de cierre.
- **Miembro de proyecto**: relación entre un usuario y un proyecto que puede ver.
- **Usuario**: persona que entra al portal; puede ser administrador.
- **Token de ingesta**: credencial de un proyecto para enviar avances; solo se guarda su hash y un
  prefijo para identificarlo.
- **Snapshot**: cada envío recibido, completo, como historial.
- **Estado de spec**: estado vigente de cada spec de un proyecto.
- **Evento**: cambio relevante (tareas agregadas o quitadas, cambio de estado, fecha ajustada).
- **Sesión, cuenta, verificación y límite de intentos**: tablas de la librería de autenticación.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Desde un clon limpio, con Node 24 y pnpm instalados, una persona llega al portal local
  respondiendo "ok" en menos de 10 minutos y con no más de 5 comandos documentados.
- **SC-002**: `check`, `test` y `lint` pasan en verde desde un clon limpio en el 100 % de los intentos.
- **SC-003**: El 100 % de las tablas, columnas e índices de §6 existen en la base local tras migrar, y
  no hay tablas fuera de §6.
- **SC-004**: El 100 % de las respuestas revisadas (`/`, `/robots.txt`, una ruta inexistente y un
  archivo estático) llevan `X-Robots-Tag: noindex`.
- **SC-005**: Correr el seed dos veces seguidas deja exactamente 1 administrador, 1 cliente, 1
  proyecto, 1 miembro y 1 token activo.
- **SC-006**: 002-acceso y 003-ingesta pueden empezar sin crear migraciones nuevas para tablas de §6.
- **SC-007**: El PR de 001 muestra el workflow de integración continua en verde.

## Assumptions

- El stack es el de la constitución y `AGENTS.md`; no se elige aquí.
- Los recursos externos (Workers Paid, base D1 de producción, dominio, Email Service, Workers Builds)
  no existen todavía. La configuración del Worker usa identificadores de ejemplo donde haga falta y
  deja anotado qué debe llenar el dueño del repo; no bloquea el trabajo local.
- El envío real de correo no se prueba en este spec; en local el binding de correo solo registra en
  consola.
- Los correos del seed son de un dominio reservado para ejemplos (por ejemplo, `example.com`) para no
  enviar nada a personas reales.
- La versión del portal que muestra `/` es la del manifiesto del paquete del portal.
- El `.avances.yml` del portal ya existe (revisión del 2026-12-08); el CLI que lo valida llega en 003.
- Este spec se basa en la rama con la revisión de docs del 2026-12-08 (`dvlprlat/Avances-Nodo`),
  porque todavía no está en `main`. Si esa rama llega a `main` antes, el PR de 001 solo muestra lo
  propio; si no, el PR de 001 la incluye.
