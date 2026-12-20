# Feature Specification: Conexión del repositorio con GitHub

**Feature Branch**: `009-conexion-github`

**Created**: 2026-12-14

**Status**: Draft (pendiente de aprobación del dueño). Clarify 2026-12-14 (T100 a T105); plan T106 a
T119; correcciones de la revisión del plan, T120 a T130.

**Tareas**: 54 en `tasks.md`.

**Input**: Pedido del dueño (2026-12-14): "El proceso del token de ingesta es burocrático y confuso; un
desarrollador con GitHub debe poder dar acceso a sus repos y elegir qué repo conecta con qué proyecto,
con el mínimo de pasos." Diseño elegido por el dueño: "B + actual": una GitHub App en modelo pull (el
desarrollador instala la App y elige repos en la pantalla de GitHub; en el portal se asigna repo →
proyecto; en cada push el webhook avisa y el portal lee `.avances.yml` y `specs/*/tasks.md` con un
token de instalación). El método actual (workflow + CLI + token de ingesta) se conserva como
alternativa y no se rompe. OIDC queda fuera de este spec.

**Etapa en `.avances.yml`**: Mejoras. **Nivel de implementación**: Alto (seguridad: firmas, llaves y
acceso de lectura a repos privados). **Agente**: Claude Code, Opus 5.5 · `high` (decidido por el
dueño); revisión independiente Opus 5.5 · `high`. **Depende de**: 003-ingesta (reglas de cálculo,
eventos y validación), 005-admin y 007-admin-web (página de administración), todos integrados y
desplegados. **En paralelo con**: ninguno.

## Contexto

Hoy, para que un repo reporte su avance, alguien tiene que: generar un token de ingesta en `/admin`,
guardarlo como secreto `AVANCES_TOKEN` en GitHub, copiar el workflow `.github/workflows/avances.yml` y
el archivo `.github/avances.mjs` al repo, y hacer un primer `push --all` a mano. Son cinco pasos en
dos sitios, con un secreto que se copia a mano y archivos que hay que actualizar cuando cambia el CLI.

Con este spec, el camino corto es: el desarrollador instala la App "Avances" en su cuenta u
organización de GitHub y elige los repos (pantalla de GitHub, sin copiar nada); el administrador abre
el proyecto en `/admin`, elige el repo de una lista y confirma. El portal lee el avance completo en ese
momento y, después, cada push lo actualiza solo. En el repo solo hace falta `.avances.yml` y la
carpeta `specs/` que Spec Kit ya crea.

El portal lee el repo; el repo ya no le envía nada. Por eso cambia la regla de producto 3: el portal
recibe de GitHub el texto completo de las tareas y debe descartar, antes de guardar, el de los specs
técnicos o con `detalle: false` (ver Assumptions: "lo que no se muestra no se guarda").

Las reglas de cálculo, estado, eventos, validación y límites son las de `/api/ingest`
(`docs/contexto/especificacion-tecnica.md` §2, §3, §4.1 y §5.1): un repo conectado y uno que envía
con el CLI producen el mismo avance para el mismo contenido.

Contratos que aplica: especificación técnica §2 (`.avances.yml`), §3 (lectura de specs), §4.1 (qué
specs se leen en cada push), §5.1 (validación, orden y procesamiento de la ingesta), §6 (base de
datos, migraciones solo aditivas), §9 (configuración del Worker y secretos), §10 (`/admin`) y §11
(seguridad). Decisiones T21 (escritura atómica), T41 a T45 (estado, eventos, límites), T60 (servicios
de administración desde form actions), T80 a T84 (página `/admin`). Reglas de producto 1 a 6 de
`AGENTS.md`, con la regla 3 ajustada por este spec.

## Clarifications

### Session 2026-12-14

- Q: Con la App, ¿la regla 3 pasa de "lo que no se muestra no se envía" a "lo que no se muestra no se
  guarda"? → A: Sí. En modo App el portal lee, cuenta y descarta el texto de las tareas de specs
  `tecnico: true` o `detalle: false` antes de guardar; en modo token la regla sigue igual. Se ajustan
  `AGENTS.md` y la constitución (principio III). Decisión T100.
