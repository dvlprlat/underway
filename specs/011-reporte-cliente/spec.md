# Feature Specification: El portal se lee como un reporte de avance

**Feature Branch**: `011-reporte-cliente`

**Created**: 2026-12-19

**Status**: Draft

**Input**: El dueño ve el portal mal diseñado y poco intuitivo. Debe verse y leerse como un reporte de
avance con la identidad de Astel: vista del cliente, entrada (`/login`), portada con la lista de
proyectos, página de error, correos y la base visual común. La administración se rediseña en 012.

**Maquetas**: [`maquetas/`](maquetas/README.md). Las `cliente-d*` las aprobó el dueño el 2026-12-19; las
demás (entrada, portada, error, gráfica y correos) se hicieron en este spec para su aprobación.

## Vocabulario

| Palabra | Qué es |
|---|---|
| **Parte** | Lo que el repo llama *spec*. Al cliente siempre se le dice "parte" |
| **Por empezar** | Parte sin tareas que cuenten: "Por iniciar", "En definición" o "Planeado" |
| **En marcha** | Etapa con al menos una parte en desarrollo, o con partes terminadas y otras por empezar |
| **Proyecto largo** | Más de 12 partes |
| **Semana** | De lunes a domingo, en la hora del centro de México. Se nombra por su lunes |
| **Alcance** | Total de tareas que cuentan para el porcentaje |

## Clarifications

### Session 2026-12-19

- Q: Si la fecha estimada de una etapa ya pasó y sigue sin terminar, ¿qué se lee en "Próxima fecha"? → A: La
  misma fecha, marcada como pasada: "Base del sitio, 5 de diciembre (ya pasó)", sin color de alarma.
- Q: ¿"Imprimir completo" incluye la lista de tareas de cada parte? → A: No: etapas y partes con estado,
  conteo y porcentaje, más el historial.
- Q: ¿La portada muestra el avance de cada proyecto? → A: Sí: barra, conteo, partes por empezar y porcentaje.
- Q: ¿Qué pasa con el logo y el nombre de Astel en el repo público? → A: El repo lleva una marca neutra
  (Underway) y la de Astel se agrega aparte, sin quedar en el repo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Saber en segundos cómo va mi proyecto (Priority: P1)

El cliente entra y, sin bajar por la página, ve el porcentaje, cuántas partes están terminadas, en
desarrollo y por empezar, la próxima fecha, qué cambió en los últimos 7 días, qué se espera de él y en
qué se está trabajando. El encabezado con el porcentaje sigue a la vista si baja.

**Why this priority**: es la razón del spec: el reporte que el cliente abre cada semana.

**Independent Test**: abrir el proyecto de ejemplo corto y el largo en escritorio y en un teléfono de
360 px, y comparar con las maquetas `cliente-d.html` y `cliente-d-largo.html`.

**Acceptance Scenarios**:

1. **Given** un proyecto con avance, **When** el cliente lo abre, **Then** ve la pestaña Resumen con los
   elementos de FR-010 a FR-016 y las pestañas Etapas e Historial.
2. **Given** cualquier pestaña, **When** baja hasta el final en escritorio o celular, **Then** el nombre,
   el porcentaje, la barra, el conteo y las pestañas siguen visibles.
3. **Given** un proyecto de 9 etapas y 33 partes, **When** abre el Resumen en una pantalla de 1280 × 900,
   **Then** todo cabe en alrededor de una pantalla.
4. **Given** más de 5 pendientes u 8 partes en desarrollo, **When** ve el Resumen, **Then** aparecen 5 y
   un "Ver todos" que lleva a la lista completa.

### User Story 2 - Revisar las etapas sin perderme (Priority: P1)

El cliente abre Etapas y ve todas. En un proyecto largo solo están abiertas las que están en marcha; las
demás ocupan un renglón y se abren con un clic. Dentro de cada una ve sus partes y, si hay detalle, sus
tareas.

**Why this priority**: es el contenido de fondo del reporte, y el que hoy obliga a bajar mucho.

**Independent Test**: abrir Etapas en los dos proyectos de ejemplo, con ratón, con teclado y sin
JavaScript.

**Acceptance Scenarios**:

1. **Given** un proyecto largo, **When** abre Etapas, **Then** solo las etapas en marcha están abiertas.
2. **Given** un proyecto corto, **When** abre Etapas, **Then** todas están abiertas.
3. **Given** una parte técnica o con el detalle oculto, **When** la ve, **Then** muestra su avance (y la
   etiqueta "Técnico" si lo es) y ninguna tarea, ni en pantalla ni en el código de la página.

### User Story 3 - Entender cómo ha avanzado y por qué bajó (Priority: P2)

El cliente abre Historial y ve el porcentaje semana a semana, con la causa de cada bajada, y los cambios
de cada semana en frases cortas.

