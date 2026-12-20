# Feature Specification: Administración guiada

**Feature Branch**: `012-admin-guiada`

**Created**: 2026-12-19

**Status**: Approved (dueño, 2026-12-19). Implementado; diseño aprobado el 2026-12-20.

**Input**: Que quien administra dé de alta un proyecto, lo conecte e invite a su cliente sin leer una guía, y vea de un
vistazo qué necesita su atención. Hoy `/admin` funciona, pero es una página larga de formularios, con identificadores
técnicos, tokens y una lista sin prioridad. El 008 explicó la confusión con textos de ayuda; este spec la quita.

**Maquetas**: [`maquetas/`](maquetas/README.md). Inicio, paso 2 del alta y Resumen del proyecto le gustaron al dueño; las
demás se hicieron en este spec para su aprobación.

## Vocabulario

| Palabra | Qué es |
|---|---|
| **Dirección** | Lo que hoy se llama "identificador" del proyecto: el final de su enlace (`/p/tienda-en-linea`) y la línea `proyecto:` de su repo |
| **Parte** | Lo que el repo llama *spec*, igual que en el reporte del cliente (T151) |
| **Llave de envío** | El token de ingesta: lo que usa un repo para mandar su avance sin la App de GitHub |
| **Aviso** | Un motivo concreto por el que un proyecto necesita atención |
| **Fuente** | De dónde llega el avance: un repo conectado o al menos una llave de envío vigente |
| **Cliente invitado** | Persona con acceso al proyecto que no es administradora |
| **Sin estrenar** | Proyecto sin repo, sin llaves (ni revocadas), sin personas y sin ningún avance recibido |

## Clarifications

### Session 2026-12-19

- Q: Cuántos días sin entrar hacen que un proyecto pida atención → A: 3 días de calendario desde la primera invitación
  (invitado el lunes, aviso el jueves).
- Q: Se puede corregir la dirección después de crear el proyecto → A: Sí, mientras nadie la use: sin repo, sin llaves, sin
  personas y sin avance. Después queda fija. Ajusta T63.
- Q: Un proyecto activo sin nadie invitado pide atención → A: Sí. En un proyecto interno, el aviso se quita agregándose
  como persona con acceso.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dar de alta un proyecto sin leer una guía (Priority: P1)

Quien administra pulsa "Nuevo proyecto", escribe el cliente y el nombre, elige el repo de una lista y escribe el correo
de su cliente. No escribe identificadores, no copia archivos y no cambia de página para saber qué sigue.

**Why this priority**: es la tarea que hoy obliga a leer ayudas y a saltar entre tres formularios.

**Independent Test**: con un portal que ya tiene la App de GitHub, crear un proyecto con un cliente nuevo, conectarlo e
invitar a una persona, siguiendo solo los botones de la pantalla.

**Acceptance Scenarios**:

1. **Given** un cliente nuevo y el nombre "Tienda en línea", **When** pulsa "Crear y seguir", **Then** quedan creados el
   cliente y el proyecto, con la dirección `tienda-en-linea`, y ve el paso 2.
2. **Given** el paso 2, **When** elige un repo y pulsa "Conectar y seguir", **Then** el portal lee el repo en ese momento
   y, si la lectura sale bien, muestra el paso 3.
3. **Given** el paso 2, **When** el repo no tiene su archivo `.avances.yml`, **Then** ve que quedó conectado, qué archivo
   falta con la línea exacta que lleva, y puede volver a leer o seguir al paso 3.
4. **Given** el paso 3, **When** escribe un correo y lo envía, **Then** ve que la invitación salió y un resumen del alta.
5. **Given** cualquier paso, **When** elige "Hacerlo después", **Then** pasa al siguiente sin perder nada, y el proyecto
   queda en el inicio con lo que le falta.
6. **Given** que algo falla al crear, **When** ve el error, **Then** no quedó creado ni el cliente ni el proyecto y lo
   que escribió sigue en los campos.

### User Story 2 - Saber de un vistazo qué necesita mi atención (Priority: P1)

Al abrir la administración ve arriba los proyectos con un problema o un pendiente, cada uno con el motivo y un enlace que
lleva a resolverlo. Los que van bien quedan debajo, con su avance y su última actualización. Los terminados, plegados.

