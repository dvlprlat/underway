# Feature Specification: Alta de clientes, proyectos, invitaciones y tokens por línea de comandos

**Feature Branch**: `005-admin`

**Created**: 2026-12-09

**Status**: Draft

**Input**: Descripción del orquestador: "005-admin según `docs/plan/specs-v1.md`: servicios de
administración en `apps/portal/src/lib/server/admin/` y rutas `/api/admin/*` (§5.2) autenticadas con
`ADMIN_TOKEN`; comandos `avances admin ...` del CLI (§4), incluido `avances admin usuario admin
--email` para crear el primer admin en producción (T28); invitar reutiliza `inviteMember` de 002 y
traduce `InviteError.code` con Paraglide; tokens con `createIngestToken` de core; `admin proyecto
estado` respeta T41; `admin spec reiniciar` borra la fila de `spec_states`. Sin página `/admin` (007)."

**Etapa en `.avances.yml`**: Administración. **Nivel de implementación**: Medio. **Implementa**:
Antigravity (decisión W2); respaldo Sonnet 5.5 · `medium`. **Depende de**: 002-acceso (`inviteMember`, sesión, `requireAdmin`) y 003-ingesta
(`createIngestToken`, `spec_states`, CLI), los dos integrados y desplegados. **En paralelo con**:
004-portal. **Bloquea**: 007-admin-web (v1.1).

## Contexto

El portal ya está en línea en `https://avances.astel.mx`: se puede entrar con código (002) y recibe el
avance de los repos (003). Pero está vacío: no hay ni un usuario, ni un cliente, ni un proyecto, y
nadie puede crearlos sin escribir SQL a mano en producción. Este spec da al dueño del portal (el
administrador) las herramientas para dar de alta todo lo que hace falta, desde su terminal, con el
mismo comando `avances` que ya usan los repos de cliente.

Con este spec el portal queda listo para el primer proyecto real: el administrador se da de alta,
crea el cliente y el proyecto, invita al cliente, genera el token que el repo del proyecto guarda
como secreto, y el avance empieza a llegar.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §4 (comandos `admin` del CLI), §5 y
§5.2 (`/api/admin/*`), §6 (tablas existentes; este spec no agrega ninguna), §7 (crear usuarios con
registro cerrado), §11 (tokens). Decisiones T28 (primer admin por CLI), T41 (estado del proyecto) y
T31 (aviso al invitar). Reglas de producto 4 (aislamiento) y 5 (registro cerrado) de `AGENTS.md`.

## Clarifications

### Session 2026-12-09

- Q: ¿La API de administración acepta solo la llave `ADMIN_TOKEN`, o también la sesión de una persona
  administradora del navegador? → A: Solo la llave. La página `/admin` de la v1.1 (007) llamará
  directo a las funciones de servicio desde sus formularios, sin pasar por la API. Cambia §5.2 del
  contrato; decisión T60.
- Q: ¿Se agregan comandos de consulta para ver lo que ya existe (clientes y proyectos, miembros de un
  proyecto, tokens de un proyecto)? → A: Sí, los tres, de solo lectura; la lista de tokens nunca
  muestra el token completo. Agrega tres consultas a §4 y §5.2; decisión T61.
- Q: Al generar un token nuevo para un proyecto que ya tiene uno vigente, ¿el viejo sigue sirviendo o
  se revoca solo? → A: Conviven hasta que el administrador revoque el viejo; la herramienta avisa
  cuántos otros tokens vigentes tiene el proyecto. Para cortar uno filtrado de inmediato, se revoca
  primero y luego se genera el nuevo. Decisión T62.
- Q: ¿La v1 permite corregir el nombre de un cliente o proyecto desde la terminal? → A: Sí, solo el
  nombre (`admin cliente renombrar`, `admin proyecto renombrar`); el identificador nunca cambia y no
  hay borrado en la v1. Decisión T63.

## User Scenarios & Testing *(mandatory)*

