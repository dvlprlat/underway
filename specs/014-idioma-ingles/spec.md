# Feature Specification: Portal en inglés por instancia

**Feature Branch**: `014-idioma-ingles`

**Created**: 2026-12-21

**Status**: Draft

**Input**: Que el portal se pueda usar en inglés, eligiendo el idioma por instancia con un valor de configuración del
Worker (por ejemplo `PORTAL_LANG=en`; sin valor, español como hoy). Todo el portal en ese idioma: pantallas del cliente y
de `/admin`, página de baja y `/correos`, correos (código, invitación, avance), fechas y números, títulos de página y el
idioma declarado del HTML. Diseñado para poder agregar después un idioma por persona sin rehacerlo (no se implementa
ahora). No cambian el formato de `.avances.yml` (claves en español), el payload de ingesta, `/api/admin` ni los mensajes
del CLI. Sin servicios externos; la instancia de Astel sigue en español sin cambiar nada; las reglas de producto valen
igual en los dos idiomas; inglés natural, no literal; y una forma de comprobar que no falta ninguna clave en inglés.
Posterior a la v1 ("segundo idioma" en `specs-v1.md`, "Después de la v1.1").

## Clarifications

### Session 2026-12-21

- Q: En qué variante de inglés se escriben los textos del portal → A: Inglés de EE. UU. (ortografía y estilo de EE. UU.).
- Q: Cómo se escriben fechas y horas en inglés → A: Como en EE. UU.: "December 20, 2026", corta "Dec 20", hora de 12
  horas "2:05 PM" (precisado en el plan: la fecha sin año es "December 20", como hoy "20 de diciembre"; "Dec 20" queda
  para el eje de la gráfica, como hoy "21 sep"); el mes siempre con letra, nunca solo números. La zona horaria sigue siendo la del centro de México.
- Q: Qué pasa si el valor del idioma está mal escrito o no existe → A: Se aceptan las formas comunes del mismo idioma sin
  importar mayúsculas ni región (`en`, `EN`, `en-US`, `es-MX`); cualquier otro valor (`english`, `fr`) deja el portal en
  español y un aviso en los registros del Worker. El portal nunca deja de funcionar por este valor.
- Q: Dónde se explica cómo poner el portal en inglés → A: Sección "Portal language" en `README.md` y su versión en
  `README.es.md` (valor, cómo cargarlo, idiomas válidos, qué pasa sin valor, qué no se traduce), cambiando la frase "el
  portal está solo en español"; comentario junto al valor en la configuración del Worker; especificación técnica y
  `decisiones.md` al día.
- Q: Cómo se revisa la calidad del inglés si el dueño no lo valida frase por frase → A: Glosario de unos 25 términos
  clave en inglés que el dueño aprueba antes de traducir; al terminar, un agente revisor distinto del que tradujo revisa
  todo el catálogo y las capturas con una lista fija, y sus observaciones se corrigen antes del merge; el README invita a
  hablantes de inglés a proponer mejoras. Sin revisión de una persona nativa antes del merge.

## Vocabulario

| Palabra | Qué es |
|---|---|
| **Instancia** | Un portal desplegado por alguien (el de Astel es `avances.astel.mx`); cada instancia tiene su propia configuración |
| **Idioma de la instancia** | El idioma en que la instancia muestra todo lo que ve una persona; se elige con un valor de configuración |
| **Mensaje** | Cada texto del portal que ve una persona (un botón, un título, una frase de un correo); hoy hay unos 590, todos en español |
| **Catálogo** | El archivo con todos los mensajes de un idioma (hoy solo existe el español) |
| **Contenido del repo** | Lo que escribe quien desarrolla en su repo: nombres de etapas, títulos de specs, texto de tareas y pendientes. El portal lo muestra tal cual, en el idioma en que se escribió |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Un cliente que habla inglés lee su avance en inglés (Priority: P1)

Una persona instala Underway para su empresa en Estados Unidos y configura la instancia en inglés. Su cliente recibe el
código de acceso en inglés, entra y ve el reporte de su proyecto en inglés: el porcentaje, el conteo de tareas, las
etapas, el historial, los pendientes, las fechas y la página para imprimir. No encuentra una sola palabra en español que
venga del portal (lo que escribió quien desarrolla en su repo se muestra como se escribió).

**Why this priority**: es el propósito del spec. Sin esto, el proyecto open source solo sirve a quien trabaja en español.

**Independent Test**: con una instancia local en inglés y el proyecto de ejemplo con contenido en inglés, recorrer login,
inicio, reporte (todas sus pestañas), historial e impresión, y comprobar que ningún texto del portal sale en español.