- Q: ¿Quién asigna un repo a un proyecto y hace falta login con GitHub? → A: El modelo es "cada
  desarrollador monta su propio portal" (instancia propia, open source) y es su admin. Cualquiera con
  permiso en GitHub instala la App y elige repos; solo un admin del portal asigna repo → proyecto. Sin
  login con GitHub en el portal y sin secreto de OAuth. Un portal compartido por muchos
  desarrolladores queda fuera. Decisión T101.
- Q: ¿Qué lee el portal en cada push y al conectar? → A: Las equivalencias de §4.1: push normal = specs
  cambiados desde el commit anterior; rama nueva o push forzado = specs que difieren de la rama
  principal; borrado de rama o etiqueta = nada (el admin usa "Reiniciar spec" si hace falta); al
  conectar (y en "Volver a leer todo") = rama principal completa, como `push --all`. Los specs que solo
  viven en otras ramas aparecen con su siguiente push. Decisión T102.
- Q: ¿Pueden convivir token de ingesta y repo conectado, y qué pasa con el avance en las bajas? → A:
  Conviven, con aviso en la página del proyecto que sugiere revocar el token si ya no se usa.
  Desconectar, desinstalar la App o quitarle el repo conservan el avance guardado; la conexión queda
  "sin acceso" y se reactiva sola (con lectura completa de la rama principal) si vuelve el acceso al
  mismo repo. Decisión T103.
- Q: ¿La lectura tras el aviso corre en segundo plano en el mismo Worker o con Cloudflare Queues? →
  A: En el mismo Worker (`waitUntil`), sin servicio nuevo. La falla queda visible en `/admin` y,
  después de una lectura fallida, la siguiente lectura de esa conexión (por push o por el botón) es
  completa ("autocurado"). Queues queda como mejora posible. Decisión T104.
- Q: ¿Cómo registra cada instancia su App de GitHub y quién carga los secretos? → A: Con una guía
  manual en español (valores exactos, permisos, eventos, URLs y comandos). La llave privada y el
  secreto del webhook los carga el dueño de cada instancia con `wrangler secret put` en su terminal;
  nunca pasan por el repo ni por un chat. El id y el nombre corto de la App no son secretos. Sin
  asistente de registro (manifest) en este spec. Decisión T105.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar un repo a un proyecto (Priority: P1)

Un desarrollador instala la App de Avances en su cuenta u organización de GitHub y elige a qué repos
le da acceso (todo en la pantalla de GitHub). Después, el administrador abre el proyecto en
`/admin/proyectos/[slug]`, ve en una lista los repos a los que la App tiene acceso y que todavía no
están conectados, elige uno y confirma. El portal lee en ese momento la rama principal completa del
repo (como hoy `push --all`) y el cliente ve el avance al entrar.

**Why this priority**: Es el cambio que pidió el dueño: quitar el token, el secreto, el workflow y el
bundle del camino normal. Sin esta historia no hay nada que mejorar.

**Independent Test**: Con la App instalada en un repo de prueba con `.avances.yml` y dos specs, el
administrador conecta el repo al proyecto `demo` desde `/admin` y, sin ningún otro paso, `/p/demo`
muestra los dos specs con su porcentaje y conteo.

**Acceptance Scenarios**:

1. **Given** la App instalada con acceso al repo `acme/tienda`, que tiene `.avances.yml` con
   `proyecto: tienda` y `specs/001-setup/tasks.md` con 2 de 4 tareas marcadas, **When** el
   administrador conecta `acme/tienda` al proyecto `tienda`, **Then** la página muestra el repo como
   conectado, el portal guarda la configuración y el estado de `001-setup` (50 % · 2 de 4 tareas) y la
   vista del cliente lo muestra.
2. **Given** el proyecto `tienda` sin repo conectado, **When** el administrador abre su página,
   **Then** ve el enlace para instalar la App en GitHub y una explicación corta de los dos pasos
   (instalar y elegir repos en GitHub; asignar aquí).