**Why this priority**: sostiene la confianza cuando el porcentaje baja. El Resumen ya da valor sin esto.

**Independent Test**: con un proyecto de ejemplo de 13 semanas con dos bajadas, comprobar los números, las
causas y los cambios; repetir con uno que recibió su primer avance hoy.

**Acceptance Scenarios**:

1. **Given** una semana en la que empezó una etapa con 66 tareas y el porcentaje pasó de 100% a 71%,
   **When** ve el Historial, **Then** la gráfica marca esa semana y debajo se lee la causa.
2. **Given** un proyecto cuyo primer avance llegó esta semana, **When** abre Historial, **Then** lee desde
   cuándo hay registro, sin gráfica ni semanas inventadas.
3. **Given** que el repo se volvió a leer completo tres veces sin cambios, **When** ve el Historial,
   **Then** no aparece ningún cambio nuevo.
4. **Given** un lector de pantalla, **When** llega a la gráfica, **Then** oye un resumen y puede abrir la
   misma información en una tabla.

### User Story 4 - Imprimir o guardar el reporte (Priority: P2)

El cliente elige "Imprimir completo" y obtiene un solo documento con resumen, todas las etapas abiertas e
historial, para su junta o su archivo.

**Why this priority**: pedido del dueño; convierte el portal en un documento que se puede compartir.

**Independent Test**: abrir "Imprimir completo" del proyecto largo y guardar como PDF en carta y A4.

**Acceptance Scenarios**:

1. **Given** un proyecto largo, **When** elige "Imprimir completo", **Then** ve las 33 partes sin tener que
   abrir nada.
2. **Given** esa página, **When** la guarda como PDF, **Then** no salen menús ni botones, ninguna fila
   queda partida entre dos hojas y los colores de estado se distinguen también en blanco y negro.

### User Story 5 - Reconocer a Astel desde el correo hasta el reporte (Priority: P2)

La persona recibe el correo, entra con su código, elige su proyecto y, si se equivoca de dirección, ve un
mensaje claro. Todo con la misma identidad, sobria.

**Why this priority**: es la primera impresión; hoy son pantallas genéricas.

**Independent Test**: recorrer invitación, entrada, portada con varios proyectos y una dirección
inexistente en escritorio y celular, y abrir los dos correos en Gmail y Outlook.

**Acceptance Scenarios**:

1. **Given** el correo con el código, **When** lo abre en Gmail o en Outlook, **Then** el código se lee de
   inmediato, se copia sin espacios de más y no hay imágenes.
2. **Given** una persona con varios proyectos, **When** entra, **Then** ve la lista con el diseño nuevo.
3. **Given** un proyecto ajeno y uno inexistente, **When** pide cada uno en cualquiera de sus páginas,
   **Then** recibe exactamente la misma página de error.

### User Story 6 - Poner otra marca (Priority: P3)

Quien monta una instancia configura su nombre, logo e ícono sin tocar el código, y puede cambiar colores y letra
en un solo lugar. Sin configurar nada, el portal se presenta como Underway.

**Why this priority**: el software es open source y cada instancia lleva su marca (T141).

**Independent Test**: seguir la guía con un nombre y un logo de prueba y ver el cambio en todas las pantallas y
correos.

**Acceptance Scenarios**:

1. **Given** una instancia sin marca configurada, **When** alguien la abre, **Then** ve "Underway" y su ícono.
2. **Given** la de Astel configurada, **When** se publica una versión nueva, **Then** sigue viéndose Astel sin
   hacer nada.

### Edge Cases

- Proyecto sin avance publicado: encabezado con nombre y cliente, mensaje actual y sin pestañas vacías.
- Proyecto sin tareas que cuenten: "Sin tareas planeadas todavía" en lugar de porcentaje, barra y conteo.
- Proyecto terminado: el encabezado dice "Terminado" y su fecha de cierre; el resto sigue consultable.
- Sin partes por empezar: el conteo no lleva la frase "sin contar…".
- Sin pendientes del cliente: la sección no aparece y "En qué estamos trabajando" ocupa el ancho.
- Nada en desarrollo: la sección lo dice en una frase.
- Nombres largos (120 caracteres de etapa, 200 de parte) y palabras sin espacios: no desbordan a 360 px.
- Pantalla muy baja o con mucho aumento de letra: el encabezado deja de estar fijo para no tapar el texto.
- Avance en varias ramas: el Historial guarda lo que el portal mostraba, sin distinguir ramas.
- Una lectura de la copia anterior hace retroceder una parte: el Historial lo muestra como retroceso.
- Parte reiniciada por el administrador: deja de contar hasta el siguiente envío, y así queda registrado.
- Parte que se agrega, se quita o cambia de nombre en el plan: es un cambio que se cuenta. Un cambio de
  nombre no es un cambio de alcance.