Actor principal: **el administrador** (hoy, el dueño del portal), que trabaja desde su terminal con
la herramienta de línea de comandos `avances` y la llave de administración (`ADMIN_TOKEN`) guardada en
su gestor de contraseñas. Actores secundarios: **la persona invitada** (el cliente), que solo recibe
el aviso y entra con su código, y **el repo del proyecto**, que envía el avance con su token.

### User Story 1 - El administrador se da de alta y entra por primera vez (Priority: P1)

El portal en producción no tiene usuarios. Con la llave de administración, el administrador marca su
correo como administrador (la herramienta crea la cuenta si no existe), abre `avances.astel.mx`, pide
su código y entra. Como administrador ve todos los proyectos del portal. También puede quitarle el
permiso de administrador a alguien.

**Why this priority**: sin un primer usuario nadie puede entrar al portal; es lo que desbloquea la
prueba del correo real pendiente desde 002 (SC-006 de 002) y todo lo demás (decisión T28).

**Independent Test**: con la base vacía, correr el comando de alta de administrador con un correo
nuevo; comprobar que la cuenta existe con permiso de administrador y que ese correo puede pedir
código en `/login` y entrar.

**Acceptance Scenarios**:

1. **Given** un portal sin usuarios y la llave de administración correcta, **When** el administrador
   corre el alta de administrador con su correo, **Then** la cuenta queda creada con permiso de
   administrador y la herramienta confirma que la creó.
2. **Given** ese correo recién dado de alta, **When** pide un código en `/login`, **Then** lo recibe
   por correo, entra y en `/` ve todos los proyectos del portal (o el mensaje de que no hay ninguno).
3. **Given** un correo que ya existe (por ejemplo, un cliente invitado), **When** se le da permiso de
   administrador, **Then** no se duplica la cuenta, conserva sus proyectos y gana el permiso.
4. **Given** un administrador, **When** se le quita el permiso, **Then** la cuenta sigue existiendo
   con sus membresías, y desde su siguiente página deja de ver proyectos ajenos.
5. **Given** un correo con mayúsculas o espacios alrededor, **When** se da de alta, **Then** se trata
   como el mismo correo en minúsculas y sin espacios.
6. **Given** que se da de alta a un administrador, **When** termina el comando, **Then** no se envía
   ningún correo (el administrador sabe que tiene que entrar con su código).

---

### User Story 2 - Dar de alta un cliente y su proyecto (Priority: P1)

El administrador crea un cliente (identificador corto y nombre) y, dentro de él, un proyecto
(identificador corto, que es el mismo que irá en `proyecto:` del `.avances.yml` del repo, y nombre).
El proyecto nace activo y sin datos.

**Why this priority**: es el contenedor de todo lo demás: sin proyecto no hay a quién invitar ni a
dónde enviar avance.

**Independent Test**: crear un cliente y un proyecto con la herramienta; comprobar que existen con
sus datos, que el proyecto está activo y que un segundo intento con el mismo identificador falla con
un mensaje claro.

**Acceptance Scenarios**:

1. **Given** la llave correcta, **When** se crea el cliente `ejemplo` con nombre "Ejemplo S.A.",
   **Then** queda creado y la herramienta lo confirma con su identificador y nombre.
2. **Given** el cliente `ejemplo`, **When** se crea el proyecto `tienda` con nombre "Tienda en línea"
   dentro de él, **Then** queda creado, activo, sin configuración ni avance, y la herramienta indica
   el siguiente paso (invitar y generar el token).
3. **Given** un identificador de cliente o de proyecto que ya existe, **When** se intenta crear otro
   igual, **Then** falla con un mensaje que dice que ya existe y no cambia nada.
4. **Given** un cliente que no existe, **When** se crea un proyecto en él, **Then** falla con un
   mensaje que dice que el cliente no existe y no crea nada.
