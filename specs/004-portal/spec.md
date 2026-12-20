# Feature Specification: Vista del avance para el cliente (v1 básica)

**Feature Branch**: `004-portal`

**Created**: 2026-12-09

**Status**: Draft

**Input**: Descripción del orquestador: "004-portal (v1 básica) según `docs/plan/specs-v1.md` y §10
de la especificación técnica: la vista `/p/[slug]` con encabezado (nombre, cliente, estado, %,
conteo, última actualización), etapas con fecha estimada, % y conteo, y sus specs con estado, %,
conteo y etiqueta 'Técnico'. 'Sin tareas planeadas todavía' donde no hay tareas contables. Estado
vacío para proyectos sin datos. Proyecto terminado. Responsive y accesible. Se construye sobre la
vista mínima que dejó 002 (`requireProjectMember`)."

**Etapa en `.avances.yml`**: Portal. **Nivel de implementación**: Medio-alto (Sonnet 5.5 · `high`):
UI con muchas reglas de presentación. **Depende de**: 002-acceso y 003-ingesta (integrados y
desplegados). **En paralelo con**: 005-admin. **Bloquea**: 006-detalle-cliente (v1.1).

## Contexto

Con 002 el cliente ya puede entrar al portal, y con 003 los repositorios de los proyectos ya mandan
su avance. Pero la página del proyecto todavía dice "Muy pronto verás aquí el avance completo". Este
spec es la razón de ser del portal: la pantalla donde un cliente no técnico ve, sin ayuda, en qué va
su proyecto, por etapas y por specs, con un porcentaje que es verdad aunque baje.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §3.3 (estado de un spec y su
etiqueta), §3.4 (cálculo del porcentaje), §10 (interfaz) y §11 (aislamiento). Reglas de producto 1
(transparencia), 2 (nada se esconde), 4 (aislamiento) y 6 (sin indexación) de `AGENTS.md`;
principios I, II, IV, V y VI de la constitución. Decisiones de producto P1 a P5, P12 y P13 de
`docs/contexto/decisiones.md`.

Lo que llega en la v1.1 (spec 006) queda fuera: pendientes del cliente, "Fecha ajustada · antes X",
avisos "Se agregaron N tareas" y el desplegable con la lista de tareas. Los datos de esas pantallas ya
se reciben y se guardan desde 003; este spec no los muestra.

## Clarifications

### Session 2026-12-09

- Q: ¿Las pruebas de navegador (Playwright) y la medición de accesibilidad (Lighthouse) corren solo
  en local o también en CI en cada PR? → A: Solo en local: un comando para Playwright y otro para
  Lighthouse, con un solo navegador a la vez; los resultados se anotan en el handoff y el workflow de
  CI no cambia. Se reconsidera en 006. Registrado como decisión T50.
- Q: ¿Qué nota fija acompaña a la etiqueta "Técnico"? → A: "Parte técnica del proyecto: no cambia lo
  que ves, pero lo hace posible. Sus tareas cuentan en el porcentaje." (texto en el sistema de
  traducciones, igual para todos los specs técnicos). Registrado como decisión T51.
- Q: ¿Cómo se muestra la fecha de la última actualización? → A: Fecha y hora absolutas en la hora del
  centro de México (`America/Mexico_City`), por ejemplo "9 de diciembre de 2026, 14:05"; nunca
  relativa. La fecha de cierre de un proyecto terminado usa la misma zona (solo la fecha). Registrado
  como decisión T52.
- Q: ¿Además del texto "60% · 12 de 20 tareas", la vista muestra barras de progreso? → A: Sí, en el
  proyecto, en cada etapa y en cada spec con tareas. La barra es decorativa (el texto con el conteo
  siempre está y es lo que anuncia un lector de pantalla) y tiene contraste suficiente con el fondo.
  Specs y etapas sin tareas contables no llevan barra. Registrado como decisión T53.
- Q: ¿Junto al título de cada spec se muestra su identificador interno? → A: Sí: el título en primer
  plano y, debajo, el id (por ejemplo `003-carrito`) como texto secundario pequeño, con contraste AA.
  Registrado como decisión T54.