3. **Given** un repo ya conectado a otro proyecto, **When** el administrador abre la lista de repos de
   un proyecto distinto, **Then** ese repo no aparece como disponible (un repo alimenta un solo
   proyecto).
4. **Given** un repo cuyo `.avances.yml` dice `proyecto: otra-cosa`, **When** el administrador lo
   conecta al proyecto `tienda`, **Then** la conexión se guarda pero la lectura se rechaza sin guardar
   avance, y la página dice en español que el `proyecto` del archivo no coincide con el identificador
   `tienda`.
5. **Given** un repo sin `.avances.yml` o con uno inválido, o con una carpeta de `specs/` sin entrada
   en el archivo, **When** se conecta, **Then** no se guarda avance y la página muestra el problema
   con el mismo detalle que daría `avances validar`.
6. **Given** un viewer (cliente) con sesión, **When** intenta cualquier acción de conexión,
   **Then** recibe el mismo 404 que un proyecto inexistente y no cambia nada.

---

### User Story 2 - El avance se actualiza solo con cada push (Priority: P1)

Con el repo conectado, el desarrollador trabaja como siempre con Spec Kit: marca tareas en
`tasks.md`, hace commit y push a cualquier rama. GitHub avisa al portal y este lee solo los specs que
cambiaron en ese push, con la misma lógica de ramas de hoy, y actualiza el avance y los avisos.

**Why this priority**: Sin actualización automática, conectar el repo solo sirve una vez. Es la mitad
del valor de la historia 1.

**Independent Test**: Con el repo conectado, marcar una tarea en `specs/001-setup/tasks.md` en la rama
`001-setup` y hacer push; en menos de un minuto `/p/demo` muestra el nuevo conteo, sin tocar nada más.

**Acceptance Scenarios**:

1. **Given** un repo conectado y `001-setup` en 2 de 4, **When** se hace push a la rama `001-setup`
   con una tarea más marcada, **Then** el portal guarda 3 de 4 para ese spec y no toca los demás.
2. **Given** un push que solo cambia archivos fuera de `specs/` y `.avances.yml`, **When** llega el
   aviso, **Then** el portal no guarda nada nuevo.
3. **Given** un push que cambia `.avances.yml` (por ejemplo, la fecha de una etapa), **When** llega el
   aviso, **Then** el portal guarda la nueva configuración y registra el evento de fecha ajustada con
   las mismas reglas de hoy (T42).
4. **Given** una rama nueva creada desde `main` con un spec nuevo, **When** se hace su primer push,
   **Then** el portal lee los specs que difieren de la rama principal (misma regla que el CLI cuando no
   hay commit anterior).
5. **Given** un push forzado (force-push) a una rama, **When** llega el aviso, **Then** el portal lee
   los specs que difieren de la rama principal, no los del historial reescrito.
6. **Given** que se borra una rama, o se hace push de una etiqueta (tag), **When** llega el aviso,
   **Then** el portal no cambia nada (igual que hoy: el workflow solo corre en pushes a ramas).
7. **Given** que GitHub entrega dos veces el mismo aviso, **When** llega el segundo, **Then** el
   portal lo reconoce y no lo procesa otra vez.
8. **Given** un aviso sin firma, con firma inválida o de un repo no conectado, **When** llega,
   **Then** el portal no lee nada ni guarda avance; las firmas inválidas se rechazan.
9. **Given** un spec con `tecnico: true` o `detalle: false`, **When** el portal lo lee, **Then** guarda
   su estado y su conteo, pero nunca el texto de sus tareas.

---

### User Story 3 - Ver el estado de la conexión y corregir problemas (Priority: P2)

El administrador ve en la página del proyecto qué repo está conectado, cuándo fue la última lectura
(fecha, rama y commit) y si la última falló, con un mensaje claro en español (archivo inválido,
proyecto que no coincide, spec sin entrada, sin acceso al repo, GitHub no respondió). Puede pedir
"Volver a leer todo" para cargar la rama principal completa otra vez.

**Why this priority**: Con el método actual, un error deja el workflow en rojo en GitHub y el
desarrollador lo ve. Con la App el error ocurre dentro del portal: si no se muestra, nadie se entera
y el avance queda viejo sin aviso (contra la regla de transparencia).