5. **Given** un identificador con mayúsculas, espacios, acentos o de más de 64 caracteres, o un
   nombre vacío, **When** se intenta crear, **Then** falla con un mensaje que explica el formato
   esperado (minúsculas, números y guiones) y no crea nada.
6. **Given** un cliente o un proyecto con una errata en su nombre, **When** se renombra, **Then** el
   nombre nuevo se ve desde la siguiente página (y en los avisos de invitación siguientes), el
   identificador no cambia y la herramienta muestra el nombre anterior y el nuevo.
7. **Given** un cliente o proyecto que no existe, o un nombre nuevo vacío o de más de 120 caracteres,
   **When** se intenta renombrar, **Then** falla con un mensaje claro y no cambia nada.

---

### User Story 3 - Invitar a una persona a un proyecto y quitarla (Priority: P1)

El administrador invita un correo a un proyecto. Si la persona no existía, se crea su cuenta; queda
como miembro y recibe el correo de aviso de 002 con el enlace para entrar. El administrador también
puede quitar a una persona de un proyecto: desde ese momento deja de verlo.

**Why this priority**: con registro cerrado, invitar es la única forma de que un cliente pueda entrar
(regla de producto 5).

**Independent Test**: invitar un correo nuevo a un proyecto, revisar el correo simulado de aviso,
entrar con ese correo y ver el proyecto; luego quitarlo y comprobar que el proyecto responde 404.

**Acceptance Scenarios**:

1. **Given** un proyecto y un correo nuevo, **When** se invita, **Then** se crea la cuenta (sin
   permiso de administrador), queda como miembro, se envía el aviso, y la herramienta dice que la
   persona se creó, que es miembro nueva y que el aviso se envió.
2. **Given** un correo que ya es miembro, **When** se invita otra vez, **Then** no falla, no duplica
   nada, no envía otro aviso y la herramienta dice que ya era miembro.
3. **Given** una invitación nueva cuyo aviso falla al enviarse, **When** termina el comando, **Then**
   la membresía queda y la herramienta advierte que el aviso no se envió, para avisar por otro canal.
4. **Given** un proyecto inexistente o un correo con formato inválido, **When** se invita, **Then**
   falla con un mensaje en español que dice cuál es el problema y no escribe nada.
5. **Given** una persona miembro del proyecto, **When** se le quita, **Then** la membresía desaparece,
   la cuenta sigue existiendo (puede ser miembro de otros proyectos) y la próxima vez que pida ese
   proyecto recibe 404 aunque su sesión siga vigente.
6. **Given** un correo que no es miembro de ese proyecto, **When** se intenta quitar, **Then** la
   herramienta dice que no era miembro y no cambia nada.

---

### User Story 4 - Generar y revocar el token de un proyecto, y ver llegar el avance (Priority: P1)

El administrador genera un token de envío para un proyecto. La herramienta lo muestra **una sola
vez**, con la indicación de guardarlo como secreto `AVANCES_TOKEN` en el repo del proyecto; el portal
solo guarda una huella que no permite recuperarlo. Con ese token, el repo envía su avance y la persona
invitada lo ve en el portal. Si un token se filtra o ya no se usa, el administrador lo revoca y deja
de servir de inmediato.

**Why this priority**: es el puente entre el repo y el portal. Es también la aceptación del plan de
specs: "desde el CLI: crear cliente, proyecto, invitar, generar token, hacer push con ese token y ver
el proyecto como el invitado".

**Independent Test**: generar un token para un proyecto, enviar un avance con él y comprobar que se
guarda; revocarlo y comprobar que un nuevo envío se rechaza como no autorizado.

**Acceptance Scenarios**:

1. **Given** un proyecto, **When** se genera un token, **Then** la herramienta muestra el token
   completo una sola vez, su identificador y sus primeros caracteres, y explica dónde guardarlo; el
   portal no guarda el token en claro.
2. **Given** ese token, **When** el repo del proyecto envía su avance (primer envío completo),
   **Then** el portal lo acepta y la persona invitada ve el proyecto con su avance al entrar.