**Acceptance Scenarios**:

1. **Given** una instancia configurada en inglés, **When** una persona invitada pide su código, **Then** el correo del
   código llega en inglés (asunto, cuerpo y versión de texto plano).
2. **Given** esa instancia, **When** la persona entra y abre su proyecto, **Then** todas las pantallas del reporte, sus
   pestañas, el historial y la versión para imprimir están en inglés, incluidos los títulos de la pestaña del navegador.
3. **Given** esa instancia, **When** el reporte muestra fechas y números, **Then** se escriben como se leen en inglés
   (por ejemplo "December 20, 2026", "2:05 PM" y "10,000"), no como en español.
4. **Given** esa instancia, **When** un lector de pantalla o el navegador consultan el idioma de la página, **Then** la
   página declara inglés.
5. **Given** un spec técnico, **When** el cliente lo ve en inglés, **Then** sigue mostrándose con título claro, conteo y
   su etiqueta equivalente a "Técnico", y sus tareas cuentan en el porcentaje igual que en español.
6. **Given** un proyecto cuyo porcentaje bajó porque creció el alcance, **When** el cliente lo ve en inglés, **Then** lo
   ve dicho con la misma claridad que en español; ningún texto en inglés suaviza o esconde la bajada.

---

### User Story 2 - La instancia de Astel sigue exactamente igual (Priority: P1)

El portal de Astel no tiene configurado ningún idioma. Después de este cambio, sus clientes y administradores ven
exactamente lo mismo que hoy, palabra por palabra, con las mismas fechas y números, y reciben los mismos correos. Nadie
tiene que cargar ningún valor nuevo.

**Why this priority**: es la instancia en producción. Un cambio visible ahí sería una regresión.

**Independent Test**: comparar las pantallas y los correos de muestra de una instancia sin el valor configurado antes y
después del cambio, y comprobar que son iguales.

**Acceptance Scenarios**:

1. **Given** una instancia sin idioma configurado, **When** cualquiera la usa, **Then** todo está en español, igual que
   antes del cambio.
2. **Given** una instancia configurada explícitamente en español, **When** cualquiera la usa, **Then** se ve igual que
   sin configurar nada.
3. **Given** el merge de este spec a `main`, **When** se despliega el portal de Astel, **Then** no hace falta cargar ni
   cambiar ningún valor de configuración.

---

### User Story 3 - El administrador trabaja en inglés (Priority: P1)

El administrador de la instancia en inglés usa `/admin` en inglés: el inicio con los proyectos que necesitan atención, el
alta guiada, las pestañas del proyecto, las ayudas de cada campo, las confirmaciones, los mensajes de error, las listas de
clientes y administradores, la conexión con GitHub y sus errores. La invitación que manda llega en inglés.

**Why this priority**: sin `/admin` en inglés, la instancia no se puede operar sin saber español.

**Independent Test**: en la instancia local en inglés, crear un proyecto con el alta guiada, conectarlo, invitar a una
persona y recorrer cada pestaña; comprobar que todo está en inglés y que la invitación llega en inglés.

**Acceptance Scenarios**:

1. **Given** una instancia en inglés, **When** el administrador recorre cualquier pantalla de `/admin`, **Then** todos los
   textos, ayudas, confirmaciones y errores están en inglés.
2. **Given** esa instancia, **When** el administrador invita a una persona, **Then** el correo de invitación llega en
   inglés.
3. **Given** esa instancia, **When** la conexión con GitHub falla (por ejemplo, falta `.avances.yml`), **Then** el error
   se explica en inglés.
4. **Given** esa instancia, **When** una pantalla de `/admin` muestra el comando del CLI o el `.avances.yml` de ejemplo,
   **Then** los textos que lo rodean están en inglés, pero las claves de `.avances.yml` siguen siendo las de siempre (en
   español), porque el formato no cambia.

---

### User Story 4 - Los correos de avance y la baja, en inglés (Priority: P2)

En la instancia en inglés, el correo de avance diario llega en inglés, con las fechas en inglés y la misma transparencia
(si el avance bajó, lo dice). El enlace de baja abre una página en inglés, y `/correos` también está en inglés.

**Why this priority**: los correos de avance existen desde 013 y salen sin que nadie esté conectado; si quedaran en
español, la persona recibiría un correo en un idioma que no lee.

**Independent Test**: generar los correos de muestra en la instancia local en inglés (un día con hitos y uno con bajada) y
abrir la baja desde el enlace del pie.

**Acceptance Scenarios**:

1. **Given** una instancia en inglés con correos de avance encendidos, **When** sale el correo diario, **Then** está en
   inglés: asunto, cuerpo, versión de texto plano, fechas y pie.