**Independent Test**: Romper `.avances.yml` en el repo y hacer push; la página del proyecto muestra la
falla con su causa; arreglarlo y pulsar "Volver a leer todo" deja el avance al día.

**Acceptance Scenarios**:

1. **Given** una lectura correcta, **When** el administrador abre el proyecto, **Then** ve el repo,
   la fecha y hora de la última lectura (hora de México, como T52), la rama y el commit corto.
2. **Given** que la última lectura falló, **When** abre el proyecto, **Then** ve la causa en español y
   la fecha del intento; el avance guardado antes se conserva y el cliente sigue viéndolo.
3. **Given** un repo conectado, **When** el administrador pulsa "Volver a leer todo", **Then** el
   portal lee la rama principal completa y actualiza el avance con las reglas de un `push --all`.

---

### User Story 4 - Desconectar y cambios de acceso en GitHub (Priority: P2)

El administrador puede desconectar un repo de un proyecto (con la pantalla de confirmación de T81).
Si en GitHub alguien desinstala la App o le quita el acceso a un repo, el portal lo refleja: la
conexión queda "sin acceso" y deja de leer. En todos los casos el avance ya guardado se conserva.

**Why this priority**: Quitar acceso tiene que ser tan fácil y seguro como darlo; el desarrollador o
el cliente controlan sus repos desde GitHub.

**Independent Test**: Desconectar un repo desde `/admin` y hacer push en el repo; el avance no cambia
y la lista de repos disponibles vuelve a mostrarlo.

**Acceptance Scenarios**:

1. **Given** un repo conectado, **When** el administrador pulsa "Desconectar", **Then** ve una
   pantalla que nombra el repo y la consecuencia (los pushes dejan de actualizar el avance; lo
   guardado se conserva) y solo al confirmar se desconecta.
2. **Given** un repo desconectado, **When** se hace push, **Then** el portal no lee nada.
3. **Given** que en GitHub se quita el repo de la instalación o se desinstala la App, **When** el
   portal se entera, **Then** la página del proyecto muestra la conexión "sin acceso" con la
   explicación de cómo devolverlo, y el avance guardado no cambia.
4. **Given** una conexión "sin acceso", **When** en GitHub se vuelve a dar acceso al mismo repo bajo
   la misma cuenta dueña, **Then** la conexión vuelve a quedar activa con una lectura completa
   pendiente, que ocurre con el siguiente push o con «Volver a leer todo».
5. **Given** una conexión, **When** el repo aparece bajo otra cuenta dueña, **Then** la conexión queda
   "sin acceso", la página explica que el repo cambió de cuenta y el administrador tiene que
   desconectar y volver a conectar.

---

### User Story 5 - El método con token sigue funcionando (Priority: P3)

Los proyectos que ya envían con el workflow, el CLI y el token de ingesta (como el propio portal)
siguen igual, sin cambiar nada en sus repos. Un proyecto puede tener a la vez token y repo conectado.

**Why this priority**: Es una restricción del dueño ("no se rompe"); no agrega valor nuevo, pero su
falla rompería producción.

**Independent Test**: Con este spec desplegado, el workflow del propio portal envía con su token y
`/p/avances` se actualiza como antes; todas las pruebas de `/api/ingest` siguen en verde sin cambios.

**Acceptance Scenarios**:

1. **Given** un proyecto con token y sin repo conectado, **When** el workflow envía, **Then** la
   respuesta y el resultado son los mismos que antes de este spec.
2. **Given** un proyecto con token y con repo conectado, **When** llegan avisos por los dos caminos
   para el mismo push, **Then** el avance final es el mismo que con uno solo, y la página del proyecto
   avisa que el proyecto recibe avance por dos caminos y sugiere revocar el token si ya no se usa.

---

### User Story 6 - Instalar el portal en otra cuenta (instancia propia) (Priority: P2)