3. **Given** un token de un proyecto, **When** se usa para enviar el avance de otro proyecto,
   **Then** el portal lo rechaza (regla 4, ya cubierta por 003).
4. **Given** un token vigente, **When** se revoca por su identificador, **Then** el siguiente envío
   con él se rechaza como no autorizado, y los datos ya recibidos se conservan.
5. **Given** un identificador de token que no existe, **When** se intenta revocar, **Then** la
   herramienta dice que no existe; revocar uno ya revocado no falla y conserva la fecha de la primera
   revocación.
6. **Given** un proyecto que ya tiene un token vigente, **When** se genera otro, **Then** los dos
   sirven hasta que se revoque alguno, y la herramienta avisa cuántos otros tokens vigentes tiene el
   proyecto (así se puede cambiar el secreto del repo sin cortar los envíos y después revocar el
   viejo).

---

### User Story 5 - Marcar un proyecto como terminado o reabrirlo (Priority: P2)

El administrador marca un proyecto como terminado (queda visible para el cliente, con su fecha de
cierre) o lo reabre. Es la misma marca que el repo puede poner con `estado:` en su `.avances.yml`;
gana el último cambio (decisión T41).

**Why this priority**: el cierre lo hace normalmente el repo; el comando sirve cuando el repo ya no
se toca o para corregir.

**Independent Test**: cambiar el estado de un proyecto a terminado y de vuelta a activo; comprobar
el estado y la fecha de cierre en cada paso.

**Acceptance Scenarios**:

1. **Given** un proyecto activo, **When** se marca como terminado, **Then** queda terminado con la
   fecha y hora de ese momento como cierre.
2. **Given** un proyecto terminado, **When** se reabre, **Then** queda activo y sin fecha de cierre.
3. **Given** un proyecto ya terminado, **When** se vuelve a marcar como terminado, **Then** no cambia
   su fecha de cierre y la herramienta dice que ya estaba así.
4. **Given** un proyecto cerrado por el administrador, **When** el repo reenvía su configuración con
   el mismo `estado` que tenía antes (por ejemplo, para cambiar una fecha), **Then** el proyecto sigue
   cerrado (T41: la configuración solo cambia el estado si su `estado` cambió).
5. **Given** un valor de estado distinto de `activo` o `terminado`, **When** se intenta, **Then**
   falla con un mensaje que dice los valores válidos.

---

### User Story 6 - Reiniciar el avance de un spec (Priority: P3)

Cuando la rama de un spec se borró sin merge, el portal se queda con su último avance. El
administrador puede reiniciar ese spec: se borra su estado guardado y el cliente lo ve como "Por
iniciar" (si sigue en `.avances.yml`) hasta que llegue un envío nuevo.

**Why this priority**: caso raro, pero sin esta herramienta un avance falso se quedaría para siempre.

**Independent Test**: con un spec que tiene estado guardado, reiniciarlo y comprobar que su estado
desapareció y que el resto del proyecto no cambió.

**Acceptance Scenarios**:

1. **Given** un spec con estado guardado, **When** se reinicia, **Then** su estado desaparece y el
   proyecto lo trata como nunca recibido; el historial de envíos y de eventos se conserva.
2. **Given** un spec sin estado guardado (o un identificador mal escrito), **When** se intenta
   reiniciar, **Then** la herramienta dice que no había nada que reiniciar y no cambia nada.
3. **Given** un proyecto que no existe, **When** se intenta reiniciar un spec suyo, **Then** la
   herramienta dice que el proyecto no existe.

---

### User Story 7 - Nadie más que el administrador usa la administración (Priority: P1)

Las operaciones de administración solo responden a quien presenta la llave de administración. Una
persona con sesión de cliente, alguien sin llave o con una llave equivocada no puede hacer nada ni
saber qué hay.

**Why this priority**: la administración puede crear cuentas, dar acceso a cualquier proyecto y
generar tokens: es la llave maestra del portal.

