# Feature Specification: Pendientes, avisos de cambios y detalle de tareas en la vista del cliente

**Feature Branch**: `006-detalle-cliente`

**Created**: 2026-12-10

**Status**: Draft

**Input**: Descripción del orquestador: "006-detalle-cliente (v1.1): lo que §10 de la especificación
técnica marca como v1.1 en la vista del proyecto `/p/[slug]`: (1) pendientes del cliente
(`pendientes_cliente` de `.avances.yml`) con 'desde hace N días', ocultos si no hay; (2) 'Fecha
ajustada · antes X' junto a la fecha estimada de una etapa si cambió en los últimos 30 días (eventos
`date_changed`); (3) aviso 'Se agregaron N tareas · fecha' en cada spec (eventos `tasks_added` de los
últimos 30 días); (4) desplegable cerrado con la lista de tareas (texto limpio y si está hecha) solo
para specs con `detalle` true (nunca técnicos), que funcione sin JavaScript. No cambia el contrato de
ingesta, el payload, `.avances.yml` ni el esquema. Aislamiento: solo miembros o admin; todo filtrado
por el proyecto. Aceptación: con eventos de prueba la vista muestra cada aviso y lo oculta pasados 30
días; un spec técnico o con `detalle: false` no muestra desplegable; Lighthouse de accesibilidad
≥ 95; ningún texto fijo fuera de Paraglide; responsive desde 360 px."

**Etapa en `.avances.yml`**: Portal v1.1. **Nivel de implementación**: Medio-alto (Sonnet 5.5 ·
`high`): UI con muchas reglas de presentación. **Depende de**: 004-portal (integrado y desplegado),
con 002-acceso (aislamiento) y 003-ingesta (datos y eventos). **En paralelo con**: 007-admin-web.

## Contexto

La v1 mínima ya está en producción: el cliente entra con un código y ve en `/p/[slug]` su proyecto
por etapas y specs, con porcentaje, conteo y fechas (spec 004). Desde 003 el portal también guarda
tres cosas que la vista todavía no muestra:

- la lista de **pendientes del cliente** que el equipo escribe en `.avances.yml` (lo que el proyecto
  espera de él: un logotipo, accesos, una aprobación), con la fecha desde la que se espera;
- los **eventos** de cada envío: cuándo se movió la fecha estimada de una etapa y cuándo creció el
  número de tareas de un spec;
- el **texto de las tareas** de los specs que se pueden mostrar en detalle (ya limpio de rutas e
  identificadores técnicos).

Este spec las lleva a la pantalla. Su razón es la regla de transparencia: si el porcentaje baja
porque se agregaron tareas, o si una fecha se movió, el cliente lo ve explicado en el mismo lugar, sin
tener que preguntar; y si el proyecto está detenido esperando algo de él, lo ve primero.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §2 (`pendientes_cliente`, `tecnico`,
`detalle`), §3.2 (limpieza del texto de una tarea), §5.1 (qué se guarda y cuándo se genera cada
evento, decisiones T22 y T42), §6 (`events.detail_json`, `spec_states.items_json`), §10 (interfaz) y
§11 (aislamiento). Reglas de producto 1 (transparencia), 3 (lo que no se muestra no se envía) y 4
(aislamiento) de `AGENTS.md`; principios I, III, IV, V y VI de la constitución.

No cambia el contrato de ingesta, el payload, `.avances.yml` ni el esquema de base de datos: todo lo
que se muestra ya se recibe y se guarda desde la v1.

## Clarifications

### Session 2026-12-10

- Q: Si la fecha de una etapa se movió más de una vez en los últimos 30 días, ¿qué fecha se muestra
  como "antes"? → A: La que tenía antes del primer cambio de la ventana (la original del mes); si la
  fecha volvió a ese valor, no hay aviso. Registrado como decisión T70.
- Q: Si a un spec se le agregaron tareas varias veces en los últimos 30 días, ¿cómo se muestra el
  aviso? → A: Un solo aviso con la suma de lo agregado en la ventana y la fecha del aumento más
  reciente ("Se agregaron 5 tareas · 8 de diciembre de 2026"). Registrado como decisión T71.