2. **Given** un correo de avance en inglés con una bajada del porcentaje, **When** se lee, **Then** dice de cuánto a
   cuánto bajó y por qué, al mismo nivel que los hitos.
3. **Given** el enlace de baja de un correo en inglés, **When** la persona lo abre, **Then** la página de baja, su
   confirmación y su página de error están en inglés.
4. **Given** esa instancia, **When** la persona abre `/correos`, **Then** la página está en inglés.

---

### User Story 5 - Quien instala sabe cómo activarlo (Priority: P2)

Quien instala Underway desde el repo público encuentra en la documentación cómo poner su instancia en inglés: qué valor
cargar, dónde, qué cambia y qué no (el contenido del repo y las claves de `.avances.yml`).

**Why this priority**: sin documentación, el inglés existe pero nadie lo descubre.

**Independent Test**: seguir solo la documentación para poner una instancia local en inglés.

**Acceptance Scenarios**:

1. **Given** la documentación de instalación, **When** alguien busca cómo cambiar el idioma, **Then** encuentra el valor,
   los idiomas válidos y qué pasa si no lo pone.
2. **Given** esa documentación, **When** la lee, **Then** entiende que el contenido de su repo (etapas, specs, tareas) se
   muestra en el idioma en que lo escriba y que las claves de `.avances.yml` no se traducen.

---

### User Story 6 - Nadie deja una frase sin traducir (Priority: P2)

Quien agrega un texto nuevo al portal en el futuro no puede olvidarse de su versión en inglés: las comprobaciones del repo
fallan si un mensaje existe en un idioma y falta en el otro, o si sus partes variables no coinciden.

**Why this priority**: sin esta red, cada spec nuevo dejaría huecos en inglés que nadie notaría hasta que un cliente los
vea.

**Independent Test**: borrar una clave del catálogo en inglés y comprobar que las comprobaciones fallan nombrando esa
clave; restaurarla y comprobar que pasan.

**Acceptance Scenarios**:

1. **Given** un mensaje que existe en español y no en inglés, **When** se corren las comprobaciones del repo, **Then**
   fallan y nombran la clave que falta.
2. **Given** un mensaje en inglés que no existe en español, **When** se corren, **Then** fallan y nombran la clave
   sobrante.
3. **Given** un mensaje cuya versión en inglés no usa las mismas partes variables que la española (por ejemplo, le falta
   el nombre del proyecto), **When** se corren, **Then** fallan y nombran la clave.
4. **Given** un mensaje en inglés idéntico al español (señal de que se copió sin traducir), **When** se corren, **Then**
   fallan, salvo que el mensaje esté en una lista corta de excepciones justificadas (por ejemplo, un nombre propio).

### Edge Cases

- **Valor de idioma con otra forma** (`EN`, `en-US`, ` en `, `es-MX`): se entiende como el idioma correspondiente.
- **Valor de idioma inválido** (`english`, `fr`, `ingles`): el portal funciona en español y deja un aviso en los registros
  del Worker; nunca muestra una pantalla vacía ni claves sin traducir, y nunca deja de responder.
- **Valor vacío** (la variable existe pero sin texto): igual que sin valor, español y sin aviso.
- **Contenido del repo en otro idioma**: una instancia en inglés con etapas y tareas escritas en español las muestra en
  español; el portal no traduce el contenido del repo.
- **Tareas sin texto**: hoy la ingesta guarda "Tarea técnica" cuando una tarea queda vacía tras limpiarla. En la
  instancia en inglés esa tarea debe verse con su equivalente en inglés, también en los datos ya guardados.
- **Plurales**: "1 tarea" y "2 tareas" en español; en inglés "1 task" y "2 tasks", y lo mismo en los demás conteos
  (días, specs, personas).
- **Nombres de la marca**: el nombre, el logo y el ícono de la instancia (`BRAND_*`) no se traducen; vienen de la
  configuración.
- **Correos que salen sin nadie conectado** (avance diario) o en segundo plano (código de acceso): salen en el idioma de la
  instancia, igual que las pantallas.
- **Cambiar el idioma de una instancia que ya tiene historial**: el historial y los datos guardados se muestran en el
  idioma nuevo; no hay textos del portal guardados en la base que queden en el idioma viejo.
- **Zona horaria**: las fechas y horas siguen en la hora del centro de México en todas las instancias (ver Assumptions).
- **Respuestas para máquinas** (`/api/ingest`, `/api/admin`, avisos de GitHub): no cambian de idioma.

## Requirements *(mandatory)*

### Functional Requirements

**Elegir el idioma**