- Semanas sin envíos: conservan el último porcentaje, porque es lo que el portal mostraba.
- Datos de historial que no se pueden leer: el resto del reporte funciona y el Historial lo avisa.

## Requirements *(mandatory)*

### Functional Requirements

**Encabezado y navegación**

- **FR-001**: Toda página del proyecto MUST mostrar un encabezado fijo con nombre del proyecto, porcentaje,
  barra y "X de Y tareas, sin contar N partes por empezar", también en celular.
- **FR-002**: En escritorio el encabezado MUST incluir cliente y última actualización; en celular esa línea
  va justo debajo, sin quedar fija.
- **FR-003**: El proyecto MUST tener tres pestañas, Resumen (la que se abre), Etapas e Historial, cada una
  con su propia dirección que se puede guardar y compartir con quien tenga acceso.
- **FR-004**: La barra superior MUST llevar el logo, "Imprimir completo" y "Cerrar sesión", y conservar
  "Tus proyectos" (con más de uno) y "Administración" (solo administradores).
- **FR-005**: El porcentaje, los conteos y los estados MUST ser los del cálculo actual, sin cambios.
- **FR-006**: El texto para el cliente MUST decir "partes", nunca "specs", y no mostrar el identificador
  interno (`001-…`). Reemplaza T54.
- **FR-007**: Todas las páginas del proyecto MUST leerse y navegarse sin JavaScript.

**Resumen**

- **FR-010**: MUST mostrar una barra con las partes terminadas, en desarrollo y por empezar, y las tres
  cantidades en texto.
- **FR-011**: MUST mostrar la próxima fecha: la fecha estimada más temprana entre las etapas sin terminar, con el
  nombre de la etapa. Si ya pasó, se muestra igual con "(ya pasó)", sin color de alarma. Sin fechas, "Por
  definir"; con todas las etapas terminadas, "Todas las etapas están terminadas".
- **FR-012**: MUST mostrar las tareas terminadas en los últimos 7 días (hoy y los 6 días anteriores). Si
  alguna dejó de estar terminada, MUST decirlo aparte, sin restarla en silencio.
- **FR-013**: MUST mostrar el cambio de alcance en los mismos 7 días: "N tareas más y M menos", o "Sin
  cambios". Las tareas de una parte que empieza cuentan como "más".
- **FR-014**: Si el registro empezó dentro de esos 7 días, la etiqueta MUST decir desde qué fecha cuenta, y
  el avance con que llegó el primer envío MUST quedar fuera de la cuenta.
- **FR-015**: "Pendiente de tu parte" MUST listar lo que se espera del cliente y desde qué fecha, hasta 5, con
  acceso a la lista completa.
- **FR-016**: "En qué estamos trabajando" MUST listar las partes en desarrollo con su etapa, barra y conteo,
  hasta 5 en el orden del plan, con "Ver todas" hacia Etapas.

**Etapas**

- **FR-020**: Cada etapa MUST ser un renglón que abre y cierra, con nombre, fecha, número de partes, estado,
  conteo y porcentaje.
- **FR-021**: En proyectos largos MUST abrir solo las etapas en marcha; en los cortos, todas.
- **FR-022**: Una etapa terminada MUST decir "Terminada en {mes} de {año}" solo si hay registro de cuándo se
  terminó su última parte; si no, "Terminada".
- **FR-023**: Si la fecha estimada cambió en los últimos 30 días, MUST mostrar la anterior (reglas de T70).
- **FR-024**: Cada parte MUST mostrar título, estado, conteo, porcentaje y, si lo es, "Técnico". La página
  MUST explicar una vez qué significa "Técnico" (texto de T51).
- **FR-025**: "Ver las N tareas" MUST conservarse cerrado, solo en partes con detalle visible y con tareas.

**Historial**

- **FR-030**: MUST mostrar el porcentaje de cada semana: el último que tuvo el portal en esa semana. La
  semana en curso usa el actual, igual al del encabezado.
- **FR-031**: Cada semana en la que el porcentaje baja MUST quedar marcada y explicada con sus causas reales
  (partes que empezaron, tareas agregadas, tareas que dejaron de estar terminadas, partes quitadas).
- **FR-032**: Los cambios MUST agruparse por semana y salir de comparar cómo terminó cada semana con la
  anterior: partes que empiezan, terminan, se agregan, se quitan o retroceden; tareas de más o de menos, y
  fechas movidas. Reemplaza los avisos por parte de T71 y T72.
- **FR-033**: Con menos de dos semanas de registro MUST decir desde cuándo lo hay, sin gráfica.
- **FR-034**: MUST mostrar las últimas 13 semanas y los cambios más recientes, con un enlace al historial
  completo que diga cuántos cambios faltan.