**Why this priority**: es lo que se abre cada día; hoy una lectura fallida solo se ve entrando proyecto por proyecto.

**Independent Test**: con un proyecto en cada situación, comprobar grupo, motivo, orden y a dónde lleva cada enlace.

**Acceptance Scenarios**:

1. **Given** un proyecto cuya última lectura falló, **When** abre el inicio, **Then** aparece primero en "Necesitan tu
   atención" y su enlace lleva al error y a cómo corregirlo.
2. **Given** un proyecto con dos motivos, **When** abre el inicio, **Then** ve el más importante y cuántos más hay; en la
   página del proyecto ve todos.
3. **Given** que corrige el motivo, **When** vuelve al inicio, **Then** el proyecto ya está en "Al corriente".
4. **Given** un proyecto terminado con una lectura fallida, **When** abre el inicio, **Then** no pide atención.
5. **Given** ningún pendiente, **When** abre el inicio, **Then** lo dice en una frase y muestra los proyectos.

### User Story 3 - Atender un proyecto sin buscar (Priority: P1)

En la página del proyecto, lo de todos los días (avance, repo, personas) está en Resumen. Personas, Repositorio y Ajustes
tienen su pestaña, y lo que se usa una vez al año no estorba.

**Why this priority**: aquí viven todas las funciones de hoy; sin esto, el alta y el inicio llevan a la página confusa.

**Independent Test**: recorrer el inventario de `contracts/inventario.md` y hacer cada cosa desde su lugar nuevo.

**Acceptance Scenarios**:

1. **Given** un cliente invitado que no ha entrado, **When** abre Resumen, **Then** ve el aviso con los días que han
   pasado y puede volver a enviarle la invitación desde ahí.
2. **Given** un repo con error, **When** abre Repositorio, **Then** lee qué pasó, qué hacer y que el avance guardado no
   cambió, y puede volver a leer.
3. **Given** un proyecto sin la App de GitHub, **When** abre Repositorio, **Then** encuentra la llave de envío con sus
   pasos completos.
4. **Given** una acción que corta algo, **When** la pulsa, **Then** primero ve qué va a pasar y decide; el primer clic no
   cambia nada.

### User Story 4 - Volver a invitar a quien no ha entrado (Priority: P2)

Si un cliente perdió el correo, quien administra se lo vuelve a enviar con un botón.

**Why this priority**: hoy no existe: hay que quitar a la persona e invitarla otra vez.

**Independent Test**: invitar, volver a invitar, repetir de inmediato y comprobar cuántos correos salieron.

**Acceptance Scenarios**:

1. **Given** una persona que no ha entrado, **When** pulsa "Volver a invitar", **Then** recibe el mismo correo de
   invitación y la pantalla lo confirma.
2. **Given** que se le envió hace menos de una hora, **When** lo intenta otra vez, **Then** no sale otro correo y la
   pantalla dice cuándo podrá.
3. **Given** una persona que ya entró, **When** la ve en la lista, **Then** no hay botón para volver a invitarla.

### User Story 5 - Gestionar clientes y ver administradores (Priority: P3)

Los clientes tienen su lista, para cambiarles el nombre o crear uno sin proyecto. Los administradores, la suya, de solo
lectura.

**Why this priority**: se usa poco, pero hoy existe y no se puede perder.

**Independent Test**: cambiar el nombre de un cliente sin proyectos y ver la lista de administradores.

**Acceptance Scenarios**:

1. **Given** un cliente creado desde la terminal y sin proyectos, **When** abre Clientes, **Then** lo ve y puede crearle
   un proyecto.
2. **Given** la lista de administradores, **When** la abre, **Then** ve quién tiene permiso, cuál cuenta es la suya y
   cómo se agrega otro, sin poder cambiarlo desde ahí (T82).

### Edge Cases