**Independent Test**: pedir cada operación de administración sin llave, con una llave incorrecta y
con la sesión de un cliente; comprobar que todas se rechazan igual y que nada cambió.

**Acceptance Scenarios**:

1. **Given** una persona con sesión de cliente (no administradora), **When** pide cualquier ruta de
   administración, **Then** recibe 404 (aceptación del plan de specs) y no cambia nada.
2. **Given** una petición sin llave o con una llave incorrecta, **When** pide cualquier operación de
   administración, **Then** se rechaza sin cambiar nada y sin revelar si el recurso pedido existe.
3. **Given** el portal sin llave de administración configurada, **When** llega cualquier petición de
   administración, **Then** se rechaza siempre (una llave vacía nunca abre nada).
4. **Given** la herramienta sin la llave en su entorno, **When** se corre cualquier comando de
   administración, **Then** termina con un mensaje que dice qué variable falta, sin contactar al
   portal.
5. **Given** cualquier respuesta de administración, **When** llega, **Then** lleva las cabeceras de
   no indexación y seguridad, y ni la llave ni un token de envío aparecen en los registros del portal.

### User Story 8 - Consultar lo que existe sin tocar la base de datos (Priority: P2)

Mientras no exista la página `/admin` (007), el administrador puede ver desde la terminal qué
clientes y proyectos hay, quién es miembro de un proyecto y qué tokens tiene un proyecto, sin
escribir consultas a mano en la base de producción.

**Why this priority**: sin consultas, un token cuyo identificador se perdió no se puede revocar, y
para confirmar con qué correo se invitó a alguien habría que entrar a la base a mano.

**Independent Test**: con dos clientes, tres proyectos, miembros y tokens (uno revocado), correr las
tres consultas y comprobar que muestran todo lo esperado, en orden, y que ninguna salida contiene un
token completo.

**Acceptance Scenarios**:

1. **Given** clientes y proyectos dados de alta, **When** se listan los proyectos, **Then** se ven
   todos, agrupados por cliente y ordenados por nombre, con su identificador, nombre, estado (y fecha
   de cierre si está terminado) y número de miembros; un cliente sin proyectos también aparece.
2. **Given** un proyecto con miembros, **When** se listan sus miembros, **Then** se ven sus correos
   ordenados, con la fecha en que se agregaron, si son administradores y si ya entraron alguna vez.
3. **Given** un proyecto con tokens, **When** se listan sus tokens, **Then** se ven su identificador,
   sus primeros caracteres, la fecha de creación, la del último uso y si está vigente o revocado (con
   la fecha), del más nuevo al más viejo, y nunca el token completo.
4. **Given** un proyecto que no existe, **When** se listan sus miembros o tokens, **Then** la
   herramienta dice que el proyecto no existe.
5. **Given** un portal sin datos, **When** se listan los proyectos, **Then** la herramienta dice que
   no hay clientes ni proyectos todavía.

### Edge Cases

- **Token filtrado**: para cortarlo de inmediato se revoca primero y después se genera el nuevo; los
  envíos fallan (workflow en rojo) hasta que el nuevo esté en el repo, y se reejecutan.

- **Llave de administración equivocada o portal equivocado** (por ejemplo, `AVANCES_URL` apuntando al
  entorno local con la llave de producción): la herramienta dice que la llave fue rechazada o que el
  portal no respondió, sin mostrar la llave.
- **Sin red o portal caído**: la herramienta dice que no pudo contactar al portal y termina con error;
  no reintenta por su cuenta las operaciones que crean algo (un token generado dos veces dejaría uno
  vigente que nadie guardó).
- **Respuesta perdida al generar un token** (la red se corta después de que el portal lo creó): el
  token quedó vigente pero nadie lo vio. Se genera otro, se busca el huérfano en la lista de tokens del
  proyecto (por fecha) y se revoca por su identificador.