- Q: Si se quitan tareas de un spec (y por eso su porcentaje sube), ¿se muestra un aviso? → A: Sí, un
  aviso propio "Se quitaron N tareas · fecha" con las mismas reglas que el de agregadas (ventana de 30
  días, suma, fecha del más reciente). Si hubo de los dos, se muestran ambos. Registrado como decisión
  T72 (amplía el alcance de 006 en `specs-v1.md` y §10).
- Q: ¿Cómo se ve la sección de pendientes del cliente? → A: Título "Lo que necesitamos de ti"; cada
  línea con el texto, los días y la fecha de calendario: "Logotipo en alta resolución · desde hace 12
  días (28 de noviembre de 2026)". Textos en el sistema de traducciones. Registrado como decisión T73.
- Q: ¿La prueba de navegador de la vista del cliente corre también en el CI de GitHub en cada PR? → A:
  Sí: el workflow de CI corre la prueba de navegador (Playwright) en cada PR y push a `main`; la medición
  de accesibilidad (Lighthouse) sigue solo en local y su resultado se anota en el handoff. Registrado
  como decisión T74 (actualiza T50).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El cliente ve lo que el proyecto espera de él (Priority: P1)

Una clienta entra a su proyecto y, antes de las etapas, ve una sección con lo que el equipo le pidió y
todavía no ha llegado: "Logotipo en alta resolución · desde hace 12 días". Sabe de inmediato qué le
toca hacer para que el proyecto avance y desde cuándo se espera.

**Why this priority**: Es lo único de la vista que pide una acción al cliente. Un pendiente del
cliente que nadie ve detiene el proyecto sin que el porcentaje lo explique.

**Independent Test**: Con un proyecto cuya config tiene dos pendientes (uno de hace 12 días y otro de
hoy), la vista muestra la sección con ambos y su antigüedad; con una config sin pendientes, la sección
no aparece.

**Acceptance Scenarios**:

1. **Given** una config con `pendientes_cliente` de dos elementos, **When** un miembro abre la vista,
   **Then** ve una sección de pendientes entre el encabezado del proyecto y las etapas, con cada
   pendiente en el orden de `.avances.yml`, su texto y cuántos días lleva esperando.
2. **Given** un pendiente con `desde` 2026-11-28 visto el 10 de diciembre de 2026, **When** se abre la
   vista, **Then** dice "desde hace 12 días (28 de noviembre de 2026)"; con `desde` de ayer, el texto
   usa el singular; con `desde` de hoy, dice que es de hoy (con su fecha).
3. **Given** una config sin `pendientes_cliente` o con la lista vacía, **When** se abre la vista,
   **Then** no hay sección de pendientes, ni título vacío, ni mensaje de "sin pendientes".
4. **Given** un pendiente con `desde` en el futuro (un error de captura), **When** se abre la vista,
   **Then** se muestra como pendiente de hoy, nunca con días negativos.
5. **Given** el equipo quita un pendiente de `.avances.yml` y hace push, **When** se abre la vista,
   **Then** el pendiente ya no aparece.

---

### User Story 2 - El cliente entiende por qué cambió una fecha estimada (Priority: P2)

El cliente recuerda que la etapa "Catálogo" terminaba el 20 de diciembre; hoy ve "Fecha estimada:
10 de enero de 2027 · Fecha ajustada · antes 20 de diciembre de 2026". No tiene que comparar de
memoria ni preguntar si leyó mal.

**Why this priority**: Una fecha que se mueve en silencio destruye la confianza más que una fecha
tardía. Es transparencia, pero no bloquea al cliente como un pendiente.

**Independent Test**: Con un evento `date_changed` de hace 5 días para una etapa, la vista muestra el
aviso junto a su fecha estimada; con el mismo evento fechado hace 31 días, no lo muestra.

**Acceptance Scenarios**:

1. **Given** una etapa cuya fecha estimada cambió hace 5 días de 2026-12-20 a 2027-01-10, **When** se
   abre la vista, **Then** junto a la fecha estimada aparece "Fecha ajustada · antes 20 de diciembre
   de 2026".