Quien publique su propia instancia del portal (proyecto open source) registra su propia App de GitHub
siguiendo una guía, carga sus secretos en Cloudflare y la conexión funciona en su dominio. Si una
instancia no tiene la App configurada, el portal funciona como antes y no muestra la opción de
conectar con GitHub.

**Why this priority**: Es la forma en que otros desarrolladores adoptan Avances (T101): cada uno monta
su instancia con su propia App. No bloquea el uso en Astel, por eso va después de las historias 1 y 2.

**Independent Test**: En local, sin los secretos de la App, `/admin/proyectos/demo` no muestra la
sección de GitHub y el aviso de GitHub responde sin procesar nada; con los secretos de una App de
prueba, el flujo de la historia 1 funciona.

**Acceptance Scenarios**:

1. **Given** una instancia sin la App configurada, **When** el administrador abre un proyecto,
   **Then** solo ve el método con token, y el aviso de GitHub no procesa nada.
2. **Given** la guía de registro, **When** alguien la sigue en su propia cuenta de GitHub, **Then**
   obtiene una App con los permisos y eventos mínimos (lectura de contenido y metadatos; avisos de
   push e instalación) y sabe qué secretos cargar y con qué comando, sin que pasen por el repo ni por
   un chat.

---

### Edge Cases

- **Un repo para dos proyectos**: no se permite; el repo deja de aparecer como disponible al
  conectarse. Un proyecto tiene a lo más un repo conectado.
- **Repo renombrado**: la conexión se identifica por el identificador numérico del repo, no por su
  nombre; sigue funcionando y la página muestra el nombre nuevo.
- **Repo transferido a otra cuenta**: la conexión queda "sin acceso" (`owner_changed`) y el admin
  reconecta (T123).
- **Enlaces simbólicos y submódulos**: un `.avances.yml` o `tasks.md` que sea enlace, o una carpeta de
  `specs/` que sea enlace o submódulo, hacen fallar la lectura con un error visible; no se adivina ni
  se omite (T122).
- **Muchos specs**: con más de 150 specs, la lectura completa no corre tras un aviso; queda pendiente
  con un error visible y el admin la lanza con «Volver a leer todo» (T125).
- **Cuenta con nombre parecido**: alguien puede instalar la App en una cuenta que imita a otra; la
  lista muestra cuenta y tipo de forma destacada. No hay lista de cuentas permitidas en este spec
  (riesgo aceptado, T124).
- **Reenvío manual de un aviso viejo** después de una lectura más nueva: guarda el estado viejo; la
  siguiente lectura lo corrige (riesgo aceptado, T126).
- **Rama principal cambiada en GitHub** (de `master` a `main`): las lecturas usan la rama principal
  vigente que informa GitHub en cada aviso.
- **Repo vacío o sin `specs/`**: la lectura se registra como fallida con un mensaje claro si falta
  `.avances.yml`; con `.avances.yml` y sin specs, se guarda la configuración y no hay avance de specs.
- **Repo enorme o con demasiados specs o tareas**: se aplican los mismos límites que a la ingesta
  (500 specs, 10 000 tareas por spec, textos recortados como §3.2); si se exceden, la lectura falla
  con el motivo y no se guarda nada.
- **GitHub no responde o limita las peticiones**: la lectura falla, se registra la causa y el avance
  guardado no cambia; la siguiente lectura (push o "Volver a leer todo") es completa y lo corrige
  (T104).
- **Dos pushes casi simultáneos**: una lectura en curso no obliga a la segunda a leer todo (T120).
- **Dos pushes seguidos a la misma rama**: se aceptan las dos lecturas; si terminan en desorden puede
  quedar por un momento el estado del push anterior, y el siguiente push lo corrige (mismo riesgo
  aceptado en T21 para la ingesta).
- **Push con muchos commits o muchos archivos**: el portal determina los specs cambiados comparando
  el commit anterior con el nuevo, no por la lista parcial de commits del aviso.
- **Aviso de un repo que la App ve pero no está conectado**: se ignora sin leer nada.
- **Instalación nueva de alguien ajeno**: cualquiera puede instalar una App pública en sus repos; eso
  solo hace que sus repos aparezcan en la lista del administrador, que decide si conecta alguno. No da
  acceso al portal a nadie.