- **Correo con mayúsculas o espacios**: se normaliza igual que en `/login` e invitaciones.
- **Quitar a la única persona de un proyecto**: se permite; el proyecto sigue existiendo y solo lo
  ven los administradores.
- **Quitarse el permiso de administrador a uno mismo, o quitárselo al último administrador**: se
  permite; la llave de administración sigue funcionando para volver a darlo.
- **Una persona quitada de todos sus proyectos con sesión vigente**: sigue dentro, pero en `/` ve el
  mensaje de que no tiene proyectos (002).
- **Invitar a un proyecto terminado**: se permite (el cliente conserva el registro, P13).
- **Proyecto creado pero sin configuración**: el primer envío del repo tiene que ser completo
  (`avances push --all`, §4.1); la herramienta lo recuerda al generar el token.
- **Reiniciar un spec que el repo vuelve a enviar**: el siguiente envío lo crea otra vez; reiniciar no
  bloquea nada.
- **Correo con caracteres especiales en la ruta** (`+`, `%`): la herramienta lo codifica para que el
  portal reciba exactamente el correo escrito.
- **Peticiones con cuerpo enorme o mal formado**: se rechazan con un mensaje claro antes de tocar la
  base.

## Requirements *(mandatory)*

### Functional Requirements

**Acceso a la administración**

- **FR-001**: Toda operación de administración MUST exigir la llave de administración del portal
  (`ADMIN_TOKEN`, secreto del Worker), presentada como credencial en cada petición. Es la única forma
  de acceso: una sesión del navegador, aunque sea de un administrador, no sirve para la API
  (decisión T60). La comparación MUST hacerse en tiempo constante, y una llave no configurada o vacía
  MUST rechazar toda petición.
- **FR-002**: Una petición de administración sin llave válida (incluida la de una persona con sesión
  de cliente) MUST responder 404, sin cambiar nada y sin revelar si el cliente, proyecto, persona o
  token pedido existe.
- **FR-003**: Las operaciones de administración MUST estar en un solo conjunto de funciones de
  servicio del portal, que reciben sus dependencias como parámetros. La API las llama tras validar la
  llave; en la v1.1, los formularios de la página `/admin` (007) las llamarán directo tras exigir
  sesión de administrador, sin pasar por la API.

**Primer administrador y permisos**

- **FR-004**: MUST existir una operación que da permiso de administrador a un correo y crea la cuenta
  si no existe (misma forma que una persona invitada: sin verificar, sin nombre), sin enviar correo
  (decisión T28). Repetirla no duplica nada.
- **FR-005**: MUST existir la operación inversa, que quita el permiso sin borrar la cuenta ni sus
  membresías. Si el correo no existe, MUST decirlo.

**Clientes y proyectos**

- **FR-006**: MUST poder crearse un cliente con identificador corto (minúsculas, números y guiones, de
  1 a 64 caracteres, igual que el de proyecto en `.avances.yml`) y nombre (de 1 a 120 caracteres, sin
  espacios al borde). El identificador es único.
- **FR-007**: MUST poder crearse un proyecto dentro de un cliente existente, con identificador corto
  (mismo formato que `proyecto:` de `.avances.yml`) y nombre (de 1 a 120 caracteres). El identificador
  es único en todo el portal. El proyecto nace activo, sin configuración y sin avance.
- **FR-028**: MUST poder cambiarse el nombre de un cliente y el de un proyecto (decisión T63), con las
  mismas reglas que al crearlos. El identificador MUST NOT poder cambiarse por ningún medio en la v1.
- **FR-008**: MUST poder cambiarse el estado de un proyecto entre activo y terminado: terminar fija la
  fecha de cierre al momento del cambio, reabrir la borra, y repetir el estado actual no cambia nada.
  Escribe los mismos datos que la configuración del repo y gana el último cambio (decisión T41).

**Miembros**

- **FR-009**: Invitar MUST usar el servicio de invitación de 002 sin duplicar su lógica: crea la
  cuenta si hace falta, crea la membresía, envía el aviso solo si la membresía es nueva, e informa si
  la persona se creó, si la membresía es nueva y si el aviso se envió.