- Aclaración del orquestador (hallazgo de `/speckit-plan`, research R1): el formato de fechas y
  números del sistema de traducciones con español genérico da "10.000" y "… a las 14:05". Para
  cumplir T52 y leerse como en México, los números y las fechas se formatean con la región `es-MX`
  ("10,000", "9 de diciembre de 2026, 14:05", hora de 24 h). Registrado como decisión T55.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El cliente ve de un vistazo cuánto lleva su proyecto (Priority: P1)

Una persona invitada entra al portal y llega a la página de su proyecto. Arriba ve el nombre del
proyecto, de qué cliente es, si está activo o terminado, el porcentaje de avance con su conteo de
tareas ("60% · 12 de 20 tareas") y cuándo se actualizó por última vez.

**Why this priority**: es la pregunta que el portal existe para contestar ("¿en qué va mi
proyecto?"). Sin el encabezado no hay nada que mostrar; con él solo, el portal ya da valor.

**Independent Test**: con el seed local y un envío de ejemplo, entrar como el miembro del proyecto y
comprobar que el encabezado muestra nombre, cliente, estado, porcentaje, conteo y fecha de
actualización, con los números que da el cálculo del contrato.

**Acceptance Scenarios**:

1. **Given** un proyecto activo con 20 tareas contables y 12 hechas, **When** su miembro abre la
   página del proyecto, **Then** ve el nombre del proyecto, "Cliente: …", la etiqueta "Activo",
   "60% · 12 de 20 tareas" y la fecha de la última actualización.
2. **Given** un proyecto con 3 tareas contables y 2 hechas, **When** se abre la página, **Then** el
   porcentaje es 66% (redondeo hacia abajo), nunca 67%.
3. **Given** un proyecto con 200 tareas contables y 199 hechas, **When** se abre la página, **Then**
   se muestra 99%, nunca 100%.
4. **Given** un proyecto cuyo alcance creció (de 12 de 20 a 12 de 24), **When** se abre la página,
   **Then** el porcentaje baja a 50% y el conteo lo explica ("50% · 12 de 24 tareas").
5. **Given** un proyecto con configuración recibida pero sin ninguna tarea contable (todos sus specs
   en definición, planeados o por iniciar), **When** se abre la página, **Then** en lugar del
   porcentaje y el conteo aparece "Sin tareas planeadas todavía".
6. **Given** una persona sin sesión, **When** abre la página de un proyecto, **Then** llega a la
   pantalla de entrada y, después de entrar, vuelve a esa página (comportamiento de 002 que este
   spec conserva).

---

### User Story 2 - El cliente recorre las etapas y sus specs (Priority: P1)

Debajo del encabezado, la persona ve las etapas del proyecto en el orden en que el desarrollador las
definió. Cada etapa muestra su nombre, su fecha estimada (si tiene), su porcentaje y conteo, y cuántos
specs están todavía en definición o por iniciar. Dentro de cada etapa ve sus specs: el título en
lenguaje de negocio, el estado ("Por iniciar", "En definición", "Planeado", "En desarrollo",
"Terminado"), el porcentaje y conteo cuando el spec tiene tareas, y la etiqueta "Técnico" con su nota
fija cuando el spec es técnico.

**Why this priority**: el porcentaje global dice "cuánto"; las etapas y los specs dicen "qué" y
"cuándo". Es el desglose que un cliente necesita para entender un retraso o para preguntar por una
parte concreta.

**Independent Test**: con una configuración de ejemplo de 3 etapas y specs en los cinco estados (uno
técnico), comprobar que cada etapa y cada spec aparecen en el orden de la configuración con el estado,
los números y las etiquetas que dicta el contrato.

**Acceptance Scenarios**:

1. **Given** una configuración con las etapas "Base", "Catálogo" y "Pagos" en ese orden, **When** se
   abre la página, **Then** las etapas aparecen en ese mismo orden y, dentro de cada una, sus specs en
   el orden de la configuración.
2. **Given** una etapa con fecha estimada 2026-12-20, **When** se abre la página, **Then** se muestra
   esa fecha en español ("20 de diciembre de 2026") sin correrse un día por zona horaria; una etapa
   sin fecha estimada no muestra fecha ni un texto de relleno engañoso.
3. **Given** una etapa con dos specs en desarrollo (5 de 10 y 3 de 10) y uno en definición, **When**
   se abre la página, **Then** la etapa muestra "40% · 8 de 20 tareas" y la nota "1 spec en definición
   o por iniciar" (en plural cuando son varios; sin nota cuando son cero).
4. **Given** una etapa cuyos specs están todos sin tareas, **When** se abre la página, **Then** la
   etapa muestra "Sin tareas planeadas todavía" en lugar de porcentaje y conteo.
5. **Given** un spec en desarrollo con 12 de 20 tareas, **When** se abre la página, **Then** el spec
   muestra el estado "En desarrollo" con "60% · 12 de 20 tareas".
6. **Given** un spec con todas sus tareas hechas (20 de 20), **When** se abre la página, **Then**
   muestra "Terminado" y "100% · 20 de 20 tareas".
7. **Given** specs en los estados "Por iniciar" (nunca recibido), "En definición" y "Planeado",
   **When** se abre la página, **Then** cada uno muestra su etiqueta de estado y ningún porcentaje ni
   conteo (no tienen tareas contables).
8. **Given** un spec marcado como técnico en la configuración, **When** se abre la página, **Then**
   aparece con su título, estado, porcentaje y conteo como cualquier otro, más la etiqueta "Técnico" y
   su nota fija; nunca se agrupa, se oculta ni se resta del porcentaje.
9. **Given** un spec técnico en desarrollo con 3 de 4 tareas, **When** se calcula su etapa y el
   proyecto, **Then** esas 4 tareas cuentan en los dos totales.
10. **Given** un spec con id `003-carrito` y título "Carrito de compras", **When** se abre la página,
    **Then** se ve el título y, debajo, `003-carrito` como texto secundario (T54).
11. **Given** el proyecto, una etapa y un spec con tareas contables, **When** se abre la página,
    **Then** cada uno lleva una barra de progreso además de su texto; un spec o una etapa sin tareas
    contables no lleva barra (T53).

---

### User Story 3 - El proyecto sin datos y el proyecto terminado se explican solos (Priority: P2)

Un proyecto recién dado de alta todavía no ha recibido nada de su repositorio: la página lo dice con
un mensaje claro en lugar de mostrar ceros o una pantalla vacía. Un proyecto terminado sigue visible,
marcado como "Terminado" con su fecha de cierre, con las mismas etapas y specs, para que el cliente
conserve el registro de lo entregado.

**Why this priority**: los dos casos ocurren desde el primer día (el portal se pone en línea antes de
que el repo del cliente mande su primer avance), pero no bloquean el caso principal.

**Independent Test**: abrir la página de un proyecto sin configuración recibida y la de un proyecto
con estado terminado, y comprobar los textos de cada caso.

**Acceptance Scenarios**:

1. **Given** un proyecto dado de alta que nunca ha recibido avance, **When** su miembro abre la
   página, **Then** ve el nombre del proyecto, el cliente, su estado y un mensaje que explica que
   todavía no hay avance publicado y que aparecerá en cuanto el equipo lo envíe; no ve "0%", ni
   etapas vacías, ni fecha de actualización.
2. **Given** un proyecto terminado el 2026-12-20, **When** su miembro abre la página, **Then** ve
   "Terminado · 20 de diciembre de 2026" en lugar de "Activo", y debajo el mismo desglose de etapas y
   specs con sus números finales.
3. **Given** un proyecto terminado sin fecha de cierre registrada, **When** se abre la página,
   **Then** ve "Terminado" sin fecha y sin un texto de error.
4. **Given** un proyecto cuya configuración guardada ya no es válida, **When** se abre la página,
   **Then** se muestra el mismo estado vacío del escenario 1 (el portal la trata como ausente, igual
   que la ingesta), no un error.

---

### User Story 4 - La vista se lee bien en un teléfono y con tecnologías de asistencia (Priority: P2)

El cliente suele abrir el enlace desde el teléfono. La página se lee sin desplazamiento horizontal
desde 360 px de ancho, se recorre con teclado, tiene una estructura de títulos que un lector de
pantalla puede navegar (proyecto → etapas → specs), contraste suficiente y no depende de JavaScript
para mostrar nada.

**Why this priority**: es un requisito de aceptación del plan (Playwright en 360 y 1280 px, Lighthouse
de accesibilidad ≥ 95) y un principio de la constitución (V), pero se verifica sobre lo que construyen
las historias 1 a 3.

**Independent Test**: prueba automática de navegador que entra con código (correo simulado) y revisa
la vista en 360 px y 1280 px, más una medición de accesibilidad de la página del proyecto.

**Acceptance Scenarios**:

1. **Given** un navegador de 360 px de ancho, **When** se abre la página del proyecto con datos de
   ejemplo, **Then** todo el contenido (encabezado, etapas, specs, etiquetas y números) es visible sin
   desplazamiento horizontal y ningún texto queda cortado o encimado.
2. **Given** un navegador de 1280 px, **When** se abre la misma página, **Then** se muestran los mismos
   elementos con un ancho de lectura cómodo.
3. **Given** JavaScript desactivado, **When** se abre la página, **Then** se ve exactamente el mismo
   contenido.
4. **Given** la página del proyecto con datos de ejemplo, **When** se mide su accesibilidad con
   Lighthouse, **Then** la puntuación es 95 o más.
5. **Given** un lector de pantalla, **When** recorre la página, **Then** encuentra un título principal
   con el nombre del proyecto, un título por etapa y uno por spec, y los porcentajes se anuncian con
   su conteo (no solo como una barra de color).
6. **Given** la prueba automática de navegador, **When** corre, **Then** entra con un código leído del
   correo simulado, llega a la página del proyecto y comprueba sus elementos en 360 px y 1280 px.

---

### Edge Cases

- **Spec en la configuración sin estado recibido**: se muestra "Por iniciar" y cuenta en "N specs en
  definición o por iniciar" de su etapa (contrato §3.3 y §3.4).
- **Estado guardado de un spec que ya no está en la configuración** (se quitó de `.avances.yml`): no
  se muestra; la vista se arma desde la configuración vigente.
- **Spec técnico con `detalle`**: los técnicos nunca muestran lista de tareas; en la v1 ningún spec la
  muestra (llega en 006).
- **Etapa con fecha estimada ya pasada y trabajo pendiente**: se muestra la fecha tal cual, sin
  maquillarla ni ocultarla; los avisos de fecha ajustada llegan en 006.
- **Títulos muy largos** (nombre de proyecto, etapa o título de spec de más de 100 caracteres): se
  parten en varias líneas sin desbordar a 360 px.
- **Muchas etapas y specs** (por ejemplo, 15 etapas y 80 specs): la página sigue cargando en una sola
  petición, sin paginación, y se lee de arriba abajo.
- **Proyecto con un spec de 10 000 tareas**: el conteo se muestra completo ("12 de 10 000 tareas" con
  separador de miles en español).
- **Persona con varios proyectos**: desde la página de un proyecto puede volver a la lista de sus
  proyectos; quien tiene uno solo no ve un enlace que la regrese a la misma página.
- **Administrador**: ve la misma vista que el cliente (P12) en cualquier proyecto, sea o no miembro.
- **Proyecto ajeno, inexistente o con dirección inválida**: el mismo 404 de 002, sin el nombre del
  proyecto ni la dirección pedida.
- **La base de datos no responde**: la página de error genérica de 002 (sin detalles técnicos).
- **Se recibe un avance mientras la persona mira la página**: al recargar ve el estado nuevo; la
  página no guarda versiones viejas en cachés intermedias.

## Requirements *(mandatory)*

### Functional Requirements

**Acceso y datos**

- **FR-001**: La página del proyecto MUST seguir exigiendo sesión y membresía (o ser administrador)
  antes de leer cualquier dato del proyecto, con el mismo 404 para proyectos ajenos, inexistentes o
  con dirección inválida (002, regla de producto 4).
- **FR-002**: La vista MUST armarse desde la configuración vigente del proyecto (la última
  `.avances.yml` recibida) y el estado vigente de cada spec; los specs de la configuración sin estado
  recibido cuentan como "Por iniciar".
- **FR-003**: Todo porcentaje (spec, etapa y proyecto) MUST calcularse con la lógica de dominio común
  del proyecto (contrato §3.4), sin duplicarla en la página (principio VI): solo cuentan las tareas de
  specs en desarrollo o terminados, incluidos los técnicos; redondeo hacia abajo.
- **FR-004**: La vista MUST reflejar el estado guardado en el momento de la petición: recargar después
  de un envío nuevo muestra los números nuevos, y la respuesta no se guarda en cachés compartidas.

**Encabezado del proyecto**

- **FR-005**: El encabezado MUST mostrar el nombre del proyecto, el nombre del cliente, el estado
  ("Activo", o "Terminado" con la fecha de cierre si existe), el porcentaje y conteo del proyecto
  ("60% · 12 de 20 tareas") y la fecha de la última actualización.
- **FR-006**: La fecha de la última actualización MUST ser el momento en que el portal recibió el
  envío más reciente del proyecto (configuración o estado de algún spec), mostrada en español como
  fecha y hora absolutas en la hora del centro de México, por ejemplo "9 de diciembre de 2026, 14:05"
  (T52). La fecha de cierre de un proyecto terminado se muestra en la misma zona, solo la fecha.
- **FR-007**: Cuando el proyecto no tiene tareas contables, el encabezado MUST mostrar "Sin tareas
  planeadas todavía" en lugar del porcentaje y el conteo.

**Etapas**

- **FR-008**: Las etapas MUST mostrarse en el orden de la configuración, cada una con su nombre, su
  fecha estimada (si la tiene), su porcentaje y conteo (o "Sin tareas planeadas todavía") y, si hay
  specs en definición, planeados o por iniciar, la nota "N specs en definición o por iniciar" con el
  plural correcto.
- **FR-009**: Las fechas estimadas MUST mostrarse en español como fecha de calendario, sin
  conversiones de zona horaria que las corran de día.

**Specs**

- **FR-010**: Dentro de cada etapa, los specs MUST mostrarse en el orden de la configuración, cada uno
  con su título, su id como texto secundario debajo del título (T54), su etiqueta de estado (§3.3: "Por iniciar", "En definición", "Planeado", "En
  desarrollo", "Terminado") y, si tiene tareas, su porcentaje y conteo.
- **FR-011**: Los specs técnicos MUST mostrarse igual que los demás más la etiqueta "Técnico" y la
  nota fija "Parte técnica del proyecto: no cambia lo que ves, pero lo hace posible. Sus tareas
  cuentan en el porcentaje." (T51); nunca se agrupan, se ocultan ni se excluyen del cálculo (regla de
  producto 2, P5).
- **FR-012**: La vista MUST NOT mostrar la lista de tareas, los pendientes del cliente, avisos de
  tareas agregadas ni "Fecha ajustada" (v1.1, spec 006).
- **FR-013**: Junto a cada porcentaje MUST mostrarse siempre su conteo. El proyecto, cada etapa y cada
  spec con tareas contables MUST llevar además una barra de progreso (T53): decorativa para los
  lectores de pantalla (el texto con el conteo ya lo dice todo), con contraste no textual de al menos
  3:1 contra el fondo y nunca en lugar del conteo. Donde no hay tareas contables no hay barra.

**Estados especiales**

- **FR-014**: Un proyecto sin configuración recibida (o con una configuración guardada que ya no es
  válida) MUST mostrar su encabezado básico (nombre, cliente, estado) y un mensaje que explica que aún
  no hay avance publicado; sin porcentajes, etapas ni fecha de actualización.
- **FR-015**: Un proyecto terminado MUST seguir visible con todo su desglose y marcado como
  "Terminado" con su fecha de cierre (P13).

**Navegación**

- **FR-016**: La página MUST conservar el botón "Cerrar sesión" y el nombre del portal, y ofrecer un
  enlace a la lista de proyectos solo a quien tiene acceso a más de un proyecto.

**Presentación**

- **FR-017**: Todo texto visible (etiquetas, notas, mensajes, formatos de número y fecha) MUST venir
  del sistema de traducciones; ningún texto fijo en los componentes.
- **FR-018**: La página MUST leerse completa sin JavaScript, ser usable desde 360 px de ancho sin
  desplazamiento horizontal, navegable con teclado, con contraste AA y una estructura de títulos
  proyecto → etapa → spec.
- **FR-019**: La página MUST conservar las cabeceras de seguridad, `noindex` y la política de
  contenido del portal (§11) y el título de pestaña "Proyecto · Avances · Astel".

**Verificación**

- **FR-020**: MUST existir una prueba automática de navegador que entre con código leído del correo
  simulado y revise la vista del proyecto con datos de ejemplo en 360 px y 1280 px. Corre en local con
  un comando propio y un solo navegador a la vez; no forma parte de `pnpm test` ni del CI (T50).
- **FR-021**: MUST medirse la accesibilidad de la vista del proyecto con Lighthouse, con un comando
  local, y registrarse el resultado (≥ 95) en el handoff (T50).
- **FR-022**: MUST existir datos de ejemplo locales (seed más un envío de ejemplo) con los que la
  vista muestre todos los elementos de esta v1: etapas con y sin fecha, specs en los cinco estados,
  un spec técnico y una etapa sin tareas contables.

### Key Entities

- **Proyecto**: nombre, cliente, estado (activo o terminado), fecha de cierre, configuración vigente
  y momento en que se recibió. Ya existe (001, 003).
- **Configuración vigente** (`.avances.yml` recibida): etapas ordenadas con nombre y fecha estimada
  opcional; cada etapa con sus specs ordenados (id, título, técnico). Define qué se muestra y en qué
  orden.
- **Estado vigente de un spec**: estado, total de tareas y tareas hechas, y cuándo se recibió. Lo
  escribe la ingesta (003); esta vista solo lo lee.
- **Avance calculado**: porcentaje, conteo y número de specs pendientes, por spec, etapa y proyecto.
  No se guarda: se calcula en cada petición con la lógica común.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Con el seed y el envío de ejemplo, la página del proyecto muestra el 100% de los
  elementos de la v1 básica de §10 (encabezado completo, etapas con y sin fecha, specs en los cinco
  estados, etiqueta "Técnico" con su nota, "Sin tareas planeadas todavía" y la nota de specs
  pendientes).
- **SC-002**: En el 100% de los casos de prueba de porcentaje (redondeo, 99%, alcance que crece,
  técnicos, specs sin tareas), los números de la página coinciden con la lógica común del proyecto.
- **SC-003**: La prueba de navegador pasa en 360 px y 1280 px: login con código y vista completa, sin
  desplazamiento horizontal.
- **SC-004**: La accesibilidad medida con Lighthouse en la vista del proyecto es 95 o más.
- **SC-005**: Cero textos visibles fuera del sistema de traducciones en las páginas que toca este
  spec.
- **SC-006**: Una persona que no conoce el proyecto puede decir, en menos de 30 segundos y sin ayuda,
  qué porcentaje lleva, qué etapa va más atrasada y cuándo se actualizó por última vez (revisión del
  dueño con el proyecto de ejemplo).
- **SC-007**: La página del proyecto con 15 etapas y 80 specs responde en menos de 1 segundo en
  local y no hace más consultas a la base por tener más specs (el número de consultas no crece con el
  tamaño del proyecto).

## Assumptions

- El estado del proyecto que se muestra es el de la tabla de proyectos (lo escriben la configuración
  y el comando de admin, T41), no el `estado` de la configuración.
- Las fechas que dependen de un instante (última actualización, fecha de cierre) se muestran en la
  hora del centro de México, donde están Astel y sus clientes (T52); las fechas estimadas son fechas
  de calendario y se muestran tal cual.
- El identificador del spec (por ejemplo, `003-carrito`) se muestra como dato secundario (T54): ya
  llega al portal en la configuración y no es código del cliente.
- La prueba de navegador y la medición de Lighthouse corren solo en local, con un solo navegador a la
  vez (la máquina tiene 14 GB de RAM); el CI no cambia (T50).
- No hay cambios al esquema de base de datos, al payload de ingesta ni a `.avances.yml`: todo lo que
  la vista necesita ya se guarda desde 003.
- El estilo es sobrio y accesible con las clases de utilidad que ya usa el portal; no se aplica un
  sistema de diseño nuevo salvo que el dueño lo pida.
- `/` (lista de proyectos) y `/login` no cambian salvo lo necesario para la prueba de navegador.