2. **Given** el mismo cambio, pero hace más de 30 días, **When** se abre la vista, **Then** solo se ve
   la fecha estimada, sin aviso.
3. **Given** una etapa a la que se le puso fecha por primera vez, **When** se abre la vista, **Then**
   no hay aviso (poner la primera fecha no es un ajuste, decisión T42).
4. **Given** varios cambios de fecha de la misma etapa dentro de los últimos 30 días, **When** se abre
   la vista, **Then** hay un solo aviso por etapa y la fecha "antes" es la que tenía antes del primer
   cambio de la ventana (20 dic → 5 ene → 10 ene muestra "antes 20 de diciembre de 2026").
5. **Given** cambios de fecha de otras etapas o de otro proyecto, **When** se abre la vista, **Then**
   cada aviso aparece solo en su etapa y nunca en un proyecto ajeno.

---

### User Story 3 - El cliente entiende por qué cambió el porcentaje sin trabajo nuevo (Priority: P2)

Ayer el spec "Carrito" iba en 80%; hoy va en 66%. Debajo de su avance, el cliente lee "Se agregaron
4 tareas · 9 de diciembre de 2026". Entiende que el alcance creció, no que el equipo retrocedió.

**Why this priority**: Es la otra mitad de la regla de transparencia: el % puede bajar, y cuando baja
debe verse por qué. Igual que el aviso de fecha, informa pero no pide acción.

**Independent Test**: Con un evento `tasks_added` de 10 a 14 tareas de hace 2 días en un spec, la
vista muestra el aviso en ese spec con su fecha; con el evento de hace 31 días, no lo muestra.

**Acceptance Scenarios**:

1. **Given** un spec cuyo total de tareas pasó de 10 a 14 hace 2 días, **When** se abre la vista,
   **Then** el spec muestra "Se agregaron 4 tareas · [fecha del cambio]".
2. **Given** el mismo evento de hace más de 30 días, **When** se abre la vista, **Then** el spec no
   muestra aviso.
3. **Given** un spec que pasó de "Planeado" (0 tareas) a "En desarrollo" con 20 tareas, **When** se
   abre la vista, **Then** no hay aviso: no se generó evento (decisión T22).
4. **Given** varios aumentos del mismo spec en los últimos 30 días, **When** se abre la vista,
   **Then** el spec muestra un solo aviso con la suma y la fecha del más reciente (+2 el 2 de
   diciembre y +3 el 8 muestra "Se agregaron 5 tareas · 8 de diciembre de 2026").
5. **Given** un spec técnico con tareas agregadas, **When** se abre la vista, **Then** también muestra
   el aviso: sus tareas cuentan en el porcentaje (decisión T51), aunque su texto no se muestre.
6. **Given** un aviso con 1 tarea, **When** se abre la vista, **Then** el texto usa el singular.
7. **Given** un spec cuyo total pasó de 20 a 16 hace 3 días (el % subió de 60% a 75%), **When** se
   abre la vista, **Then** el spec muestra "Se quitaron 4 tareas · [fecha del cambio]".
8. **Given** un spec al que en los últimos 30 días se le agregaron 5 tareas y se le quitaron 2,
   **When** se abre la vista, **Then** muestra los dos avisos, primero el de agregadas, sin restarlos.

---

### User Story 4 - Quien quiere más detalle abre la lista de tareas de un spec (Priority: P3)

Una persona técnica de confianza del cliente quiere saber qué falta exactamente en "Catálogo de productos".
Debajo del avance del spec hay un control cerrado, "Ver las 20 tareas"; al abrirlo ve cada tarea en
lenguaje legible y si ya está hecha. Funciona igual con JavaScript desactivado.

**Why this priority**: Es detalle para quien lo busca. La vista ya informa sin él; por eso va cerrado
y al final de las prioridades.

**Independent Test**: Con un spec con `detalle: true` y tareas guardadas, la vista muestra el control
cerrado; al abrirlo aparece la lista completa con el estado de cada tarea. Un spec técnico y uno con
`detalle: false` del mismo proyecto no tienen control.

