# Feature Specification: Del repo al portal (ingesta del avance)

**Feature Branch**: `003-ingesta`

**Created**: 2026-12-08

**Status**: Draft

**Input**: Descripción del orquestador: "003-ingesta según `docs/plan/specs-v1.md`: del repo al
portal. `packages/core` (esquemas de `.avances.yml` y del payload, parser de `tasks.md`, limpieza de
texto, estado de spec, cálculo de %, diff de estados que produce eventos); `packages/cli` (`validar`,
`push` con la lógica de ramas de §4.1, `--all`, `--base`, `--dry-run`, `--version`; sin
`AVANCES_TOKEN` valida y sale con 0); bundle `templates/avances.mjs` (T19) con prueba sin
`node_modules`; `POST /api/ingest` completo (§5.1); `templates/github-workflow.yml` y
`templates/avances.yml`; el portal se reporta a sí mismo con su workflow. Fuera de alcance: comandos
`admin` del CLI y `/api/admin` (005), UI del cliente (004), autenticación (002)."

**Etapa en `.avances.yml`**: Datos. **Nivel de implementación**: Alto (Opus 5.5 · `high`).
**Depende de**: 001 (en `main`). **En paralelo con**: 002. **Bloquea**: 004 y 005.

## Contexto

Este spec construye el camino completo del avance: del repo de un proyecto de cliente (que usa Spec
Kit) al portal. Tiene dos lados que comparten una sola lógica de dominio:

- **En el repo del cliente**: una herramienta de línea de comandos (`avances`) que lee `specs/` y
  `.avances.yml`, valida que nada quede fuera, calcula el avance de cada spec y envía al portal solo
  lo que cambió y solo lo que el cliente puede ver. Llega al repo del cliente como un solo archivo que
  se copia, sin instalar nada (decisión T19), y corre en cada push con un workflow de GitHub.
- **En el portal**: un punto de entrada que recibe ese envío con el token del proyecto, lo valida,
  guarda el envío completo como historial, actualiza el estado vigente de cada spec y registra los
  cambios relevantes (tareas agregadas o quitadas, cambio de estado, fecha ajustada).

Los usuarios de este spec son quien desarrolla un proyecto de cliente (corre el CLI y su workflow) y
el dueño del portal (lo da de alta y confía en los datos). El cliente final no ve nada nuevo aquí: la
vista llega en 004, pero todo lo que 004 y 006 mostrarán se recibe y se guarda desde este spec
(decisión T27).

Contratos que aplica, sin cambiarlos salvo lo registrado en Clarifications:
`docs/contexto/especificacion-tecnica.md` §2 (`.avances.yml`), §3 (lectura de specs, limpieza,
estado y %), §4 (CLI, lógica de ramas y workflow), §5.1 (`POST /api/ingest`), §6 (tablas que escribe)
y §11 (tokens). Los nombres de comandos, variables, códigos de error y campos del payload que aparecen
en este spec son contrato, no decisiones de implementación.

## Clarifications

### Session 2026-12-08

- Q: Si el portal no responde cuando el repo del cliente hace push, ¿cómo termina el workflow? → A:
  El CLI reintenta 2 veces con espera corta ante fallas de red o respuestas 5xx (y 429); si sigue
  fallando, termina con código 1 y el workflow queda en rojo para reejecutarlo. Los rechazos 4xx no
  se reintentan. Registrado como decisión T40 (§4.1).
- Q: ¿Quién manda sobre el estado del proyecto, `.avances.yml` o el comando de admin de 005, y se
  puede reabrir? → A: Gana el último cambio que llegue por cualquiera de los dos caminos. Una
  configuración recibida solo cambia el estado del proyecto si su `estado` es distinto del de la
  configuración guardada antes (así, reenviar la config por otro motivo no deshace un cierre hecho
  por admin). Reabrir borra la fecha de cierre; volver a cerrar pone la nueva. Registrado como
  decisión T41 (§5.1).
- Q: ¿Cuándo se registra "Fecha ajustada" en una etapa? → A: Cuando la fecha estimada cambia de un
  valor a otro o se quita (de X a sin fecha). Poner la primera fecha a una etapa que no tenía no
  genera evento. Registrado como decisión T42 (§5.1).
- Q: ¿Qué registra el portal si un spec se quita de `.avances.yml`? → A: Nada nuevo en la v1: no hay
  tipo de evento para altas o bajas de specs; el cambio queda en el historial de envíos y el estado
  guardado del spec se conserva sin mostrarse. Se reconsidera en 006.