- **Proyecto terminado**: se sigue leyendo igual que hoy acepta envíos con token; el estado lo cambia
  `estado` en `.avances.yml` o el administrador (T41).
- **Llave de la App rotada o inválida**: todas las lecturas fallan con un mensaje que dice que la App
  no está bien configurada en el portal; nada se guarda.
- **Secreto del aviso rotado**: los avisos firmados con el secreto anterior se rechazan hasta que
  coincidan; la página del proyecto lo deja ver como lecturas que no llegan.

## Requirements *(mandatory)*

### Functional Requirements

**Conexión (administración)**

- **FR-001**: La página `/admin/proyectos/[slug]` MUST mostrar una sección "Repositorio de GitHub" con
  el estado de la conexión del proyecto: sin conectar, conectado (repo, última lectura) o sin acceso.
- **FR-002**: Sin conexión, la sección MUST ofrecer el enlace para instalar la App en GitHub y la lista
  de repos a los que la App tiene acceso y que no están conectados a ningún proyecto, mostrando la
  cuenta dueña y su tipo (usuario u organización) de forma destacada y el nombre completo de cada
  repo.
- **FR-003**: El administrador MUST poder conectar un repo de esa lista al proyecto; al conectar, el
  portal MUST leer la rama principal completa (equivalente a `push --all`).
- **FR-004**: Un repo MUST estar conectado a lo más a un proyecto, y un proyecto MUST tener a lo más un
  repo conectado.
- **FR-005**: El administrador MUST poder desconectar el repo con la pantalla de confirmación de T81;
  desconectar no borra el avance guardado.
- **FR-006**: El administrador MUST poder pedir "Volver a leer todo" sobre un repo conectado.
- **FR-007**: Toda acción y lectura de esta sección MUST exigir sesión de administrador con las mismas
  reglas de `/admin` (T80, `requireAdmin` en cada `load` y form action); un viewer recibe el 404 de
  siempre y sin sesión se redirige a `/login`.
- **FR-008**: Si la instancia no tiene la App configurada, la sección MUST no mostrarse y el resto de
  `/admin` MUST funcionar igual.

**Avisos de GitHub (webhook)**

- **FR-009**: El portal MUST recibir los avisos de GitHub en una ruta propia que no usa sesión, y MUST
  verificar la firma de cada aviso con el secreto del webhook sobre el cuerpo exacto recibido, en
  tiempo constante, antes de interpretarlo. Sin firma o con firma inválida: rechazo sin leer nada.
- **FR-010**: El portal MUST responder a GitHub dentro del plazo que GitHub exige y MUST reconocer
  avisos repetidos por su identificador de entrega para no procesarlos dos veces.
- **FR-011**: El portal MUST procesar los avisos de push a ramas de repos conectados y activos, e
  ignorar sin efecto los de etiquetas, los de borrado de rama y los de repos no conectados.
- **FR-012**: El portal MUST procesar los avisos de instalación y de cambio de repos de una
  instalación para mantener la lista de repos disponibles y marcar "sin acceso" las conexiones cuyo
  repo dejó de estar disponible; cuando el acceso vuelve bajo la misma cuenta dueña, la conexión se
  reactiva y queda pendiente una lectura completa (no se lee en ese momento); bajo otra cuenta queda
  sin acceso hasta que el admin reconecte.
- **FR-013**: Las respuestas de la ruta de avisos MUST llevar las cabeceras de seguridad del portal
  (`X-Robots-Tag: noindex` incluida) y no revelar si un repo está conectado.

**Lectura del repo**

- **FR-014**: En cada push procesado, el portal MUST decidir qué specs leer con la lógica de ramas de
  §4.1 aplicada al aviso (T102): base = commit anterior del push; rama nueva o push forzado =
  diferencia con la rama principal; sin base posible = todo; borrado de rama o etiqueta = nada.
  Cuando hay algo que leer, `detalle`, `tecnico` y la cobertura salen del `.avances.yml` del commit
  nuevo; la config se envía a guardar solo si ese archivo cambió o la lectura es completa (T14, T121).