- Nombre con acentos, ñ, símbolos o mayúsculas: la dirección sale en minúsculas, sin acentos y con guiones.
- Nombre del que no queda nada utilizable ("日本語", "¡¡!!"): no se inventa una dirección; se pide escribirla.
- Nombre muy largo: la dirección se corta en una palabra completa, nunca a la mitad ni con guion al final.
- Dirección ocupada: si salió del nombre, se usa la siguiente libre y se muestra; si la escribió una persona, se avisa y
  se propone una.
- Cliente nuevo con el nombre de uno que ya existe: se avisa y se pide elegirlo, sin crear un duplicado.
- Dos personas crean el mismo proyecto a la vez, o doble clic en "Crear y seguir": nunca queda un cliente sin su proyecto.
- El cliente elegido ya no existe al enviar: error en ese campo.
- Alta abandonada a la mitad y retomada otro día, o desde otro dispositivo.
- Portal sin la App de GitHub: el paso 2 ofrece la llave de envío en lugar de una lista vacía.
- Cuenta con decenas de repos: la lista no se vuelve interminable.
- Lectura en curso: no cuenta como falla hasta que pasa el tiempo límite de hoy.
- El proyecto tiene repo y llaves a la vez: se avisa, como hoy (T103), y no pide atención.
- Las únicas personas con acceso son administradoras (proyecto interno): no cuenta como "el cliente no ha entrado".
- La persona ya entró para ver otro proyecto: cuenta como que ya entró.
- La invitación se guardó pero el correo falló: se dice, y la persona puede avisar por su cuenta.
- Recargar la página después de generar una llave puede generar otra (T83): se sigue advirtiendo.
- Direcciones de administración guardadas en favoritos.

## Requirements *(mandatory)*

### Functional Requirements

**Inicio**

- **FR-001**: El inicio MUST agrupar los proyectos en "Necesitan tu atención", "Al corriente" y terminados; los
  terminados, plegados y con su número.
- **FR-002**: Cada fila MUST mostrar nombre, cliente, porcentaje con su barra (o "Sin avance todavía"), última
  actualización y, según el grupo, el motivo o cuántas personas tienen acceso. Porcentaje y actualización MUST coincidir
  con los del reporte del cliente.
- **FR-003**: Un proyecto activo MUST pedir atención solo por estos motivos, en este orden de importancia:

  | # | Motivo | Cuándo | Lleva a |
  |---|---|---|---|
  | 1 | El portal ya no puede leer el repo | El repo conectado está sin acceso | Repositorio |
  | 2 | La última lectura del repo falló | El repo tiene un error de lectura sin resolver, o una lectura que se cortó | Repositorio |
  | 3 | Falta conectar el repo | El proyecto no tiene fuente | Repositorio |
  | 4 | El repo aún no envía avance | Tiene fuente y nunca se ha recibido un avance | Repositorio |
  | 5 | Falta invitar al cliente | Nadie tiene acceso | Personas |
  | 6 | El cliente aún no ha entrado | Hay clientes invitados, ninguno ha entrado nunca y pasaron 3 días de calendario o más desde la primera invitación | Personas |

- **FR-004**: Con varios motivos, el inicio MUST mostrar el más importante y cuántos más hay. Entre proyectos con el
  mismo motivo va primero el que lleva más tiempo. Un proyecto terminado nunca pide atención.
- **FR-005**: "Al corriente" MUST ordenarse por actualización más reciente.
- **FR-006**: Los motivos MUST calcularse con los datos que ya existen, en cada visita, sin guardar nada nuevo. El
  portal MUST decir con claridad lo que no puede saber: si un repo con llave dejó de enviar, no se nota aquí.

**Alta de un proyecto**

- **FR-010**: El alta MUST tener tres pasos a la vista: cliente y nombre, repo, invitación. Solo el primero es
  obligatorio.
- **FR-011**: El paso 1 MUST permitir elegir un cliente existente o escribir uno nuevo, y crear cliente y proyecto juntos:
  o quedan los dos o no queda ninguno.
- **FR-012**: La dirección MUST crearse a partir del nombre, sin pedirla, y MUST poder elegirse a mano antes de crear.
- **FR-013**: Las reglas para crearla MUST ser las de `contracts/direccion.md`: solo caracteres que el formato actual
  permite, 64 como máximo, sin choques y sin inventar cuando no queda nada utilizable.