- Aclaración del orquestador (huecos del contrato, decisión T43): un envío sin token o con token
  inválido o revocado responde `401 unauthorized`; un envío de más de 1 MB responde
  `413 payload_too_large` sin leerlo completo; un `schemaVersion` distinto de 1 responde
  `400 invalid_payload` con un mensaje que pide actualizar el archivo del CLI.
- Revisión del orquestador (decisiones T44 y T45): el texto de una tarea se recorta a 500 caracteres
  con `…` y la fase a 300, porque hay líneas reales de `tasks.md` de más de 1000 caracteres; la
  limpieza sigue siendo idempotente. El portal comprueba en este orden: tamaño declarado (`413`),
  token (`401`), límite de envíos (`429`), lectura del cuerpo con tope de 1 MB (`413`), formato
  (`400`), proyecto del envío (`403`), configuración (`400`/`403`) y specs (`400`). Se agregan
  `405 method_not_allowed` en JSON, `500 internal_error` y los límites del envío (500 specs, 10 000
  tareas por spec, textos de tareas coherentes con el conteo).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Validar que la configuración cubre todos los specs (Priority: P1)

Quien desarrolla un proyecto de cliente corre `avances validar` en su repo. La herramienta revisa
`.avances.yml` contra las carpetas de `specs/` y le dice, en español, qué está mal: specs sin entrada,
ids repetidos, fechas inválidas, campos obligatorios ausentes. Si todo está bien, termina en verde y
avisa de las entradas cuya carpeta no existe en la rama actual.

**Why this priority**: es la garantía de "nada se queda fuera" (principio II) y la primera pieza que
un repo de cliente puede usar, incluso antes de que el portal esté en línea.

**Independent Test**: en un repo de prueba con `specs/` y `.avances.yml`, correr `avances validar` con
una configuración correcta (código 0), con un spec faltante (código 1 y la lista de faltantes) y con
una entrada sin carpeta (código 0 y un aviso).

**Acceptance Scenarios**:

1. **Given** un repo con `specs/001-a` y `specs/002-b` y un `.avances.yml` que solo declara `001-a`,
   **When** se corre `avances validar`, **Then** termina con código 1 y el mensaje lista `002-b` como
   spec sin entrada.
2. **Given** un `.avances.yml` que declara `003-c` y no existe `specs/003-c` en la rama, **When** se
   corre `avances validar`, **Then** termina con código 0 y muestra un aviso con `003-c`.
3. **Given** un `.avances.yml` con un id repetido, una fecha `20-12-2026`, un `proyecto` con
   mayúsculas o una etapa sin specs, **When** se corre `avances validar`, **Then** termina con código 1
   y cada error dice en qué parte del archivo está.
4. **Given** un repo sin `.avances.yml`, **When** se corre `avances validar`, **Then** termina con
   código 1 y explica que falta el archivo y dónde va.
5. **Given** cualquier repo, **When** se corre `avances --version`, **Then** imprime la versión del
   CLI.

---

### User Story 2 - Enviar solo lo que cambió en cada push (Priority: P1)

En cada push a cualquier rama del repo del cliente, el workflow corre `avances push`. La herramienta
decide contra qué commit comparar, detecta qué carpetas de specs y si `.avances.yml` cambiaron, lee
esos specs (estado, conteo de tareas y, si el spec lo permite, el texto limpio de sus tareas) y los
envía al portal con el token del proyecto. Si nada cambió, no envía nada.

**Why this priority**: es lo que mantiene el portal al día sin trabajo manual. La lógica de ramas
evita que una copia vieja de un spec en `main` pise el avance de su rama (decisión T8).

**Independent Test**: en un repo de prueba con historia de git, correr `avances push --dry-run` en
distintos escenarios (rama nueva, push normal, commit base inexistente, sin cambios en `specs/`) y
revisar el payload impreso; con un portal local, revisar qué quedó guardado.

**Acceptance Scenarios**:

1. **Given** un push que solo modifica `specs/003-carrito/tasks.md`, **When** corre `avances push`,
   **Then** el envío incluye solo `003-carrito`, sin la configuración, con su conteo de tareas, sus
   archivos presentes, su estado y el texto limpio de sus tareas.
2. **Given** un push que modifica `.avances.yml` y ningún spec, **When** corre `avances push`,
   **Then** el envío incluye la configuración completa y ningún spec.
3. **Given** un push sin cambios en `specs/` ni en `.avances.yml`, **When** corre `avances push`,
   **Then** no envía nada y termina con código 0.
4. **Given** el primer push de una rama nueva (sin commit anterior), **When** corre `avances push`,
   **Then** compara contra el punto donde la rama se separó de la rama principal.