**Acceptance Scenarios**:

1. **Given** un spec con `detalle: true` y 20 tareas guardadas (12 hechas), **When** se abre la vista,
   **Then** el spec tiene un control cerrado que dice cuántas tareas contiene, y al abrirlo muestra las
   20 tareas en el orden de su `tasks.md`, cada una con su texto y si está hecha o pendiente.
2. **Given** el navegador sin JavaScript, **When** la persona activa el control, **Then** la lista se
   abre y se cierra igual.
3. **Given** un spec `tecnico: true`, o con `detalle: false`, **When** se abre la vista, **Then** no
   hay control ni lista de tareas, ni en la página ni en su HTML.
4. **Given** un spec que tenía `detalle: true`, del que se guardaron tareas, y cuya config ahora dice
   `detalle: false`, **When** se abre la vista, **Then** no se muestran sus tareas: manda la config
   vigente, no lo que quedó guardado.
5. **Given** un spec con `detalle: true` sin tareas (Por iniciar, En definición o Planeado), **When**
   se abre la vista, **Then** no hay control.
6. **Given** una tarea cuyo texto contiene caracteres como `<script>` o `&`, **When** se abre la
   lista, **Then** se ven como texto, nunca se interpretan como parte de la página.
7. **Given** una persona que navega con teclado o lector de pantalla, **When** llega al control,
   **Then** puede abrirlo y cerrarlo con el teclado, el lector anuncia si está abierto o cerrado, y el
   estado de cada tarea se anuncia con texto, no solo con un ícono o un color.

---

### Edge Cases

- **Etapa renombrada en `.avances.yml`**: los eventos de fecha se guardaron con el nombre anterior; la
  etapa con el nombre nuevo no muestra el aviso. Se acepta: renombrar una etapa es raro y el evento
  sigue en el historial.
- **Spec que ya no está en la config**: no se muestra (igual que en 004), ni sus avisos ni sus tareas.
- **Fecha estimada que se quitó** (`date_changed` con `to` vacío): la etapa ya no tiene fecha que
  mostrar; el aviso de ese caso se define en Requirements (FR-009).
- **Fecha que volvió a su valor original** dentro de los 30 días (de A a B y de vuelta a A): no hay
  aviso, porque la fecha que el cliente ve es la misma que veía antes.
- **Un spec que se vacía** (de 10 tareas a 0, por ejemplo al reescribir `tasks.md`): genera
  `tasks_removed` y muestra "Se quitaron 10 tareas"; el spec pasa a "Planeado" y no tiene % (004).
- **Proyecto sin config recibida**: la vista sigue mostrando solo el encabezado y el mensaje de "todavía
  no hay avance publicado" (004); no hay pendientes, avisos ni listas.
- **Proyecto terminado**: se muestran pendientes, avisos y listas igual que en uno activo; la config
  decide si hay pendientes.
- **Muchas tareas**: un spec con cientos de tareas muestra todas al abrir su lista; la página debe
  seguir siendo usable a 360 px y respondiendo en el mismo tiempo objetivo que 004 (SC-005).
- **Texto largo**: pendientes de hasta el largo que permita la config y tareas de hasta 500 caracteres
  se parten en líneas sin desplazamiento horizontal a 360 px.
- **Límite exacto de 30 días**: un evento de hace exactamente 30 días se muestra; uno de hace 30 días y
  un minuto, no (ventana de 30 × 24 horas contada desde el momento de la visita).
- **Varios eventos del mismo envío**: un `push --all` inicial genera `status_changed`, que no producen
  ningún aviso en este spec.

## Requirements *(mandatory)*

### Functional Requirements

**Pendientes del cliente**

- **FR-001**: La vista de un proyecto con config MUST mostrar, entre el encabezado y las etapas, una
  sección titulada "Lo que necesitamos de ti" con los `pendientes_cliente` de la config vigente, en su
  orden, con el texto de cada uno (`que`), su antigüedad y la fecha `desde` como fecha de calendario
  (mismo formato que la fecha estimada, sin conversión de zona).