- **FR-001**: La instancia MUST mostrar todo lo que ve una persona en el idioma indicado por un valor de configuración del
  Worker. Los valores válidos son español e inglés.
- **FR-002**: Sin el valor, la instancia MUST funcionar en español exactamente como antes de este spec.
- **FR-003**: El idioma MUST decidirse en un solo lugar a partir de la configuración de la instancia, de modo que agregar
  después una preferencia por persona (por ejemplo, guardada en su cuenta) solo cambie ese lugar y no las pantallas ni los
  correos. Este spec no agrega la preferencia por persona ni un selector de idioma.
- **FR-004**: El valor MUST entenderse sin importar mayúsculas, espacios alrededor ni sufijo de región (`EN`, `en-US`,
  `es-MX` valen como `en` y `es`). Con un valor que no corresponde a un idioma soportado, la instancia MUST funcionar en
  español y MUST dejar un aviso en los registros del Worker que nombre el valor recibido y los válidos; el aviso no debe
  repetirse en cada petición sin límite. Ningún valor hace que el portal deje de responder.

**Qué se traduce**

- **FR-005**: MUST estar en el idioma de la instancia: login, inicio, reporte del proyecto con todas sus pestañas,
  historial, impresión, páginas de error, `/admin` completo (inicio, alta guiada, proyecto, clientes, administradores,
  ayudas, confirmaciones y errores), conexión con GitHub y sus errores, página de baja, su confirmación y su error, y
  `/correos`.
- **FR-006**: MUST estar en el idioma de la instancia los correos de código de acceso, invitación y avance: asunto, cuerpo
  en HTML, versión de texto plano, pie y nombre de los enlaces.
- **FR-007**: Las fechas, horas, números, porcentajes, días de la semana y meses MUST escribirse como se leen en el idioma
  de la instancia, en pantallas y correos. En español, como hoy ("20 de diciembre de 2026", "14:05", "10,000"). En
  inglés, como en EE. UU.: "December 20, 2026", sin año "December 20", en el eje de la gráfica "Dec 20", con día de la
  semana "Tuesday, December 15", hora de 12 horas "2:05 PM" y "10,000" (detalle en `contracts/formatos.md`). El mes siempre va con letra; nunca una fecha solo con números ("12/20/2026").
- **FR-008**: El título de cada página y el idioma declarado del documento (pantallas y correos) MUST corresponder al
  idioma de la instancia.
- **FR-009**: Los plurales MUST ser correctos en cada idioma.
- **FR-010**: Los textos que el portal guarda en la base para mostrarlos después (hoy, "Tarea técnica" para una tarea sin
  texto) MUST verse en el idioma de la instancia, también los ya guardados.
- **FR-011**: Los mensajes de error que una persona ve en pantalla y que hoy se escriben fuera del catálogo (por ejemplo,
  los de invitación) MUST pasar al catálogo y traducirse.

**Qué no cambia**

- **FR-012**: El formato de `.avances.yml` (claves en español), el payload de ingesta, las respuestas de `/api/ingest`,
  `/api/admin` y del aviso de GitHub, y los mensajes del CLI MUST quedar como están.
- **FR-013**: El contenido del repo (etapas, specs, tareas, pendientes) MUST mostrarse tal como se escribió, sin
  traducción.
- **FR-014**: El nombre, logo e ícono de la marca (`BRAND_*`) MUST seguir viniendo de la configuración, sin traducción.
- **FR-015**: Las reglas de producto MUST valer igual en los dos idiomas: el porcentaje y su bajada se dicen igual de
  claro; los specs técnicos se ven con su etiqueta y cuentan; el texto de tareas de specs `tecnico: true` o
  `detalle: false` no se muestra; el aislamiento, el registro cerrado y `noindex` no cambian.

**Calidad del inglés**

- **FR-016**: Los mensajes en inglés MUST estar en inglés de EE. UU. (ortografía y estilo: "color", "canceled") y leerse
  como inglés natural escrito para ese público (no traducción palabra por palabra), con el mismo tono que el español:
  claro, cercano y sin jerga técnica en lo que ve el cliente.
- **FR-017**: Antes de traducir, MUST existir un glosario de unos 25 términos clave (por ejemplo "Avance" → "Progress",
  "Pendiente de tu parte" → "Waiting on you", "Técnico" → "Technical") aprobado por el dueño, y todo el catálogo en inglés
  MUST respetarlo.
- **FR-017a**: Antes del merge, un agente revisor que no escribió la traducción MUST revisar el catálogo completo en
  inglés, los correos de muestra y las capturas con una lista fija: inglés natural de EE. UU., glosario respetado, mismo
  tono que el español, bajadas del avance dichas sin suavizar, plurales correctos y nada cortado a 360 px. Sus
  observaciones MUST quedar corregidas o justificadas en el handoff.