5. **Given** un commit anterior que ya no existe en el clon (por ejemplo, tras un force-push),
   **When** corre `avances push`, **Then** lo descarta y compara contra el punto de separación con la
   rama principal; si tampoco hay, envía todos los specs.
6. **Given** un spec marcado `tecnico: true` o `detalle: false`, **When** se arma el envío, **Then**
   ese spec lleva su conteo y estado, pero no el texto de sus tareas.
7. **Given** `avances push --all`, **When** corre, **Then** envía todos los specs de la rama y la
   configuración, sin mirar el diff.
8. **Given** `avances push --dry-run`, **When** corre, **Then** imprime el envío que haría y no
   contacta al portal, haya o no token.
9. **Given** un repo sin el secreto `AVANCES_TOKEN`, **When** corre `avances push`, **Then** valida,
   avisa que no hay token y termina con código 0 sin enviar nada.
10. **Given** un `.avances.yml` inválido o un spec sin entrada, **When** corre `avances push`,
    **Then** no envía nada y termina con código 1 con los mismos mensajes que `validar`.
11. **Given** que el portal responde que el proyecto todavía no tiene configuración guardada,
    **When** termina `avances push`, **Then** sale con código 1 y sugiere correr `avances push --all`.
12. **Given** que el portal no responde o responde con un error interno, **When** corre
    `avances push`, **Then** reintenta 2 veces con espera corta y, si sigue fallando, sale con código
    1 explicando que se puede reejecutar el workflow para reenviar (T40).

---

### User Story 3 - El portal recibe el avance y guarda el estado vigente y sus cambios (Priority: P1)

El portal recibe un envío con el token de un proyecto. Si el token es válido, el proyecto coincide y
todo spec del envío está en la configuración, guarda el envío como historial, actualiza el estado de
cada spec, registra los cambios relevantes y responde qué actualizó. Si algo no cuadra, rechaza el
envío completo sin guardar nada y dice por qué.

**Why this priority**: sin esto no hay datos para la vista del cliente (004) ni para la
administración (005). Es la frontera de seguridad de escritura: un token solo escribe en su proyecto
(principio IV).

**Independent Test**: con la base local, el seed de 001 y el token impreso, enviar payloads de prueba
y revisar la respuesta y las filas de historial, estado de specs, eventos y proyecto.

**Acceptance Scenarios**:

1. **Given** un token válido y un payload correcto con configuración, **When** se envía, **Then**
   responde con el id del envío guardado, la lista de specs actualizados y el número de eventos; la
   configuración y el estado de cada spec quedan guardados.
2. **Given** un token inexistente, revocado o ausente, **When** se envía, **Then** responde que no
   está autorizado y no guarda nada.
3. **Given** un token del proyecto A y una configuración que dice `proyecto: b`, **When** se envía,
   **Then** responde `403 project_mismatch` y no guarda nada.
4. **Given** un payload con un spec que no está en la configuración efectiva, **When** se envía,
   **Then** responde `400 unknown_spec` con la lista de ids y no guarda nada (decisión T25).
5. **Given** un proyecto sin configuración guardada y un payload sin configuración, **When** se
   envía, **Then** responde `400 missing_config`.
6. **Given** un payload que no cumple el formato, **When** se envía, **Then** responde
   `400 invalid_payload` con el detalle de qué campo falla.
7. **Given** un spec con 10 tareas guardadas, **When** llega con 12, **Then** se registra un evento
   de tareas agregadas (de 10 a 12); si llega con 8, uno de tareas quitadas.
8. **Given** un spec que estaba planeado (0 tareas) o nunca recibido, **When** llega con su primer
   `tasks.md` de 15 tareas, **Then** se registra un cambio de estado pero no un evento de tareas
   agregadas (decisión T22).
9. **Given** una etapa cuya fecha estimada cambia de un valor a otro o se quita en la configuración
   recibida, **When** se envía, **Then** se registra un evento de fecha ajustada con la fecha anterior
   y la nueva (o sin fecha); si la etapa no tenía fecha y ahora la tiene, no se registra nada (T42).
10. **Given** un spec técnico o con `detalle: false` cuyo envío trae el texto de sus tareas, **When**
    se guarda, **Then** el portal descarta ese texto (principio III).
11. **Given** más de 60 envíos con el mismo token en un minuto, **When** llega el siguiente, **Then**
    responde `429 rate_limited`.
12. **Given** un envío aceptado, **When** se revisa el token, **Then** su fecha de último uso quedó
    actualizada.
13. **Given** un proyecto activo, **When** llega una configuración con `estado: terminado`, **Then**
    el proyecto queda terminado con la fecha de cierre del envío; **When** después llega una con
    `estado: activo`, **Then** vuelve a activo y se borra la fecha de cierre (T41).