- **FR-002**: La antigüedad MUST calcularse en días de calendario de la hora del centro de México
  (`America/Mexico_City`) entre la fecha `desde` y el día de la visita, y mostrarse en texto ("desde
  hace N días", con singular para 1 y un texto propio para 0). Un `desde` futuro MUST mostrarse como 0.
- **FR-003**: Si la config no tiene pendientes, la sección MUST no aparecer (ni título ni mensaje).

**Fecha ajustada**

- **FR-004**: Junto a la fecha estimada de una etapa, la vista MUST mostrar "Fecha ajustada · antes X"
  si hay al menos un evento `date_changed` de esa etapa (por nombre) en los últimos 30 días y la fecha
  X es distinta de la fecha estimada vigente.
- **FR-005**: X MUST ser la fecha que la etapa tenía antes del primer cambio dentro de la ventana de
  30 días (el `from` del evento más antiguo de la ventana), mostrada como fecha de calendario con el
  mismo formato que la fecha estimada (decisión T52). Si X coincide con la fecha vigente, MUST no haber
  aviso.
- **FR-006**: Una etapa MUST mostrar a lo más un aviso de fecha.

**Tareas agregadas y quitadas**

- **FR-007**: Un spec MUST mostrar "Se agregaron N tareas · fecha" si tiene eventos `tasks_added` en los
  últimos 30 días; N es la suma de lo agregado por esos eventos (`to − from` de cada uno) y la fecha es
  la del evento más reciente, como fecha de calendario en `America/Mexico_City`.
- **FR-008**: Un spec MUST mostrar a lo más un aviso de tareas agregadas. Los specs técnicos también lo
  muestran.
- **FR-008a**: Un spec MUST mostrar "Se quitaron N tareas · fecha" si tiene eventos `tasks_removed` en
  los últimos 30 días, con las mismas reglas de FR-007 y FR-008 (N = suma de `from − to`; fecha del más
  reciente). Si tiene de los dos tipos, MUST mostrar ambos avisos, primero el de agregadas; nunca se
  restan entre sí.

**Fecha retirada**

- **FR-009**: Si la fecha estimada de una etapa se quitó dentro de los últimos 30 días y la etapa
  sigue sin fecha, la vista MUST mostrar en su lugar "Sin fecha estimada · antes X", con X según FR-005.

**Lista de tareas**

- **FR-010**: Cada spec con `detalle: true` en la config vigente (los técnicos siempre tienen
  `detalle: false`) y con tareas guardadas MUST tener un control cerrado por defecto que indique cuántas
  tareas contiene y que, al abrirse, muestre todas sus tareas en el orden recibido, cada una con su
  texto y su estado (hecha o pendiente) expresado en texto accesible.
- **FR-011**: El control MUST abrirse y cerrarse sin JavaScript, con teclado, y anunciar su estado a
  tecnologías de asistencia.
- **FR-012**: Los specs con `tecnico: true` o `detalle: false` en la config vigente MUST no incluir
  ninguna tarea en la respuesta, aunque haya tareas guardadas de un envío anterior.
- **FR-013**: El texto de las tareas y de los pendientes MUST mostrarse siempre como texto (escapado),
  nunca interpretado como marcado.
- **FR-014**: La lista MUST no mostrar las fases de `tasks.md` (siguen guardándose, pero están en el
  idioma y la jerga del desarrollador).

**Generales**

- **FR-015**: Los eventos y tareas que se leen MUST filtrarse por el proyecto ya autorizado por
  `requireProjectMember`; un proyecto ajeno o inexistente sigue respondiendo el mismo 404 de 002.
- **FR-016**: La ventana de 30 días MUST contarse hacia atrás desde el momento de la visita, sobre la
  hora en que el portal recibió cada evento; los avisos MUST desaparecer solos al salir de la ventana,
  sin ningún proceso de limpieza.
- **FR-017**: Los eventos `status_changed` MUST no producir avisos en este spec.
- **FR-018**: Todos los textos nuevos MUST venir del sistema de traducciones, y los números y fechas
  del módulo de formato del portal (`es-MX`, decisión T55).
- **FR-019**: La vista MUST seguir cumpliendo lo de 004: sin estilos en línea (CSP), `Cache-Control:
  private, no-store`, legible sin JavaScript, responsive desde 360 px sin desplazamiento horizontal.
- **FR-020**: La lectura de los datos nuevos MUST seguir siendo un solo viaje a la base por visita,
  junto con las consultas de 004.
- **FR-021**: Este spec MUST no cambiar el payload, `.avances.yml`, el esquema de base de datos ni
  `/api/ingest`.
- **FR-022**: El workflow de CI del repo MUST correr la prueba de navegador de la vista del proyecto
  (incluidos los elementos nuevos, con y sin JavaScript, a 360 px y 1280 px) en cada PR y push a `main`,
  sin secretos de producción; un fallo MUST poner el CI en rojo. La medición de accesibilidad sigue
  siendo local (decisión T74).

### Key Entities

- **Pendiente del cliente**: algo que el proyecto espera del cliente. Atributos: texto (`que`) y
  fecha desde la que se espera (`desde`). Vive en la config vigente del proyecto.
- **Aviso de fecha ajustada**: derivado de los eventos `date_changed` de una etapa en la ventana de 30
  días: fecha anterior (X) y, si aplica, que la fecha se retiró.
- **Aviso de tareas agregadas o quitadas**: derivado de los eventos `tasks_added` o `tasks_removed`
  de un spec en la ventana: total agregado o quitado (N) y fecha del más reciente; uno por tipo.
- **Tarea visible**: texto ya limpio y si está hecha, del estado vigente de un spec con detalle.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Con datos de prueba que incluyen pendientes, un cambio de fecha y tareas agregadas
  recientes, una persona que no conoce el proyecto puede decir en menos de 30 segundos qué espera el
  proyecto del cliente, qué etapa cambió de fecha y por qué cambió el porcentaje de un spec.
- **SC-002**: Los avisos de un evento de hace 29 días se muestran y los de uno de hace 31 días no, en
  el 100% de los casos de prueba.
- **SC-003**: En el 100% de los casos de prueba, ningún spec técnico o con `detalle: false` expone el
  texto de una tarea en la página.
- **SC-004**: La medición de accesibilidad de la vista con todos los elementos nuevos (pendientes,
  avisos y listas cerradas) da 95 o más en teléfono y en escritorio; con una lista abierta, la prueba de
  navegador comprueba que se abre con teclado, que se anuncia como abierta y que el estado de cada
  tarea está en texto.
- **SC-005**: Un proyecto de 15 etapas y 80 specs, con avisos y listas de hasta 100 tareas por spec,
  responde en menos de 1 segundo en local, igual que el objetivo de 004.
- **SC-006**: A 360 px de ancho, ningún elemento nuevo provoca desplazamiento horizontal.
- **SC-007**: Un PR que rompe la vista del proyecto (por ejemplo, que deja de mostrar un aviso o la
  lista) termina con el CI en rojo, sin que nadie corra pruebas a mano.

## Assumptions

- La ventana de 30 días es fija (no configurable) y se cuenta como 30 × 24 horas desde la visita.
- Los eventos se identifican por el nombre de la etapa y el id del spec tal como están hoy en la config;
  si se renombra una etapa, sus avisos anteriores no se muestran (caso aceptado).
- El orden de las tareas es el de `tasks.md` (el que se recibió); no se agrupan ni se reordenan.
- No se pone tope al número de tareas que muestra la lista: la transparencia pide mostrarlas todas, y
  los specs reales tienen decenas, no miles. El plan mide el caso grande.
- La medición de accesibilidad sigue corriendo solo en local; la prueba de navegador pasa al CI
  (decisión T74).
- No se agregan avisos por correo ni historial visible: son posteriores a la v1.1.
- Los textos exactos de los avisos y de la sección de pendientes viven en el sistema de traducciones y
  se pueden ajustar sin tocar código.