- **FR-014**: La dirección de un proyecto **sin estrenar** MUST poder corregirse. En cuanto tiene repo, llave, personas o
  avance, MUST quedar fija (T63) y la pantalla MUST decir por qué.
- **FR-015**: El paso 2 MUST listar los repos disponibles con su cuenta, poner primero los que se parecen al nombre del
  proyecto y plegar el resto si son muchos. "No veo mi repo" MUST explicar cómo dar acceso y permitir actualizar la lista.
- **FR-016**: Si la lectura falla, el repo MUST quedar conectado, con el error y cómo corregirlo en la misma pantalla, y
  MUST poder seguir al paso 3.
- **FR-017**: Cada paso MUST poder dejarse y retomarse por su dirección; el alta siempre abre en el primer paso pendiente.

**Página del proyecto**

- **FR-020**: El proyecto MUST tener cuatro pestañas, cada una con su dirección: Resumen, Personas, Repositorio y Ajustes.
- **FR-021**: Resumen MUST mostrar todos los avisos con el botón que resuelve cada uno, el avance por parte, el estado del
  repo, las personas y un campo para invitar. En proyectos de más de 12 partes MUST listar solo las que están en
  desarrollo y contar las demás.
- **FR-022**: Personas MUST listar a quienes tienen acceso, si ya entraron y desde cuándo están invitadas, con invitar,
  volver a invitar y quitar.
- **FR-023**: Repositorio MUST reunir todo lo del repo: conexión, última lectura, error, volver a leer, desconectar y,
  plegada, la alternativa con llave de envío (generar, lista, revocar y sus pasos). Se abre sola si la App no está
  configurada, si hay llaves vigentes o si se acaba de generar una.
- **FR-024**: Ajustes MUST reunir nombre, dirección, cliente, terminar o reabrir y, plegado, borrar el avance guardado de
  una parte.
- **FR-025**: Toda función del inventario MUST seguir disponible en el lugar que dice `contracts/inventario.md`.
- **FR-026**: MUST haber una lista de clientes (crear, cambiar nombre, sus proyectos) y una de administradores, de solo
  lectura (T82).

**Volver a invitar**

- **FR-030**: MUST enviar el mismo correo de invitación a quien tiene acceso y no ha entrado nunca. No crea cuentas, no
  cambia permisos y nunca lleva código ni enlace que inicie sesión (T31).
- **FR-031**: MUST permitir como máximo un reenvío por persona y proyecto cada hora, y 30 correos de invitación por hora
  por administrador entre altas y reenvíos. Al pasarse, no se envía nada y la pantalla dice cuándo se podrá.

**Textos**

- **FR-040**: Los textos MUST explicar en la propia acción, sin bloques de ayuda repetidos. Los de 008 que sobran se
  retiran según `contracts/textos.md`.
- **FR-041**: La administración MUST hablar de "dirección", "partes" y "llave de envío", y mencionar el nombre técnico
  (`.avances.yml`, `AVANCES_TOKEN`) solo donde hay que escribirlo o copiarlo.
- **FR-042**: Cada error MUST decir qué pasó y qué hacer, junto al campo o la sección que lo causó.

**Seguridad y compatibilidad**

- **FR-050**: Toda página y toda acción de administración, nueva o movida, MUST comprobar por su cuenta que hay sesión de
  administrador. Para cualquier otra persona MUST responder igual que una página inexistente.
- **FR-051**: Quitar a una persona, revocar una llave, desconectar el repo y borrar el avance de una parte MUST pedir
  confirmación en una pantalla que nombra el objeto y la consecuencia (T81).
- **FR-052**: Un formulario enviado desde otro sitio MUST rechazarse sin cambiar nada.
- **FR-053**: La llave nueva MUST mostrarse una sola vez, sin guardarse en claro y sin quedar en
  copias del navegador, en la dirección de la página ni en registros.
- **FR-054**: Ninguna acción de la página MUST poder cambiar quién es administrador (T82).
- **FR-055**: Cada acción que cambia algo MUST dejar una línea en los registros del servidor con qué acción fue, quién
  la hizo (identificador interno), en qué proyecto y si salió bien; nunca correos, llaves ni lo que se escribió. Lo que la
  base ya guarda hoy (quién conectó el repo, fechas de alta, de revocación y de cierre) se conserva.