- **FR-010**: Los errores del servicio de invitación (proyecto inexistente, correo inválido) MUST
  traducirse a mensajes del sistema de traducciones del portal; quien invita los ve en español.
- **FR-011**: MUST poder quitarse a una persona de un proyecto por su correo. La cuenta MUST quedar
  intacta. Si no era miembro, MUST decirlo sin cambiar nada.

**Tokens de envío**

- **FR-012**: MUST poder generarse un token de envío para un proyecto. El token en claro MUST
  mostrarse una sola vez en la respuesta y nunca guardarse; el portal guarda su huella y sus primeros
  6 caracteres (§11). La respuesta MUST incluir el identificador del token, para poder revocarlo.
- **FR-013**: Generar un token MUST NOT revocar los anteriores del proyecto (decisión T62): conviven
  hasta que el administrador revoque el que ya no se usa. La respuesta MUST decir cuántos otros tokens
  vigentes tiene el proyecto, y la herramienta MUST recordar que se revoque el anterior cuando el
  nuevo ya esté guardado en el repo.
- **FR-014**: MUST poder revocarse un token por su identificador; desde ese momento los envíos con él
  responden "no autorizado". Revocar uno ya revocado MUST NOT cambiar su fecha de revocación.

**Reinicio de un spec**

- **FR-015**: MUST poder borrarse el estado guardado de un spec de un proyecto. Los envíos guardados y
  los eventos MUST conservarse. Si no había estado guardado para ese spec, MUST decirlo.

**Consultas** (decisión T61)

- **FR-024**: MUST poder listarse todos los clientes con sus proyectos (identificador, nombre, estado,
  fecha de cierre y número de miembros), agrupados por cliente y ordenados por nombre.
- **FR-025**: MUST poder listarse los miembros de un proyecto: correo, fecha en que se agregó, si es
  administrador y si ya entró alguna vez (correo verificado).
- **FR-026**: MUST poder listarse los tokens de un proyecto: identificador, primeros 6 caracteres,
  fechas de creación, último uso y revocación, del más nuevo al más viejo. La lista MUST NOT incluir
  el token completo ni su huella.
- **FR-027**: Las consultas MUST ser de solo lectura y exigir la misma llave que el resto (FR-001).

**Herramienta de línea de comandos**

- **FR-016**: Cada operación MUST tener su comando `avances admin ...` con los nombres de §4. La
  herramienta MUST leer la llave de la variable de entorno `AVANCES_ADMIN_TOKEN` (nunca de un
  argumento, que quedaría en el historial de la terminal) y la dirección del portal de `AVANCES_URL`
  (por defecto `https://avances.astel.mx`).
- **FR-017**: La herramienta MUST mostrar el resultado de cada comando en español, en una o pocas
  líneas legibles, y terminar con código 0 si la operación se hizo (o ya estaba hecha) y 1 si falló.
  Los errores MUST mostrar el mensaje del portal; un error de uso (opción faltante o desconocida)
  MUST mostrar la ayuda del comando sin contactar al portal.
- **FR-018**: La herramienta MUST NOT reintentar por su cuenta una operación de administración ni
  imprimir la llave en ningún mensaje.
- **FR-019**: Los comandos de administración MUST viajar en el mismo archivo único de la herramienta
  que usan los repos de cliente (`templates/avances.mjs`, decisión T19), de modo que el administrador
  pueda usarlos con Node desde cualquier máquina, sin instalar dependencias.

**Transversales**

- **FR-020**: Toda entrada (cuerpos y parámetros de la API, opciones de la herramienta) MUST validarse
  con los esquemas del paquete común del proyecto, compartidos por la herramienta y el portal.
- **FR-021**: Toda respuesta de administración MUST ser JSON con la forma de errores de §5 (`error`,
  `message`, `detail` opcional) y llevar las cabeceras de §11. Un método no admitido MUST responder
  405 en el mismo formato.