14. **Given** un proyecto cerrado por el comando de admin cuya configuración guardada dice `activo`,
    **When** llega una configuración que cambia otra cosa y sigue diciendo `activo`, **Then** el
    proyecto sigue terminado (T41).
15. **Given** un envío de más de 1 MB, **When** se envía, **Then** responde `413 payload_too_large`
    y no guarda nada (T43); si la cabecera `Content-Length` ya declara más de 1 MB, responde `413`
    antes de revisar el token (T45).
16. **Given** un token del proyecto A y un envío cuyo `project` es `b` (con o sin configuración),
    **When** se envía, **Then** responde `403 project_mismatch` y no guarda nada (T45).
17. **Given** un envío con más de 500 specs, un spec con más de 10 000 tareas, o textos de tareas que
    no coinciden con el conteo, **When** se envía, **Then** responde `400 invalid_payload` con el
    detalle y no guarda nada (T45).
18. **Given** una petición `GET` (o cualquier método distinto de `POST`) a `/api/ingest`, **When**
    llega, **Then** responde `405 method_not_allowed` en JSON con `Allow: POST` (T45).
19. **Given** una falla inesperada de la base al guardar, **When** se procesa un envío válido,
    **Then** responde `500 internal_error` en JSON y no guarda nada (T45).

---

### User Story 4 - El avance de una rama no retrocede al pasar por `main` (Priority: P1)

Quien desarrolla trabaja el spec `003-carrito` en su rama y hace push; el portal muestra 12 de 20
tareas. Después hace push a `main` con cambios que no tocan ese spec: el portal sigue mostrando 12 de
20. Cuando hace merge de la rama a `main` con el spec terminado, el portal muestra 20 de 20.

**Why this priority**: es el criterio de aceptación central de `docs/plan/specs-v1.md` y la razón de
la lógica de ramas. Si falla, el cliente ve avances que retroceden sin motivo.

**Independent Test**: prueba de integración con un repo de git de prueba y el portal local (o su
lógica de ingesta sobre una base de prueba), que simula los tres pushes y revisa el estado guardado
después de cada uno.

**Acceptance Scenarios**:

1. **Given** un push de la rama `003-carrito` con 12 de 20 tareas, **When** después llega un push de
   `main` que no cambia `specs/003-carrito/`, **Then** el estado guardado de `003-carrito` sigue en 12
   de 20 y en la rama `003-carrito`.
2. **Given** ese estado, **When** llega el push de `main` con el merge que deja 20 de 20, **Then** el
   estado guardado queda en 20 de 20, terminado, en la rama `main`.

---

### User Story 5 - Un repo de cliente adopta el portal en minutos (Priority: P2)

Quien desarrolla un proyecto nuevo copia tres archivos de `templates/` del portal a su repo: el
ejemplo de `.avances.yml`, el workflow de GitHub y el archivo único del CLI. Ajusta la configuración y
hace push. Mientras el proyecto no esté dado de alta en el portal (sin secreto `AVANCES_TOKEN`), el
workflow solo valida y queda en verde. Cuando el dueño da de alta el proyecto y carga el secreto, un
`push --all` manual desde el workflow carga todo lo acumulado.

**Why this priority**: es como llega el portal al primer proyecto de cliente (alrededor del 14 de
diciembre); el repo del cliente puede arrancar antes de que el portal esté en línea (decisión T27).

**Independent Test**: en un repo de prueba sin dependencias instaladas, copiar los tres archivos,
correr el archivo del CLI con Node 24 (`--version`, `validar`, `push --dry-run`) y revisar el workflow
contra §4.2.

**Acceptance Scenarios**:

1. **Given** un directorio sin `node_modules` ni `package.json`, **When** se corre el archivo del CLI
   con Node 24, **Then** `--version`, `validar` y `push --dry-run` funcionan.
2. **Given** el archivo del CLI, **When** se lee su primera línea de comentario, **Then** dice la
   versión del CLI y que se genera desde `packages/cli` y no se edita a mano; `--version` imprime esa
   misma versión.
3. **Given** el workflow de plantilla, **When** se revisa, **Then** coincide con §4.2: corre en push a
   cualquier rama y a mano con la opción `--all`, clona la historia completa, usa Node 24 y pasa el
   token, el commit anterior y la rama principal.
4. **Given** el ejemplo de `.avances.yml`, **When** se valida contra un repo con los specs que
   declara, **Then** pasa, y sus comentarios explican cada campo en español.
5. **Given** un cambio en el código del CLI sin regenerar el archivo único, **When** corren las
   verificaciones del monorepo, **Then** fallan y dicen cómo regenerarlo.