- **FR-035**: MUST incluir lo ocurrido antes de este spec, reconstruido de los envíos guardados. Lo que no se
  pueda saber MUST omitirse, nunca estimarse.
- **FR-036**: La gráfica MUST ser legible a 360 px y tener alternativa en tabla.
- **FR-037**: El historial MUST guardar solo títulos, estados, conteos y fechas: nunca texto de tareas.
- **FR-038**: Guardar el historial MUST evitar impedir o retrasar de forma notable la recepción del avance.

**Impresión**

- **FR-040**: "Imprimir completo" MUST abrir una página con todo: encabezado, Resumen sin recortes, todas las
  etapas abiertas e Historial completo. No incluye la lista de tareas de cada parte.

**Entrada, portada, error y correos**

- **FR-050**: `/login`, la portada, la página de error y los dos correos MUST usar la identidad nueva y
  conservar sus textos y su comportamiento, incluida la respuesta idéntica para correos no invitados.
- **FR-053**: La portada MUST mostrar por proyecto nombre, cliente, barra, "X de Y tareas", partes por empezar y
  porcentaje, con el mismo cálculo que el reporte.
- **FR-051**: Los correos MUST verse bien en Gmail y Outlook, sin imágenes, con versión en texto plano y el
  código tan legible y fácil de copiar como hoy.
- **FR-052**: El título y el ícono de la pestaña del navegador MUST ser los de la marca.

**Base visual**

- **FR-060**: El repo MUST llevar una marca neutra (nombre "Underway", ícono propio). Nombre, logo e ícono de cada
  instancia MUST configurarse fuera del repo, una sola vez, y conservarse entre publicaciones. Los de Astel
  MUST quedar fuera del repo.
- **FR-063**: Colores y letra MUST definirse en un solo lugar del código. Una guía corta MUST cubrir ambas cosas.
- **FR-061**: La letra MUST servirse desde el propio portal, con su licencia incluida.
- **FR-062**: `/admin` MUST seguir funcionando igual y sin elementos rotos con la base nueva.

**Acceso**

- **FR-070**: Cada página del proyecto MUST comprobar el acceso por su cuenta. Un proyecto ajeno y uno
  inexistente responden igual, y ninguna página muestra ni guarda datos de otro proyecto.

### Key Entities

- **Registro diario del proyecto**: cómo terminó un día con actividad: etapas, fechas y, por cada parte, su
  título, estado, tareas hechas y totales. Es la única fuente del Historial y de "últimos 7 días".
- **Semana**: último registro de cada semana, con su porcentaje y los cambios contra la anterior.
- **Marca de la instancia**: nombre, logo, ícono, colores y letra.

## Success Criteria *(mandatory)*

- **SC-001**: En una pantalla de 1280 × 900, el Resumen del proyecto largo mide a lo más 1,000 px de alto.
- **SC-002**: El porcentaje sigue visible en el 100% del recorrido de las tres pestañas en 1280 y 360 px.
- **SC-003**: Accesibilidad 100 en la medición automática de cada pantalla, en móvil y escritorio, en los dos
  proyectos de ejemplo; contraste AA en todo el texto; todo se opera con teclado.
- **SC-004**: Ninguna pantalla tiene desplazamiento horizontal a 360 px.
- **SC-005**: El porcentaje del encabezado, el de la última semana y el de la portada coinciden siempre.
- **SC-006**: Repetir un mismo envío no agrega cambios al Historial.
- **SC-007**: El texto de tareas ocultas aparece 0 veces en el historial guardado y en las páginas.
- **SC-008**: El dueño aprueba la comparación de capturas contra las maquetas en escritorio y celular.
- **SC-009**: Cada página del proyecto largo responde en menos de 1 segundo, aun con un año de historial.

## Assumptions

- La paleta y la letra DM Sans son el diseño por defecto del software; lo propio de Astel es su nombre, su logo y
  su ícono. El nombre de Astel sigue en los documentos internos del repo, que se revisan antes de hacerlo público.
- El diseño se valida con el proyecto de ejemplo actual (`demo`, 7 partes) y uno nuevo de 33 partes.
- Los pendientes pasan de "desde hace N días (fecha)" a "desde el {fecha}", como en la maqueta (cambia T73).
- Los textos nuevos evitan "¿" y guion largo, como pide la marca; los existentes de `/admin` no se tocan.
- En la gráfica, las causas van numeradas debajo y no escritas sobre la línea: es lo único que se aparta de la
  maqueta aprobada, porque en celular no se leían.

## Out of Scope

Rediseño de `/admin` (012), modo oscuro, avisos por correo nuevos, segundo idioma, cambios a `.avances.yml` o
al envío desde los repos, cambios al cálculo del porcentaje, generar el PDF en el servidor.