- **FR-015**: El portal MUST leer solo `.avances.yml` y los archivos de `specs/` necesarios para
  calcular el estado (`spec.md`, `plan.md`, `tasks.md` de cada spec); nunca otros archivos del repo.
- **FR-016**: El portal MUST calcular el estado de cada spec, sus tareas, la limpieza de textos y los
  eventos con la misma lógica de dominio de `packages/core` que usa el CLI, y guardar con las mismas
  reglas de `/api/ingest` (validación de la config, cobertura de `specs/`, `proyecto` igual al
  identificador del proyecto, límites, un solo `batch` atómico, eventos de T41 y T42). Para el mismo
  contenido, el resultado guardado MUST ser igual al de un envío con el CLI.
- **FR-017**: Antes de guardar, el portal MUST descartar el texto de las tareas de los specs
  `tecnico: true` o `detalle: false` según la config efectiva; solo guarda su estado y conteo.
- **FR-018**: Una lectura que falla por cualquier motivo MUST no guardar nada del avance y MUST dejar
  registrado en la conexión el motivo (en español, sin datos sensibles) y la fecha.
- **FR-018a**: Si la última lectura de una conexión falló (con error, o sin terminar pasados 45 s), la siguiente lectura de esa conexión (por
  push o por "Volver a leer todo") MUST ser completa, de la rama principal, aunque el push haya
  cambiado pocos specs; después, el push que la disparó se procesa normalmente (T104).
- **FR-019**: Cada lectura correcta MUST quedar en el historial de envíos (`snapshots`) con su rama y
  commit, igual que un envío con token, distinguiendo que vino de la conexión con GitHub.

**Credenciales y seguridad**

- **FR-020**: La llave privada de la App y el secreto del webhook MUST vivir solo como secretos del
  Worker (cargados por el dueño con `wrangler secret put`), nunca en el repo, en la base de datos ni en
  los registros.
- **FR-021**: Los permisos de la App MUST ser los mínimos: lectura de contenido y de metadatos de los
  repos elegidos, y los eventos de push e instalación. El token de instalación MUST pedirse limitado
  al repo que se va a leer y con permiso de solo lectura, y no se guarda en la base de datos.
- **FR-022**: Los repos se identifican por su id numérico y las instalaciones por su id; los nombres
  solo se muestran. Si al leer por nombre GitHub devuelve un id distinto, la conexión queda sin
  acceso.

**Compatibilidad**

- **FR-023**: `/api/ingest`, el CLI, el workflow de plantilla y los tokens de ingesta MUST funcionar
  exactamente igual; sus pruebas existentes siguen en verde sin cambios de comportamiento.
- **FR-024**: Si un proyecto tiene tokens vigentes y repo conectado a la vez, los dos caminos MUST
  funcionar y la página del proyecto MUST avisarlo con la sugerencia de revocar el token que ya no se
  use.
- **FR-025**: Las migraciones MUST ser solo aditivas.

**Documentación**

- **FR-026**: MUST existir una guía en español para registrar la App de GitHub de una instancia
  (permisos, eventos, URLs, qué secretos y variables cargar y con qué comandos) y una guía corta para
  el desarrollador ("instalar la App y elegir repos"), y la ayuda de `/admin` (008) MUST explicar el
  método nuevo y el anterior.
- **FR-027**: `AGENTS.md`, la constitución y la especificación técnica MUST reflejar la regla 3
  ajustada y los contratos nuevos (ruta de avisos, tablas, secretos, lectura), en el mismo cambio.

### Key Entities

- **Instalación de GitHub**: la App instalada en una cuenta u organización. Datos: id de instalación,
  cuenta (nombre y tipo), si está activa o suspendida, fecha.
- **Repo disponible**: un repo al que una instalación da acceso. Datos: id del repo, nombre completo,
  instalación a la que pertenece.
- **Conexión**: un repo asignado a un proyecto. Datos: proyecto, id del repo, nombre completo vigente,
  instalación, estado (activa, sin acceso), quién y cuándo conectó, última lectura correcta (fecha,
  rama, commit), último error (motivo y fecha).