---

### User Story 6 - El portal reporta su propio avance (Priority: P3)

El repo del portal usa su propio CLI y su propio workflow: en cada push valida su `.avances.yml`
contra sus `specs/` y, cuando exista el proyecto `avances` en producción con su token, envía su
avance como cualquier proyecto de cliente.

**Why this priority**: prueba el flujo completo con un proyecto real y evita que el `.avances.yml` del
portal quede desactualizado; no bloquea a ningún cliente.

**Independent Test**: en el repo del portal, correr el CLI con `validar` y `push --dry-run`; revisar
que el workflow del portal corre el mismo archivo único que se entrega a los clientes.

**Acceptance Scenarios**:

1. **Given** el repo del portal, **When** se corre `validar` con su CLI, **Then** pasa: todo spec de
   `specs/` está en su `.avances.yml`.
2. **Given** el repo del portal sin el secreto `AVANCES_TOKEN`, **When** corre su workflow, **Then**
   valida y queda en verde sin enviar nada.

### Edge Cases

- **`tasks.md` con tareas dentro de bloques de código**: no cuentan (§3.1).
- **Subtareas con sangría**: cuentan como tareas (§3.1).
- **Marcas `[X]` mayúscula**: cuentan como hechas.
- **Spec con `tasks.md` vacío o sin tareas**: 0 tareas; estado `planned` (§3.3), fuera del %.
- **Carpeta de spec sin `spec.md`, `plan.md` ni `tasks.md`** (por ejemplo, solo notas): estado
  `defining`.
- **Carpeta en `specs/` que no parece un spec** (archivo suelto, carpeta oculta): solo cuentan los
  directorios directos de `specs/` que no empiezan con punto.
- **Spec cuya carpeta se borró en el diff**: aparece en el diff pero no se puede leer; no se envía y
  el CLI lo menciona como aviso. Su estado guardado no cambia (reiniciarlo es un comando de 005).
- **Texto de tarea que queda vacío tras la limpieza**: se muestra "Tarea técnica" (§3.2).
- **Línea de tarea muy larga** (hay líneas reales de más de 1000 caracteres): el texto limpio se
  recorta a 500 caracteres con `…` al final, y una fase de más de 300 se recorta igual; volver a
  limpiar no cambia nada (T44).
- **Envío del mismo commit dos veces** (por ejemplo, un workflow re-ejecutado): se guarda otro envío
  en el historial; el estado vigente queda igual y no se generan eventos nuevos porque nada cambió.
- **Dos ramas cambian `.avances.yml`**: gana la última configuración recibida (decisión T14).
- **Dos envíos simultáneos del mismo proyecto**: se acepta la condición de carrera de la decisión
  T21; el estado final es el del último en escribir.
- **Envío con `schemaVersion` distinto de 1**: `400 invalid_payload` con un mensaje que pide
  actualizar el archivo del CLI (T43).
- **Envío enorme** (un `tasks.md` gigante o un payload manipulado): más de 1 MB responde
  `413 payload_too_large` sin procesarlo (T43).
- **Proyecto con estado terminado que recibe un push**: se acepta y actualiza los specs (el proyecto
  terminado sigue visible, P13); su estado solo cambia si la configuración recibida cambia `estado`
  respecto de la guardada (T41).
- **Configuración que vuelve a decir `terminado` en un proyecto ya terminado**: no cambia la fecha
  de cierre, porque `estado` no cambió respecto de la guardada.
- **Primera configuración de un proyecto**: no genera eventos de fecha ajustada (no hay fechas
  anteriores); si dice `terminado`, cierra el proyecto.
- **Proyecto cerrado por admin antes de recibir su primera configuración**: la primera configuración
  con `estado: activo` lo reabre, porque no hay configuración guardada con la que comparar. Es
  coherente con T41 (gana el último cambio) y se acepta; el admin lo vuelve a cerrar o el repo declara
  `estado: terminado`.
- **`push --all` inicial**: cada spec recibido por primera vez genera un evento de cambio de estado
  (de "por iniciar" a su estado actual). Se guardan todos; 006 decide cómo mostrarlos.
- **Primer push a `main` de un repo nuevo** (commit anterior en ceros): la base es el punto de
  separación con `main`, que es el mismo commit, así que el diff sale vacío y no se envía nada. Por
  eso `templates/README.md` indica correr `push --all` la primera vez.
- **Spec quitado de `.avances.yml`**: no genera evento en la v1; su estado guardado se conserva y la
  vista no lo muestra porque ya no está en la configuración.
