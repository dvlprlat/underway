# Feature Specification: Página de administración del portal

**Feature Branch**: `007-admin-web`

**Created**: 2026-12-10

**Status**: Approved (dueño, 2026-12-10). Corregido tras la revisión del orquestador (2026-12-10, T84).

**Tareas**: 58 en `tasks.md`.

**Input**: Descripción del orquestador: "007-admin-web según `docs/plan/specs-v1.md` (v1.1): página
`/admin` mínima sobre los mismos servicios de 005 (`apps/portal/src/lib/server/admin/`), con listas y
formularios para cada operación que hoy solo existe en el CLI; el token nuevo se muestra una sola vez.
Se entra con la sesión de login de un administrador (`is_admin`, desde 002); un viewer que pide
`/admin` recibe 404 y sin sesión se va a `/login`. Decisión T60: `/api/admin` sigue solo con
`ADMIN_TOKEN` y la página llama a los servicios directo desde form actions con `requireAdmin`. Sin
JavaScript obligatorio, en español con Paraglide, accesible AA y usable desde 360 px."

**Etapa en `.avances.yml`**: Administración v1.1. **Nivel de implementación**: Medio (se propone el
agente en `plan.md`). **Depende de**: 005-admin (servicios), 002-acceso (sesión, `requireAdmin`,
`inviteMember`) y 004-portal (formato de fechas y números, estilos), los tres integrados y
desplegados. **En paralelo con**: 006-detalle-cliente.

## Contexto

Desde la v1, el administrador del portal (hoy, el dueño) da de alta clientes, proyectos, invitaciones
y tokens con el comando `avances admin ...` en su terminal y la llave maestra `ADMIN_TOKEN`. Funciona,
pero exige tener la terminal, el bundle del CLI y la llave a mano, y para ver qué existe hay que
recordar comandos de consulta.

Este spec agrega una página de administración dentro del mismo portal: el administrador entra con su
correo y código, como cualquier cliente, y desde ahí ve y hace lo mismo que el CLI, con formularios.
No agrega funciones nuevas de negocio: reutiliza las mismas reglas de 005 (qué se puede crear, cómo se
invita, cómo conviven los tokens, que el identificador nunca cambia y que no se borra nada).

El CLI y `/api/admin` siguen igual (decisión T60): la página no los usa ni los reemplaza.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §5.2 (operaciones y errores de
administración, mismos códigos y mensajes), §7 (sesión), §10 (ruta `/admin`, solo admin) y §11
(CSRF, cabeceras, CSP). Decisiones T60 a T64 (005), T31 (aviso al invitar), T41 (estado del
proyecto), T52 y T55 (fechas y números). Reglas de producto 4 (aislamiento), 5 (registro cerrado) y 6
(sin indexación) de `AGENTS.md`.

## Clarifications

### Session 2026-12-10

- Q: ¿Para entrar a la administración basta la misma sesión del portal (30 días) o se pide un código
  nuevo si el último fue hace horas? → A: La misma sesión de 30 días; si la sesión es de admin, la
  administración abre directo. No se toca el login de 002. Decisión T80.
- Q: ¿Cómo se confirma quitar un miembro, revocar un token, reiniciar un spec o quitar el permiso de
  admin? → A: Con una pantalla de confirmación propia del portal: el primer clic lleva a una página que
  dice qué se cambia y su consecuencia, con "Sí, …" y "Cancelar"; funciona igual sin JavaScript.
  Decisión T81. (Con T82, quitar el permiso de admin ya no se hace en la página.)