- **Entrega de aviso**: el identificador de cada aviso de GitHub procesado, para no repetirlo; se
  guarda por un tiempo limitado.
- **Snapshot** (existente): ahora también se crea por cada lectura correcta de un repo conectado, con
  su origen.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un repo con `.avances.yml` queda conectado y con su avance visible para el cliente en
  menos de 5 minutos desde que se empieza a instalar la App, con a lo más 2 decisiones en GitHub
  (cuenta y repos) y 2 en el portal (elegir repo y confirmar), sin copiar ningún secreto ni agregar
  archivos al repo aparte de `.avances.yml` y `specs/`.
- **SC-002**: Tras un push que cambia un `tasks.md`, el nuevo conteo se ve en el portal en menos de 1
  minuto en 95 % de los casos.
- **SC-003**: El 100 % de los avisos sin firma o con firma inválida se rechazan sin leer el repo ni
  guardar nada (probado).
- **SC-004**: Para el mismo contenido de repo, la lectura por la App y el envío con el CLI guardan el
  mismo estado, conteo, textos y eventos (prueba comparativa).
- **SC-005**: Ningún texto de tareas de specs técnicos o con `detalle: false` se guarda en la base de
  datos (probado con un repo que los tiene).
- **SC-006**: Todas las pruebas existentes de `/api/ingest`, CLI y `/admin` siguen en verde, y el
  auto-reporte del propio portal con token funciona en producción después del merge.
- **SC-007**: Un viewer no puede ver ni cambiar nada de la conexión (404 en todas las acciones,
  probado como en `boundary.test.ts`).
- **SC-008**: Una falla de lectura es visible para el administrador en la página del proyecto en la
  siguiente carga, con su causa en español.

## Assumptions

- **Regla de producto 3 (T100)**: en el modo App pasa de "lo que no se muestra no se envía" a "lo que
  no se muestra no se guarda": GitHub entrega el texto completo al portal y el portal descarta el de
  specs técnicos o `detalle: false` antes de guardar. En el modo token no cambia nada.
- **Quién conecta (T101)**: cada desarrollador que adopta Avances monta su propia instancia y es su
  admin. Cualquiera con permiso en GitHub puede instalar la App de esa instancia y elegir repos (eso
  no da acceso al portal); solo un administrador del portal asigna repo → proyecto. Nadie inicia
  sesión con GitHub en el portal y no se usa el secreto de OAuth de la App. Un portal compartido por
  varios desarrolladores, con espacios aislados y registro abierto, queda fuera de este spec.
- **Lógica de ramas (T102)**: equivalencias de FR-014; la primera lectura al conectar es la rama
  principal completa; los specs que solo existen en otras ramas aparecen en su siguiente push.
- **Coexistencia y bajas (T103)**: token y repo conectado pueden convivir con aviso (FR-024);
  desconectar, desinstalar o quitar el repo conserva el avance guardado; el acceso devuelto reactiva
  la conexión si la cuenta dueña es la misma (T123).
- **Trabajo después del aviso (T104)**: se responde a GitHub de inmediato y la lectura sigue en
  segundo plano dentro del mismo Worker (`waitUntil`), sin Cloudflare Queues; las fallas quedan
  visibles (FR-018) y la siguiente lectura tras una falla es completa (FR-018a). El plan verifica
  límites de tiempo y de subpeticiones.
- **Instancias propias (T105)**: guía manual de registro de la App; la llave privada y el secreto del
  webhook los carga el dueño de cada instancia con `wrangler secret put` y nunca pasan por el chat ni
  por el repo. El asistente de registro (manifest de GitHub) queda como mejora posible.
- La App de Astel es pública (instalable por cualquier cuenta), porque los repos de clientes viven en
  cuentas y organizaciones distintas.
- No cambia la vista del cliente (`/p/[slug]`), el payload de ingesta, `.avances.yml` ni
  `schemaVersion`.
- No se agrega OIDC de Actions, PRs automáticos ni escritura en repos (opciones A, C y D de
  `research.md`).
- No se agrega ninguna acción de GitHub al CLI.