- **Rama principal distinta de `main`** (por ejemplo, `master`): el CLI la toma de la variable que
  pasa el workflow, luego de `origin/HEAD`, y solo al final usa `main`.
- **Clon superficial** (sin `fetch-depth: 0`): si el commit base no existe en el clon, se descarta y
  se sigue la cadena de respaldo de §4.1.
- **Token válido de un proyecto borrado o inexistente**: se trata como token inválido.

## Requirements *(mandatory)*

### Functional Requirements

**Lógica de dominio compartida (`packages/core`, principio VI)**

- **FR-001**: MUST existir una única validación de `.avances.yml` con todas las reglas de §2
  (formato de `proyecto`, etapas y specs obligatorios, ids únicos en todo el archivo, fechas ISO
  `YYYY-MM-DD` válidas, `tecnico: true` implica `detalle: false`, `estado` por defecto `activo`),
  con mensajes en español que indiquen la ruta del campo con error. La usan el CLI (sobre el YAML) y
  el portal (sobre la configuración recibida en el envío).
- **FR-002**: MUST existir una única validación del envío (payload de §5.1) que comparten el CLI (al
  construirlo) y el portal (al recibirlo).
- **FR-003**: El parser de `tasks.md` MUST cumplir §3.1: una tarea es una línea que, recortada,
  coincide con `- [ ] texto` o `- [x] texto` (`x` o `X`); guarda la fase (`## ...` más reciente);
  ignora bloques de código; cuenta subtareas con sangría.
- **FR-004**: La limpieza del texto de una tarea MUST cumplir §3.2 en su orden, con "Tarea técnica"
  cuando queda vacío, y MUST recortar a 500 caracteres con `…` (la fase, a 300), siendo idempotente
  (T44). MUST tener pruebas con al menos 15 líneas reales del formato de Spec Kit, incluida una de más
  de 1000 caracteres.
- **FR-005**: El estado de un spec MUST derivarse según la tabla de §3.3, a partir del conteo de
  tareas y de los archivos presentes.
- **FR-006**: El cálculo del porcentaje de spec, etapa y proyecto MUST cumplir §3.4: suma de tareas
  de specs `in_progress` y `done` (técnicos incluidos), redondeo hacia abajo, conteo junto al %,
  número de specs fuera del % por etapa, y "sin tareas contables" cuando el total es 0. 003 lo
  implementa y prueba; 004 lo muestra.
- **FR-007**: El cálculo de cambios entre el estado guardado y el recibido MUST producir los eventos
  de §5.1: tareas agregadas solo si el total sube y el anterior era mayor que 0 (T22), tareas
  quitadas si el total baja, cambio de estado si el estado cambia, y fecha ajustada por etapa cuando
  cambia de un valor a otro o se quita (no cuando una etapa recibe su primera fecha, T42). Cada
  evento MUST guardar el valor anterior y el nuevo. No hay eventos de alta o baja de specs en la v1.

**CLI (`packages/cli`)**

- **FR-008**: `avances validar` MUST validar `.avances.yml` contra los directorios de `specs/`:
  código 1 con la lista de specs sin entrada y los errores de formato; código 0 con avisos para
  entradas cuya carpeta no existe en la rama actual.
- **FR-009**: `avances push` MUST validar primero (mismas reglas que `validar`) y no enviar nada si
  hay errores.
- **FR-010**: `avances push` MUST elegir el commit base y los specs a enviar según §4.1, en este
  orden: `--base`; `GITHUB_EVENT_BEFORE` si no son ceros y el commit existe en el clon; el punto de
  separación con la rama principal (`AVANCES_DEFAULT_BRANCH`, luego `origin/HEAD`, luego `main`); y si
  no hay base posible, todos los specs.
- **FR-011**: `avances push` MUST enviar la configuración solo si `.avances.yml` cambió en el diff o
  con `--all` (decisión T14), y MUST NOT enviar nada (código 0) si ningún spec ni la configuración
  cambiaron.
- **FR-012**: El CLI MUST NOT incluir el texto de tareas de specs `tecnico: true` o `detalle: false`
  (principio III). Los textos que sí envía MUST ir limpios (§3.2).
- **FR-013**: `--all`, `--base <sha>`, `--dry-run` y `--version` MUST comportarse según §4.
  `--dry-run` imprime el envío y no contacta al portal.
- **FR-014**: Sin `AVANCES_TOKEN`, `avances push` MUST validar, avisar que no hay token y terminar con
  código 0 sin enviar. `AVANCES_URL` MUST tener como valor por defecto `https://avances.astel.mx`.