- Q: ¿Dar y quitar el permiso de administrador se hace desde la página o se queda solo en la terminal?
  → A: Solo en la terminal, con la llave maestra (`avances admin usuario admin`). La página muestra la
  lista de administradores, de solo lectura, y el comando para cambiarla. Así una sesión de admin
  robada no puede crear otros administradores. Desviación del plan ("formularios para cada
  operación"). Decisión T82.
- Q: Si se recarga o se envía dos veces "Generar token", ¿basta con avisar o hay que impedir el
  segundo token? → A: Basta con avisar: un reenvío genera otro token (como correr el comando dos veces
  en el CLI, T62); la pantalla dice cuántos otros vigentes hay y la lista permite revocar el sobrante.
  Decisión T83.

## User Scenarios & Testing *(mandatory)*

Actor principal: **el administrador**, una persona con permiso de administración en el portal que
entra con su correo y código. Actor secundario: **el viewer** (cliente invitado a uno o más
proyectos), que no debe enterarse de que la página existe.

### User Story 1 - Entrar a la administración y ver lo que existe (Priority: P1)

El administrador entra al portal y llega a la página de administración. Ve todos los clientes con sus
proyectos (nombre, identificador, estado y número de miembros). Un cliente nunca encuentra la página:
para él no existe.

**Why this priority**: es la puerta de todo lo demás y la frontera de seguridad del spec. Sin ella no
hay página, y si falla, un cliente podría administrar el portal.

**Independent Test**: con un admin, un viewer y datos de ejemplo, pedir la página con cada sesión y
sin sesión, y comparar las respuestas.

**Acceptance Scenarios**:

1. **Given** un admin con sesión, **When** abre la página de administración, **Then** ve la lista de
   clientes con sus proyectos, ordenada por nombre, con el estado y el número de miembros de cada
   proyecto.
2. **Given** un viewer con sesión, **When** pide la página de administración o cualquier página que
   cuelgue de ella (también la de un proyecto que sí existe), **Then** recibe la misma página "no
   encontrada" que con un proyecto inexistente, sin ninguna pista de que la administración existe.
3. **Given** una persona sin sesión, **When** pide la página de administración, **Then** va a la
   pantalla de entrada y, al entrar con un correo de admin, vuelve a la página que pidió.
4. **Given** un admin con sesión en cualquier página del portal (inicio, un proyecto o la propia
   administración), **When** mira la cabecera, **Then** encuentra el enlace "Administración"; un
   viewer no lo ve en ninguna (T84).
5. **Given** un portal sin clientes, **When** el admin abre la administración, **Then** ve un mensaje
   que explica que todavía no hay clientes y el formulario para crear el primero.

---

### User Story 2 - Dar de alta un proyecto completo desde la página (Priority: P1)

El administrador crea un cliente, crea su proyecto, invita al cliente por correo y genera el token
de ingesta que guardará en el repo del proyecto. El token aparece una sola vez, con la indicación de
dónde guardarlo. Con ese token el repo envía su avance y el invitado ve el proyecto.

**Why this priority**: es la aceptación del spec (el flujo de 005 completo, pero desde la página) y el
uso más frecuente: cada proyecto nuevo de Astel empieza aquí.

**Independent Test**: en un portal vacío, recorrer el alta solo con la página; hacer un envío con el
token mostrado y entrar como el invitado.

**Acceptance Scenarios**:

1. **Given** la administración abierta, **When** el admin llena "Nuevo cliente" con identificador y
   nombre válidos, **Then** el cliente aparece en la lista y la página confirma la acción.
2. **Given** un cliente existente, **When** el admin crea un proyecto eligiendo ese cliente e
   indicando identificador y nombre, **Then** el proyecto aparece bajo su cliente, activo y con 0
   miembros.
3. **Given** un identificador de cliente o de proyecto que ya existe, o con formato inválido, **When**
   el admin intenta crearlo, **Then** la página dice qué está mal junto al campo, conserva lo que
   escribió y no crea nada.
4. **Given** la página de un proyecto, **When** el admin invita un correo, **Then** la persona queda
   como miembro, la página dice si se creó una cuenta nueva y si el aviso por correo se envió; si el
   aviso falló, lo dice claramente y la membresía se conserva.
5. **Given** la página de un proyecto, **When** el admin genera un token, **Then** el token completo se
   muestra una sola vez, con un aviso de que no se volverá a ver, el nombre del secreto donde va
   (`AVANCES_TOKEN`) y cuántos otros tokens vigentes tiene el proyecto.
6. **Given** el token ya mostrado, **When** el admin vuelve a abrir la página del proyecto, **Then** el
   token ya no aparece en ningún lado; en la lista solo se ve su prefijo.
7. **Given** el token guardado en el repo, **When** el repo envía su avance y el invitado entra con su
   correo, **Then** el invitado ve el proyecto con ese avance.

---

### User Story 3 - Mantener miembros y tokens (Priority: P2)

El administrador revisa quién tiene acceso a un proyecto y qué tokens existen, quita a una persona
que ya no debe ver el proyecto y revoca un token viejo o filtrado. Como quitar y revocar cortan algo
que estaba funcionando, la página pide confirmarlo antes.

**Why this priority**: es la operación de seguridad del día a día (rotar un token, sacar a alguien),
pero un proyecto recién creado ya funciona sin ella.

**Independent Test**: con un proyecto con dos miembros y dos tokens, quitar a un miembro y revocar un
token desde la página; comprobar que el miembro ya no ve el proyecto y que el token ya no sirve.

**Acceptance Scenarios**:

1. **Given** la página de un proyecto, **When** el admin la abre, **Then** ve los miembros (correo, si
   ya entró alguna vez, si es admin y desde cuándo es miembro) y los tokens (prefijo, creado, último
   uso y si está vigente o revocado).
2. **Given** un miembro, **When** el admin pide quitarlo, **Then** la página pide confirmar mostrando el
   correo y el proyecto; solo al confirmar se quita, y cancelar no cambia nada.
3. **Given** un miembro quitado, **When** esa persona intenta ver el proyecto, **Then** recibe la página
   "no encontrada" (su cuenta sigue existiendo).
4. **Given** un token vigente, **When** el admin pide revocarlo, **Then** la página pide confirmar
   mostrando su prefijo; si es el único vigente, el aviso dice que los envíos del repo fallarán hasta
   guardar uno nuevo.
5. **Given** un token revocado, **When** el repo intenta enviar con él, **Then** el portal lo rechaza.

---

### User Story 4 - Corregir nombres y cerrar o reabrir un proyecto (Priority: P2)

El administrador corrige una errata en el nombre de un cliente o de un proyecto, y marca un proyecto
como terminado cuando se entrega (o lo reabre si vuelve a tener trabajo).

**Why this priority**: el nombre es lo que ve el cliente y el estado "Terminado" se muestra en su
vista; corregirlos sin terminal evita errores visibles, pero no bloquea el alta.

**Independent Test**: renombrar un cliente y un proyecto, marcar el proyecto terminado y reabrirlo;
comprobar el resultado en la vista del cliente.

**Acceptance Scenarios**:

1. **Given** un cliente o un proyecto, **When** el admin cambia su nombre, **Then** el nombre nuevo se ve
   en la administración y en el portal del cliente; el identificador no cambia y la página no ofrece
   cambiarlo.
2. **Given** un nombre igual al actual, **When** el admin lo guarda, **Then** la página dice que no hubo
   cambios.
3. **Given** un proyecto activo, **When** el admin lo marca como terminado, **Then** el cliente ve
   "Terminado" con la fecha de cierre; al reabrirlo, vuelve a "Activo" sin fecha de cierre (reglas de
   T41).

---

### User Story 5 - Reiniciar el estado de un spec (Priority: P3)

Cuando en el repo de un proyecto se borra una rama sin merge, su spec se queda en el portal con un
avance que ya no existe. El administrador ve los specs que tienen estado guardado en el proyecto y
reinicia el que sobra; la página pide confirmarlo.

**Why this priority**: es un caso raro de limpieza; mientras tanto existe el CLI.

**Independent Test**: con un proyecto con estados de specs, reiniciar uno desde la página y comprobar
que desaparece de la lista y de la vista del cliente hasta el siguiente envío.

**Acceptance Scenarios**:

1. **Given** la página de un proyecto, **When** el admin la abre, **Then** ve los specs con estado
   guardado (identificador, estado, tareas hechas y totales, rama y última actualización).
2. **Given** un spec de la lista, **When** el admin pide reiniciarlo y confirma, **Then** su estado se
   borra; el historial de envíos y de avisos se conserva.
3. **Given** un proyecto sin estados de specs, **When** el admin abre su página, **Then** la sección lo
   dice en lugar de mostrar una lista vacía.

---

### User Story 6 - Ver quiénes son administradores (Priority: P3)

El administrador ve en la administración la lista de personas con permiso de administración. Dar o
quitar ese permiso no se hace desde la página: se hace en la terminal con la llave maestra, y la
página dice cómo (T82).

**Why this priority**: hoy hay un solo admin; la lista sirve para notar un administrador que no
debería estar ahí.

**Independent Test**: con dos administradores y un viewer, abrir la administración y comprobar que la
lista muestra a los dos y no al viewer, y que no hay formulario para cambiar permisos.

**Acceptance Scenarios**:

1. **Given** la administración, **When** el admin la abre, **Then** ve la lista de administradores
   (correo y si ya entró alguna vez) y una nota con el comando de la terminal para dar o quitar el
   permiso.
2. **Given** la administración, **When** el admin la recorre, **Then** no encuentra ningún formulario
   para dar o quitar el permiso de administrador, y ninguna acción de la página lo cambia.
3. **Given** un administrador al que se le quitó el permiso desde la terminal, **When** pide la
   administración, **Then** recibe "no encontrada" desde su siguiente petición, y la lista de los
   demás ya no lo muestra.

---

### Edge Cases

- **La sesión venció o se cerró en otra pestaña** mientras el admin llenaba un formulario: al enviarlo,
  la acción no se ejecuta y va a la pantalla de entrada; después de entrar vuelve a la página donde
  estaba (no al envío). Lo escrito se pierde; el admin lo repite.
- **Le quitaron el permiso de admin** (desde la terminal) mientras tenía la página abierta: su siguiente envío no se
  ejecuta y recibe "no encontrada".
- **Envío desde otro sitio** (un formulario de una página ajena que apunta al portal con la cookie del
  admin): el portal lo rechaza y no ejecuta nada.
- **Doble envío o recarga** después de generar un token: el navegador puede reenviar el formulario y se
  genera un segundo token (T83, igual que repetir el comando del CLI). La pantalla siempre muestra
  cuántos otros tokens vigentes hay, y la lista de tokens permite revocar el que sobre.
- **Dos admins a la vez**: si uno revoca un token o quita a un miembro que el otro ya había quitado, la
  página lo dice ("ya estaba revocado", "no es miembro") sin error genérico.
- **Proyecto o cliente inexistente en la dirección** (por ejemplo, un enlace viejo o una errata): la
  misma página "no encontrada".
- **Correo inválido o con mayúsculas y espacios** al invitar o dar permiso: se normaliza igual que en el
  CLI; si sigue inválido, se dice junto al campo.
- **Invitar a alguien que ya es miembro**: no se duplica ni se reenvía el aviso; la página dice que ya
  era miembro.
- **Nombres muy largos o sin espacios**, muchos clientes o muchos tokens: la página se lee en un
  teléfono de 360 px sin desplazamiento horizontal.
- **Falla inesperada** (por ejemplo, la base no responde): mensaje genérico en español, nada se
  muestra a medias y el error queda en los registros sin correos ni tokens.
- **El token generado nunca viaja en la dirección de la página**, en una cookie ni en los registros.

## Requirements *(mandatory)*

### Functional Requirements

**Acceso**

- **FR-001**: El portal MUST ofrecer una sección de administración solo a personas con sesión y
  permiso de administrador. Sin sesión, MUST llevar a la pantalla de entrada recordando la página
  pedida. Con sesión de no admin, toda página y toda acción de la sección MUST responder con la misma
  página "no encontrada" (mismo estado y mismo texto visible) que un proyecto inexistente.
- **FR-002**: Cada acción (cada envío de formulario) MUST comprobar de nuevo sesión y permiso antes de
  hacer nada; perder la sesión o el permiso entre cargar la página y enviar el formulario MUST impedir
  la acción. Basta la sesión normal del portal: no se pide un código adicional para administrar (T80).
- **FR-003**: Las acciones MUST rechazar envíos que no salgan del propio portal (protección contra
  falsificación de peticiones entre sitios).
- **FR-004**: La sección MUST usar las mismas reglas de negocio que el CLI de 005 (mismas reglas de
  validación de `packages/core`, mismos errores de operación con los mismos mensajes, mismos
  resultados); no MUST duplicarlas ni pasar por la API con la llave maestra (T60). Cuando un campo no
  pasa la validación, la página muestra su propio mensaje junto a ese campo, no el texto del CLI. La
  API y el CLI no cambian.
- **FR-005**: La cabecera del portal MUST mostrar a un admin el enlace "Administración" en todas las
  páginas con sesión. Un viewer MUST NOT verlo ni recibir el dato de que podría existir. La
  redirección de `/` al único proyecto no cambia (T84).

**Clientes y proyectos**

- **FR-006**: La página principal de administración MUST listar los clientes con sus proyectos (nombre,
  identificador, estado, fecha de cierre si la hay, número de miembros), ordenados por nombre, con un
  enlace a la página de cada proyecto.
- **FR-007**: MUST permitir crear un cliente (identificador y nombre) y un proyecto (cliente elegido de
  una lista, identificador y nombre), con los mismos formatos y errores que el CLI.
- **FR-008**: MUST permitir cambiar el nombre de un cliente y de un proyecto, nunca su identificador
  (T63), e informar si no hubo cambios.
- **FR-009**: MUST permitir marcar un proyecto como terminado o activo, con la regla de fecha de cierre
  de T41.

**Miembros**

- **FR-010**: La página de cada proyecto MUST listar sus miembros: correo, si ya entró alguna vez, si es
  administrador y desde cuándo es miembro.
- **FR-011**: MUST permitir invitar un correo; el resultado MUST decir si la cuenta es nueva, si la
  membresía es nueva y si el aviso por correo se envió (T31).
- **FR-012**: MUST permitir quitar a un miembro previa confirmación (FR-025); quitarlo no borra su
  cuenta.

**Tokens de ingesta**

- **FR-013**: La página de cada proyecto MUST listar sus tokens con prefijo, fecha de creación, último
  uso y estado; nunca el token completo ni su huella.
- **FR-014**: MUST permitir generar un token. El token completo MUST mostrarse una sola vez, en la
  respuesta a ese envío, junto con el aviso de que no se volverá a mostrar, el nombre del secreto del
  repo (`AVANCES_TOKEN`) y cuántos otros tokens vigentes tiene el proyecto (T62). El token MUST NOT
  guardarse en claro, ni viajar en la dirección, una cookie o los registros.
- **FR-015**: MUST permitir revocar un token previa confirmación (FR-025); si es el único vigente del
  proyecto, la confirmación MUST advertir que los envíos fallarán hasta guardar uno nuevo.

**Specs**

- **FR-016**: La página de cada proyecto MUST listar los specs con estado guardado (identificador,
  estado, tareas hechas y totales, rama, última actualización) y permitir reiniciar uno previa
  confirmación (FR-025); el historial de envíos y avisos se conserva.

**Administradores**

- **FR-017**: MUST listar los administradores (correo y si ya entró alguna vez), ordenados por correo,
  con una nota que explica el comando de la terminal para dar o quitar el permiso.
- **FR-018**: La página MUST NOT ofrecer ninguna acción que dé o quite el permiso de administrador;
  eso queda solo en el CLI con la llave maestra (T82).

**Comportamiento de la página**

- **FR-019**: Todas las operaciones MUST funcionar sin JavaScript (formularios normales); con
  JavaScript, el comportamiento MUST ser el mismo.
- **FR-020**: Cada acción MUST mostrar un mensaje de resultado (éxito, sin cambios o error) en español.
  Ante un error de validación, la página MUST conservar lo escrito y señalar el campo.
- **FR-021**: Los errores inesperados MUST mostrar un mensaje genérico y registrarse sin correos,
  tokens ni códigos.
- **FR-022**: Todos los textos MUST salir del catálogo de mensajes en español; fechas y números con el
  mismo formato que la vista del cliente (`es-MX`, `America/Mexico_City`, T52 y T55).
- **FR-023**: Las páginas de administración MUST ser accesibles (contraste AA, navegables con teclado,
  etiquetas en cada campo, mensajes anunciados) y usables desde 360 px, y MUST NOT guardarse en caché
  del navegador ni de intermediarios.
- **FR-024**: Las respuestas MUST llevar las mismas cabeceras de seguridad y de no indexación que el
  resto del portal.
- **FR-025**: Quitar un miembro, revocar un token y reiniciar un spec MUST
  pasar por una pantalla de confirmación del portal (T81): el primer clic no cambia nada y lleva a una
  página que nombra el objeto (correo, prefijo del token, id del spec) y el proyecto, explica la
  consecuencia y ofrece "Sí, …" (ejecuta) y "Cancelar" (vuelve sin cambios). Funciona igual sin
  JavaScript; no se usan ventanas emergentes del navegador.

### Key Entities

No agrega datos ni cambia el esquema: usa los de 001, 002 y 005.

- **Cliente**: identificador fijo y nombre; agrupa proyectos.
- **Proyecto**: identificador fijo, nombre, cliente, estado (activo o terminado) y fecha de cierre.
- **Miembro**: una persona con acceso a un proyecto; su cuenta existe aparte de la membresía.
- **Token de ingesta**: llave de un proyecto para enviar avance; se ve por su prefijo y puede estar
  vigente o revocado.
- **Estado de un spec**: el último avance recibido de un spec en un proyecto; reiniciarlo lo borra sin
  tocar el historial.
- **Administrador**: persona con permiso para la sección de administración.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Con un portal sin datos, el administrador completa el alta de un cliente, su proyecto, una
  invitación y un token solo desde la página en menos de 5 minutos, sin terminal.
- **SC-002**: El flujo de aceptación de 005 (crear cliente, proyecto, invitar, generar token, enviar
  avance con ese token y ver el proyecto como el invitado) pasa completo usando la página en lugar del
  CLI.
- **SC-003**: El 100 % de las páginas y acciones de administración responden a un viewer con sesión
  "no encontrada", con el mismo estado (404) y el mismo texto visible que un proyecto inexistente
  (`/p/no-existe`, que pasa por la misma clase de guardia), y ninguna acción cambia datos sin sesión de
  admin o desde otro sitio.
- **SC-004**: Ninguna acción que quita acceso o datos (quitar miembro, revocar token, reiniciar spec)
  ocurre con un solo clic: siempre pasa por una pantalla de confirmación que muestra
  qué se va a cambiar y su consecuencia, y "Cancelar" no cambia nada.
- **SC-005**: El token generado aparece una sola vez: después de salir de esa respuesta no se puede
  volver a ver desde ninguna página.
- **SC-006**: Todas las operaciones funcionan con JavaScript desactivado, y las páginas de
  administración se leen sin desplazamiento horizontal en un teléfono de 360 px.
- **SC-007**: La medición automática de accesibilidad de las páginas de administración da 95 o más.

## Assumptions

- Hay pocos clientes y proyectos (decenas, no miles): las listas van completas, sin paginación ni
  búsqueda.
- La sesión de admin es la misma sesión de 30 días de 002; la página no pide un segundo código (T80).
  Si en el futuro hay más administradores, pedir un código reciente para administrar queda como mejora
  posible.
- Marcar terminado o reabrir, renombrar, invitar y generar token no piden confirmación porque se
  deshacen o no quitan nada (la confirmación de las que quitan acceso está en FR-025, T81).
- No hay borrado de clientes ni proyectos, ni cambio de identificador o de correo (T63).
- Dar o quitar el permiso de administrador sigue solo en el CLI con la llave maestra (T82): si una
  sesión de admin cae en otras manos, no puede crear administradores nuevos.
- No se agrega un registro de auditoría ("quién hizo qué"): los registros del Worker bastan en la v1.1.
- El CLI y `/api/admin` quedan como están, con la llave maestra (T60); la página no la usa.
- La medición de accesibilidad corre solo en local (T50). La prueba de navegador corre en local y en
  el job `navegador` del CI (T74, de 006).