- **FR-056**: `/admin` y `/admin/proyectos/{dirección}` MUST seguir funcionando. La API de administración y el CLI no
  cambian.
- **FR-057**: Todo MUST funcionar sin JavaScript.
- **FR-058**: El inicio MUST funcionar con 100 proyectos activos dentro de los límites de la base (T130).

### Key Entities

Sin datos nuevos. Se leen: proyecto, cliente, acceso de personas, llaves de envío, conexión del repo y estado de cada
parte. Aviso: motivo, desde cuándo y a dónde lleva; se calcula, no se guarda.

## Success Criteria *(mandatory)*

- **SC-001**: Una persona que no conoce el portal crea un proyecto, lo conecta e invita a su cliente en menos de 3
  minutos, sin salir del recorrido ni abrir una guía.
- **SC-002**: El alta pide a lo más 4 datos: cliente, nombre, repo y correo.
- **SC-003**: Con un proyecto en cada motivo de FR-003, el 100% aparece en su grupo, con su motivo y en su orden.
- **SC-004**: Desde el inicio, resolver cualquier aviso toma a lo más 2 clics además de lo que haya que escribir.
- **SC-005**: El 100% de las funciones del inventario tiene una prueba en su lugar nuevo.
- **SC-006**: El 100% de las páginas y acciones de administración responde como página inexistente a quien no es
  administrador, sin escribir nada.
- **SC-007**: En 50 intentos de alta con fallas provocadas, queda 0 veces un cliente sin su proyecto.
- **SC-008**: Accesibilidad 100 en la medición automática de cada pantalla, en móvil y escritorio; contraste AA; todo se
  opera con teclado; sin desplazamiento horizontal a 360 px.
- **SC-009**: El inicio con 100 proyectos activos de 33 partes responde en menos de 1 segundo.
- **SC-010**: El dueño aprueba la comparación de capturas contra las maquetas en escritorio y celular.

## Assumptions

- Quien administra es desarrollador o dueño de la instancia (T101): sabe qué es un repo, no tiene por qué saber cómo
  funciona el portal.
- "Ya entró" es lo que el portal sabe hoy: que la persona usó un código al menos una vez, en cualquier proyecto. No se
  muestra una fecha de último acceso, porque se pierde al cerrar sesión y engañaría.
- El correo de invitación no cambia.
- El cliente no ve ningún cambio.

### Ajustes sobre las maquetas aprobadas

El 2026-12-20 el dueño aprobó el diseño comparando las capturas con las maquetas (Pausa 2, SC-010), con estas
diferencias:

- En `/admin/clientes`, cada fila incluye una línea discreta con el identificador (`slug`) y la fecha de alta del cliente, para cumplir `contracts/inventario.md` fila 1 (FR-025) sobre la maqueta.
- En Repositorio (`Llave de envío`), cada llave revocada incluye fecha de creación y último uso en su misma línea, para cumplir `contracts/inventario.md` fila 21 (FR-025) sobre la maqueta.
- En Ajustes (`Borrar el avance guardado de una parte`), cada parte incluye su estado en su misma línea, para cumplir `contracts/inventario.md` fila 24 (FR-025) sobre la maqueta.
- En el alta, un fallo que no es de un campo (límite de invitaciones, error del portal) se avisa en su paso (FR-031, FR-042); ninguna maqueta lo dibuja.
- "Conectar y seguir" sin elegir repo dice "Elige un repo.".
- Un repo sin acceso cuya falla no tiene fecha propia dice "La última lectura falló.", sin fecha.
- El inicio sin proyectos conserva bajo la tarjeta el enlace "Clientes", para llegar a los clientes que no tienen proyecto.

## Out of Scope

Cambios a la vista del cliente, a `.avances.yml` o al envío; notificaciones por correo; borrar proyectos o clientes;
mover un proyecto a otro cliente; dar o quitar permisos de administrador desde la página (T82); la exigencia de
`AVANCES_URL` en el CLI; hacer público el repo; segundo idioma.