- **FR-015**: Ante `400 missing_config`, el CLI MUST terminar con código 1 y sugerir
  `avances push --all`. Ante cualquier otro rechazo del portal, MUST terminar con código 1 y mostrar
  el código y el mensaje del error. Ante fallas de red, `429` o `5xx`, MUST reintentar 2 veces con
  espera corta y, si sigue fallando, terminar con código 1 (decisión T40); los demás `4xx` no se
  reintentan.
- **FR-016**: Todo mensaje del CLI para personas MUST estar en español.

**Archivo único del CLI y plantillas (`templates/`)**

- **FR-017**: MUST generarse `templates/avances.mjs`: un solo archivo que corre con Node 24 sin
  `node_modules` ni instalación, cuya primera línea de comentario indica la versión del CLI y que se
  genera desde `packages/cli` (decisión T19). MUST existir una prueba que lo ejecute en un directorio
  sin dependencias.
- **FR-018**: Las verificaciones del monorepo MUST fallar si `templates/avances.mjs` no corresponde
  al código actual del CLI, con un mensaje que diga cómo regenerarlo.
- **FR-019**: MUST existir `templates/github-workflow.yml` igual a §4.2 y `templates/avances.yml` con
  un ejemplo comentado en español de todos los campos de §2. `templates/README.md` MUST explicar en
  español cómo adoptarlos en un repo de cliente (qué copiar, dónde, qué secreto crear y cómo cargar
  lo acumulado con `--all`).

**Ingesta en el portal (`POST /api/ingest`, §5.1)**

- **FR-020**: El portal MUST autenticar cada envío con `Authorization: Bearer <token>`, comparando el
  hash SHA-256 del token con los tokens no revocados; un token ausente, inválido o revocado MUST
  rechazarse con `401 unauthorized` sin guardar nada (T43).
- **FR-021**: El portal MUST limitar los envíos a 60 por minuto por token con el limitador de §9 y
  responder `429 rate_limited` al excederlo.
- **FR-022**: El portal MUST rechazar sin guardar nada, con el código de §5.1 y en el orden de §5.1
  (T45): formato inválido o fuera de los límites del envío (`400 invalid_payload`, con detalle),
  proyecto del envío o de la configuración distinto al del token (`403 project_mismatch`), spec fuera
  de la configuración efectiva (`400 unknown_spec`, con la lista) y falta de configuración
  (`400 missing_config`).
- **FR-023**: La configuración efectiva MUST ser la del envío si viene; si no, la última guardada del
  proyecto.
- **FR-024**: El portal MUST calcular todo antes de escribir y MUST escribir en un solo paso atómico
  (decisión T21): el envío completo en el historial; la nueva configuración, el estado del proyecto y
  su fecha de cierre si vino configuración; el estado vigente de cada spec recibido (estado, conteos,
  textos de tareas permitidos, archivos presentes, rama, commit, envío de origen y fecha); los
  eventos; y la fecha de último uso del token.
- **FR-025**: El portal MUST recalcular el estado de cada spec y volver a limpiar los textos de
  tareas con la lógica compartida, sin confiar en lo que calculó el CLI, y MUST descartar los textos
  de specs técnicos o con `detalle: false`.
- **FR-026**: La respuesta exitosa MUST ser `200` con el id del envío guardado, la lista de specs
  actualizados y el número de eventos creados. Todas las respuestas, incluidos los errores, MUST ser
  JSON con la forma de errores de §5 y llevar `X-Robots-Tag: noindex`: también `405
  method_not_allowed` para métodos distintos de `POST` y `500 internal_error` ante una falla
  inesperada, sin guardar nada (T45).
- **FR-027**: El portal MUST rechazar envíos de más de 1 MB con `413 payload_too_large` sin
  procesarlos (por la cabecera antes de autenticar y por los bytes leídos después, T45), y un
  `schemaVersion` distinto de 1 con `400 invalid_payload` y un mensaje que pida actualizar el archivo
  del CLI (T43). MUST aplicar los límites del envío de §5.1: a lo más 500 specs, 10 000 tareas por
  spec, y textos de tareas que coincidan con el total y las hechas (T45).

**Auto-reporte del portal**

- **FR-028**: El repo del portal MUST tener un workflow que corra el archivo único del CLI de
  `templates/` con `push` en cada push, con la misma lógica que el workflow de plantilla; sin el
  secreto `AVANCES_TOKEN` solo valida.
- **FR-029**: El `.avances.yml` del portal MUST pasar `validar` contra sus `specs/` al cerrar este
  spec, y `push --all --dry-run` sobre el repo del portal MUST producir un envío que cumple el
  esquema (sus `tasks.md` reales tienen líneas de más de 500 caracteres).