- **FR-017b**: El README MUST invitar a quien hable inglés a proponer mejoras de la traducción (issue o pull request).

**Comprobaciones**

- **FR-018**: Las comprobaciones del repo (`pnpm test` o `pnpm check`) MUST fallar si un mensaje falta o sobra en un
  catálogo, si sus partes variables no coinciden entre idiomas, o si un mensaje en inglés es idéntico al español fuera de
  una lista de excepciones justificadas.
- **FR-019**: Las comprobaciones MUST cubrir que los correos de muestra y las pantallas principales en inglés no contengan
  textos del catálogo español.
- **FR-020**: MUST poder generarse capturas de muestra de las pantallas principales y de los correos en inglés con el
  proyecto de ejemplo, para revisarlas antes del merge.

**Documentación**

- **FR-021**: `README.md` (inglés) y `README.es.md` MUST tener una sección "Portal language" (en español, "Idioma del
  portal") con el mismo contenido: el valor, cómo cargarlo, los idiomas válidos, qué pasa sin valor o con uno inválido, y
  qué no se traduce (contenido del repo, claves de `.avances.yml`, CLI, `/api/admin`). La frase que hoy dice que el
  portal está solo en español MUST corregirse en los dos.
- **FR-022**: La configuración del Worker MUST llevar un comentario junto al valor que diga para qué sirve y sus valores
  válidos. La especificación técnica y `docs/contexto/decisiones.md` MUST registrar el valor y sus reglas.

### Key Entities

- **Idioma de la instancia**: un valor de configuración del Worker (no se guarda en la base). Uno de los idiomas
  soportados; sin valor, español.
- **Catálogo de mensajes**: un archivo por idioma con las mismas claves. El español sigue siendo la referencia: todo
  mensaje nuevo nace en español y en inglés en el mismo cambio.
- **Formato regional**: para cada idioma, cómo se escriben fechas, horas y números (en español, el de México; en inglés,
  el de EE. UU., con hora de 12 horas).

No hay tablas ni columnas nuevas.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En la instancia en inglés, el 100 % de las pantallas del cliente, de `/admin`, de baja y `/correos`, y los
  tres tipos de correo, se ven sin ningún texto del portal en español (comprobado con las capturas y los correos de
  muestra).
- **SC-002**: En una instancia sin el valor, las pantallas y los correos de muestra son idénticos a los de antes del
  cambio.
- **SC-003**: Quitar cualquier clave del catálogo en inglés hace fallar las comprobaciones del repo, nombrando la clave.
- **SC-004**: Quien no conoce el proyecto pone una instancia local en inglés siguiendo solo la documentación, en menos de
  10 minutos.
- **SC-005**: El dueño aprueba el glosario antes de traducir, y la revisión independiente de la traducción termina sin
  observaciones abiertas antes del merge.
- **SC-006**: Las pantallas en inglés mantienen accesibilidad 100 y se leen sin cortes ni desbordes a 360 px (el inglés
  suele ser más corto, pero no siempre).
- **SC-007**: El dueño aprueba las capturas de muestra en inglés (pantallas del cliente, `/admin`, baja, `/correos` y los
  tres correos) antes del merge.

## Assumptions

- Solo dos idiomas: español (referencia) e inglés. Otros idiomas quedan para contribuciones futuras con el mismo
  mecanismo.
- El idioma es uno por instancia. No hay selector en pantalla ni preferencia por persona en este spec (FR-003 deja el
  camino listo).
- La zona horaria sigue fija en la hora del centro de México en todas las instancias, y los correos de avance siguen
  saliendo a las 8:00 de México. Hacerla configurable sería otro spec; la documentación lo dice.
- Los `docs/`, `specs/`, `AGENTS.md`, el código y los commits siguen en español (T199). Este spec solo toca lo que ve una
  persona en el portal y en sus correos, y la documentación de instalación.
- El inglés lo escribe el agente que implementa, a partir del español y del glosario aprobado (que parte del vocabulario de
  los specs anteriores, por ejemplo "parte" para spec en lo que ve el cliente, T151). Una persona nativa puede revisar
  después del merge sin riesgo, porque la instancia de Astel no cambia.
- La constitución dice hoy "Paraglide (solo `es` en la v1)" y "lo que escribe o ve una persona, en español". Este spec la
  amplía (enmienda MINOR): lo que ve una persona, en el idioma de la instancia, con español por defecto.
- Sin migraciones, sin servicios externos y sin secretos nuevos: el idioma es un valor de configuración no secreto.