- **FR-022**: Ni la llave de administración ni un token de envío en claro MUST aparecer en los
  registros del portal; los correos en registros MUST ir enmascarados.
- **FR-023**: Este spec MUST NOT agregar la página `/admin` (007), cambiar el formato del envío de
  avance ni de `.avances.yml`, ni agregar migraciones.

### Key Entities *(include if feature involves data)*

Todas existen desde 001 (§6); este spec no agrega tablas ni columnas.

- **Cliente**: empresa o persona para la que se hace el proyecto; identificador corto y nombre.
- **Proyecto**: pertenece a un cliente; identificador corto (el de `.avances.yml`), nombre, estado
  (activo o terminado) y fecha de cierre.
- **Usuario**: persona que puede entrar; correo único y permiso de administrador.
- **Miembro de proyecto**: une a una persona con un proyecto; define qué ve cada cliente.
- **Token de envío**: credencial con la que el repo de un proyecto envía su avance; se guarda su
  huella, sus primeros caracteres y sus fechas de creación, último uso y revocación.
- **Estado de spec**: último avance recibido de cada spec de un proyecto; es lo que borra el reinicio.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El administrador deja listo un proyecto nuevo (cliente, proyecto, invitación y token)
  en menos de 5 minutos con 4 comandos, sin tocar la base de datos a mano.
- **SC-002**: El flujo completo de la aceptación del plan (crear cliente, proyecto, invitar, generar
  token, enviar avance con ese token y ver el proyecto como la persona invitada) pasa en una prueba
  automática de punta a punta y, después del merge, una vez en producción.
- **SC-003**: En el 100 % de las pruebas, toda operación de administración sin llave válida (sin
  llave, llave incorrecta, llave vacía configurada o sesión de cliente) se rechaza con 404 y no cambia
  nada.
- **SC-004**: Un token revocado deja de servir en el siguiente envío, en el 100 % de los casos.
- **SC-005**: Ningún mensaje que vea el administrador está en inglés ni contiene la llave de
  administración; el token en claro aparece solo en la respuesta de su creación.
- **SC-006**: Después del merge, el administrador se da de alta en producción siguiendo solo el
  quickstart y entra en `avances.astel.mx` con un código recibido en su correo real. Con eso y con la
  primera invitación real se cierra la comprobación pendiente de 002 (SC-006 de 002: código y aviso
  llegan a Gmail y Outlook con remitente "Avances · Astel" `<avances@astel.mx>`, sin caer en spam).
- **SC-007**: `check`, `test` y `lint` en verde, con pruebas de cada escenario de US1 a US8.

## Assumptions

- 002 y 003 están integrados y desplegados en `https://avances.astel.mx`. El esquema de §6 ya tiene
  todas las tablas que se usan aquí: este spec no agrega migraciones.
- `ADMIN_TOKEN` ya está cargado como secreto del Worker en producción y guardado en el gestor de
  contraseñas del dueño. En local se lee de `apps/portal/.dev.vars`.
- La llave de administración solo la tiene el dueño del portal; no hay varios administradores con
  llaves distintas ni registro de quién hizo qué en la v1.
- Las operaciones de administración son pocas y las hace una persona: no necesitan límite de
  frecuencia propio (la llave es larga y aleatoria; adivinarla no es práctico).
- No hay borrado de clientes, proyectos ni personas en la v1, ni cambio de identificador (T63): un
  proyecto creado con el identificador equivocado queda sin miembros ni token y solo lo ven los
  administradores.
- El correo de aviso al invitar es el de 002 (decisión T31); este spec no cambia su texto.
- La página `/admin` (007) llamará a las mismas funciones de servicio; este spec no la construye.
- El repo de cada proyecto guarda el token como secreto `AVANCES_TOKEN` de GitHub (§4.2); esa parte la
  hace el desarrollador del proyecto, fuera del portal.