**Límites de alcance**

- **FR-030**: Este spec MUST NOT implementar los comandos `admin` del CLI ni `/api/admin` (005), la
  vista del cliente (004) ni la autenticación por correo (002). MUST NOT crear migraciones nuevas: usa
  las tablas de §6 que creó 001.

**Estado del proyecto**

- **FR-031**: Una configuración recibida MUST cambiar el estado del proyecto solo si su `estado` es
  distinto del de la configuración guardada antes (o si no había configuración guardada). Pasar a
  terminado fija la fecha de cierre a la de recepción; pasar a activo la borra (decisión T41). El
  comando de admin de 005 escribe los mismos campos: gana el último cambio.

### Key Entities *(include if feature involves data)*

Todas existen desde 001 (§6); este spec es el primero que las escribe en producción.

- **Configuración del proyecto** (`.avances.yml`): proyecto, estado, etapas en orden con fecha
  estimada opcional, specs por etapa con título, `tecnico` y `detalle`, y pendientes del cliente. Se
  guarda la última recibida en el proyecto.
- **Envío (snapshot)**: cada envío aceptado, completo, con rama, commit, commit base y fecha de
  recepción. Es el historial.
- **Estado de spec**: el último estado conocido de cada spec de un proyecto, venga de la rama que
  venga: estado, total y hechas, textos de tareas (solo si el spec los muestra), archivos presentes,
  rama, commit y envío de origen.
- **Evento**: cambio relevante detectado al recibir un envío: tareas agregadas, tareas quitadas,
  cambio de estado (por spec) y fecha ajustada (por etapa), con el valor anterior y el nuevo.
- **Token de ingesta**: credencial de un proyecto; se guarda su hash, su prefijo y su último uso.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un repo de cliente nuevo queda reportando (workflow en verde, validando) en menos de 15
  minutos copiando 3 archivos de `templates/` y sin instalar dependencias.
- **SC-002**: El 100 % de los casos de §3 (al menos 15 líneas reales de `tasks.md`, los cinco
  estados de spec, % con specs sin tareas, técnicos y redondeo) tienen una prueba que pasa.
- **SC-003**: En la prueba de dos pushes (rama del spec y luego `main` sin cambios en ese spec), el
  avance guardado nunca retrocede; tras el merge queda en su estado final.
- **SC-004**: El 0 % de los envíos de specs técnicos o con `detalle: false` contiene texto de
  tareas, y el 0 % de los guardados en el portal lo conserva aunque llegue.
- **SC-005**: El 100 % de los envíos rechazados (token inválido, proyecto ajeno, spec desconocido,
  formato inválido, sin configuración, límite excedido, más de 1 MB, método no permitido, falla
  interna) deja la base exactamente igual que antes.
- **SC-006**: Un `.avances.yml` con un spec faltante hace fallar `validar` y `push` con la lista
  completa de faltantes en el 100 % de los casos.
- **SC-007**: Un spec que pasa de planeado a en desarrollo no genera aviso de tareas agregadas; uno
  que pasa de 10 a 12 tareas sí, con "de 10 a 12".
- **SC-008**: El archivo único del CLI corre en un directorio sin dependencias y las verificaciones
  del monorepo detectan el 100 % de las veces que quedó desactualizado.
- **SC-009**: `check`, `test` y `lint` en verde al cerrar el spec, y el `.avances.yml` del portal
  pasa `validar`.

## Assumptions

- 001 está en `main` y desplegado; el esquema de §6, el seed local (con su token de ingesta), el
  binding `INGEST_RATE_LIMITER` y las cabeceras de seguridad ya existen. Este spec no agrega
  migraciones.
- Las altas de proyectos y tokens en producción llegan con 005. Hasta entonces, el portal se prueba
  con el seed local y los repos de cliente solo validan (sin `AVANCES_TOKEN`).
- El estado de un spec guardado no se borra al quitarlo de la configuración ni al borrar su carpeta;
  la vista (004) se arma a partir de la configuración vigente, así que un spec fuera de ella no se
  muestra (clarificación 4). Reiniciar el estado de un spec es un comando de 005.
- `full: true` en el envío (`--all`) solo se registra en el historial: no borra estados de specs que
  no vinieron.
- Las etapas se identifican por su nombre: renombrar una etapa no genera evento de fecha ajustada.
- La fecha de un envío que cuenta para el portal es la de recepción, no la que declara el CLI.
- La herramienta para generar el archivo único del CLI es una dependencia de desarrollo del monorepo
  (no un servicio externo, principio IX); se elige en el plan.
- El workflow de plantilla usa las versiones de acciones de §4.2; el plan verifica que existan.
