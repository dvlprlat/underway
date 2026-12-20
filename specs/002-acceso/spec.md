# Feature Specification: Entrada con código por correo y aislamiento entre proyectos

**Feature Branch**: `002-acceso`

**Created**: 2026-12-08

**Status**: Draft

**Input**: Descripción del orquestador: "002-acceso según `docs/plan/specs-v1.md`: login con código de
un solo uso por correo (6 dígitos, 10 minutos, registro cerrado, límite de intentos), envío real con
el binding `EMAIL` sin bloquear la respuesta y plantilla del correo (HTML y texto, desde el sistema de
traducciones), sesión de 30 días disponible en todas las rutas, `/login` en dos pasos, respuesta
idéntica para invitados y no invitados, helpers `requireUser`, `requireAdmin` y
`requireProjectMember` (404), servicio `inviteMember` para 005, y `/` que redirige al proyecto único o
lista los proyectos."

**Etapa en `.avances.yml`**: Acceso. **Nivel de implementación**: Alto (Opus 5.5 · `high`): es la
frontera de seguridad. **Depende de**: 001-base (integrado y desplegado). **En paralelo con**:
003-ingesta. **Bloquea**: 004-portal y 005-admin.

## Contexto

Hasta ahora el portal responde "ok" y nada más. Este spec pone la puerta: quién puede entrar, cómo
entra y qué puede ver una vez dentro. El cliente de Astel no es técnico, así que entrar tiene que ser
tan simple como escribir su correo y copiar un código; al mismo tiempo, es la frontera que impide que
un cliente vea el proyecto de otro.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §7 (autenticación), §8 (correo),
§10 (rutas `/login` y `/`) y §11 (aislamiento, CSRF, cabeceras). Reglas de producto 4 (aislamiento) y
5 (registro cerrado) de `AGENTS.md`; principios IV y V de la constitución.

El dominio de correo `astel.mx` ya está dado de alta en el servicio de correo de Cloudflare y el
remitente `avances@astel.mx` está habilitado: este spec incluye el envío real en producción.

## Clarifications

### Session 2026-12-08

- Q: Además del límite por red, ¿se limita cuántos códigos puede recibir un mismo correo por hora?
  → A: Sí, máximo 3 códigos por correo por hora; al pasarse, la misma respuesta de espera para
  invitados y no invitados. Registrado como decisión T30.
- Q: Al invitar a alguien a un proyecto, ¿el portal le manda un correo de aviso? → A: Sí, en 002: un
  correo "Te invitaron a ver el avance de [proyecto]" con el enlace a `/login`, solo cuando la
  membresía es nueva. Registrado como decisión T31.
- Q: ¿Qué proyectos ve un administrador en `/`? → A: Todos los proyectos de todos los clientes,
  ordenados por cliente y nombre. Registrado como decisión T32.
- Q: ¿Qué nombre del portal ve el cliente en los correos y en `/login`? → A: "Avances · Astel",
  también como nombre visible del remitente. Registrado como decisión T33.
- Aclaración del orquestador (hallazgo de `/speckit-plan`, research R3): la librería de autenticación
  nunca responde "vencido" ni "agotado" para un correo no invitado (no hay código guardado). Mostrar
  esos mensajes por separado delataría qué correos están invitados. Por eso la pantalla usa **un solo
  mensaje** para código incorrecto, vencido, usado o agotado, que explica las tres causas. Registrado
  como decisión T35. Se ajustaron FR-008 y la US3.
- Aclaración del orquestador (research R1): el login se hace con formularios del propio portal y las
  rutas HTTP de la librería de autenticación no se publican; así nadie puede saltarse el tope por
  correo. Registrado como decisión T34.
- Revisión del orquestador (2026-12-08): "Cerrar sesión" solo funciona con el botón (formulario);
  abrir la dirección de salida directamente no cierra la sesión (decisión T38). El tope de 3 códigos
  por hora (T30) se puede gastar con el correo de otra persona; se acepta como riesgo (ver Edge Cases).
  La página de "no encontrado" no repite la dirección pedida. La validación de correo vive en el
  paquete común del proyecto (decisión T36).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Una persona invitada entra con un código que recibe por correo (Priority: P1)

Una persona invitada a un proyecto abre el portal, escribe su correo, recibe en su bandeja un código
de 6 dígitos y lo escribe en la segunda pantalla. Queda dentro, con una sesión que dura 30 días, y
llega a su proyecto.

**Why this priority**: sin esto no hay portal. Todo lo que construyen 004 y 005 supone que hay una
persona con sesión.

**Independent Test**: con un usuario invitado en la base local, pedir un código desde `/login`, leer
el correo simulado, escribir el código y comprobar que la sesión existe y que `/` lleva al proyecto.

**Acceptance Scenarios**:

1. **Given** una persona sin sesión, **When** abre cualquier página protegida, **Then** llega a
   `/login`, y tras entrar vuelve a la página que pidió.
2. **Given** una persona invitada en `/login`, **When** escribe su correo y lo envía, **Then** pasa al
   segundo paso, que le pide el código y le dice a qué correo lo mandó, y recibe un correo con asunto
   "Tu código de acceso: NNNNNN", el código grande, el nombre del portal y la vigencia de 10 minutos,
   en HTML y en texto plano.
3. **Given** el segundo paso con un código vigente, **When** lo escribe correctamente, **Then** queda
   con sesión iniciada y llega a su proyecto (o a la página que había pedido).
4. **Given** una sesión iniciada hace 29 días, **When** vuelve a entrar al portal, **Then** sigue
   dentro sin pedir código.
5. **Given** una persona con sesión, **When** usa "Cerrar sesión", **Then** la sesión deja de valer y
   cualquier página protegida la lleva otra vez a `/login`.
6. **Given** una persona que escribe su correo con mayúsculas o espacios alrededor, **When** pide el
   código, **Then** se trata como el mismo correo con el que fue invitada.
7. **Given** el navegador sin JavaScript, **When** la persona hace los dos pasos, **Then** puede
   entrar igual.

---

### User Story 2 - Un correo no invitado no recibe nada y no se entera de que no existe (Priority: P1)

Alguien escribe un correo que no fue invitado. Ve exactamente la misma pantalla y los mismos mensajes
que vería una persona invitada, pero no se envía ningún correo y ningún código le sirve para entrar.

**Why this priority**: regla de producto 5 (registro cerrado). Si la respuesta fuera distinta, el
portal revelaría qué correos son clientes de Astel.

**Independent Test**: pedir un código con un correo que no existe en la base; comparar la respuesta
con la de un correo invitado (pantalla, mensajes, código de estado) y confirmar que no se envió correo
ni se creó usuario.

**Acceptance Scenarios**:

1. **Given** un correo no invitado, **When** pide un código, **Then** ve el mismo segundo paso, con el
   mismo texto y el mismo código de estado que un correo invitado, y no se envía ningún correo.
2. **Given** un correo no invitado en el segundo paso, **When** escribe cualquier código, **Then** ve
   el mismo mensaje de "código incorrecto" que vería un invitado, y no se crea ningún usuario.
3. **Given** un correo no invitado, **When** pide códigos, **Then** el tiempo de respuesta no permite
   distinguirlo de un correo invitado (el envío no bloquea la respuesta en ninguno de los dos casos).

---

### User Story 3 - Los códigos equivocados, vencidos o abusados no abren la puerta (Priority: P1)

Un código solo sirve una vez, durante 10 minutos y para el correo al que se envió. Tras varios
intentos fallidos el código deja de servir y hay que pedir otro. Pedir códigos o probarlos en ráfaga
se frena.

**Why this priority**: un código de 6 dígitos solo es seguro si no se puede adivinar probando.

**Independent Test**: con un usuario invitado, probar un código incorrecto, uno vencido, uno ya usado
y varios incorrectos seguidos; en cada caso comprobar el mensaje y que no se creó sesión.

**Acceptance Scenarios**:

1. **Given** un código vigente, **When** se escribe uno distinto, **Then** no entra y ve el mensaje
   de código no válido, que explica que puede estar mal escrito, vencido o agotado, con la opción de
   intentarlo otra vez o pedir otro.
2. **Given** un código emitido hace más de 10 minutos, **When** se escribe, **Then** no entra y ve el
   mismo mensaje de código no válido.
3. **Given** un código que ya se usó para entrar, **When** se vuelve a escribir, **Then** no entra.
4. **Given** un código vigente, **When** se escriben 3 códigos incorrectos seguidos, **Then** ese
   código deja de servir aunque después se escriba el correcto, y la persona ve el mismo mensaje de
   código no válido, que le sugiere pedir uno nuevo.
5. **Given** una persona que pide un código nuevo, **When** lo recibe, **Then** el código anterior ya
   no sirve.
6. **Given** muchas solicitudes de código o de verificación desde el mismo origen en poco tiempo,
   **When** se excede el límite, **Then** el portal las rechaza con un mensaje de "espera un momento y
   vuelve a intentarlo", sin revelar si el correo existe.
7. **Given** un correo que ya pidió 3 códigos en la última hora (desde cualquier red), **When** pide
   un cuarto, **Then** no se envía correo y la persona ve el mismo mensaje de espera; esto pasa igual
   con un correo no invitado.

---

### User Story 4 - Cada persona solo ve sus proyectos (Priority: P1)

Una persona con sesión solo puede abrir los proyectos donde es miembro. Pedir un proyecto ajeno o
inexistente da la misma página de "no encontrado". Un administrador puede abrir cualquier proyecto.
Las partes de administración responden "no encontrado" a quien no es administrador.

**Why this priority**: regla de producto 4 (aislamiento). Es la promesa más importante a cada
cliente: su avance no lo ve otro cliente.

**Independent Test**: con dos proyectos y un miembro de solo uno, pedir el ajeno y uno inexistente y
comparar ambas respuestas; repetir como administrador.

**Acceptance Scenarios**:

1. **Given** una persona miembro del proyecto A y no del B, **When** pide la página del proyecto B,
   **Then** recibe 404 con la misma página que para un proyecto que no existe, que no muestra la
   dirección ni el identificador del proyecto pedido.
2. **Given** la misma persona, **When** pide la página del proyecto A, **Then** la ve.
3. **Given** un administrador que no es miembro de ningún proyecto, **When** pide la página de
   cualquier proyecto existente, **Then** la ve; si el proyecto no existe, recibe 404.
4. **Given** una persona sin permisos de administrador con sesión, **When** pide una página o recurso
   reservado a administradores, **Then** recibe 404.
5. **Given** una persona a la que se le quitó la membresía de un proyecto, **When** vuelve a pedirlo
   con su sesión vigente, **Then** recibe 404 desde ese momento.

---

### User Story 5 - Al entrar, cada persona llega a lo suyo (Priority: P2)

Después de entrar (o al abrir la raíz con sesión), quien tiene un solo proyecto llega directo a él;
quien tiene varios ve la lista para elegir; quien no tiene ninguno ve un mensaje que lo explica.

**Why this priority**: el caso común (un cliente, un proyecto) no debe tener pasos extra; los otros
dos casos no deben dejar a nadie en una pantalla vacía.

**Independent Test**: con usuarios de cero, uno y dos proyectos, abrir `/` con sesión y revisar a
dónde llega cada uno.

**Acceptance Scenarios**:

1. **Given** una persona con sesión y un solo proyecto, **When** abre `/`, **Then** llega a la página
   de ese proyecto.
2. **Given** una persona con sesión y varios proyectos, **When** abre `/`, **Then** ve la lista de sus
   proyectos con nombre y cliente, ordenada por nombre, y cada uno lleva a su página.
3. **Given** una persona con sesión y ningún proyecto, **When** abre `/`, **Then** ve un mensaje que
   dice que todavía no tiene proyectos y a quién acudir, y puede cerrar sesión.
4. **Given** un administrador con sesión, **When** abre `/`, **Then** ve la lista de todos los
   proyectos de todos los clientes, ordenada por cliente y nombre, sea o no miembro; si en todo el
   portal hay un solo proyecto, llega directo a él.
5. **Given** una persona sin sesión, **When** abre `/`, **Then** llega a `/login`.
6. **Given** una persona con sesión, **When** abre `/login`, **Then** llega a `/`.

---

### User Story 6 - Invitar a una persona a un proyecto (Priority: P2)

El servicio de invitación (que usará 005 desde el CLI y la API de administración) hace miembro de un
proyecto a un correo: crea la persona si no existe y la agrega al proyecto. A partir de ese momento
ese correo puede pedir código y entrar. Cuando la membresía es nueva, la persona recibe un correo de
aviso con el nombre del proyecto y el enlace para entrar.

**Why this priority**: es la única forma de que alguien pueda entrar con registro cerrado. 005 lo
expone; 002 lo deja listo y probado.

**Independent Test**: invocar el servicio con un correo nuevo y con uno existente sobre el proyecto
`demo`; comprobar usuarios y membresías; luego entrar con el correo nuevo.

**Acceptance Scenarios**:

1. **Given** un correo que no existe, **When** se invita al proyecto `demo`, **Then** se crea la
   persona (sin permisos de administrador y con el correo sin verificar), queda como miembro de
   `demo` y recibe un correo de aviso con asunto "Te invitaron a ver el avance de [proyecto]".
2. **Given** un correo que ya existe, **When** se invita a otro proyecto, **Then** no se duplica la
   persona, queda como miembro de ambos y recibe el aviso del proyecto nuevo.
3. **Given** un correo que ya es miembro, **When** se invita otra vez al mismo proyecto, **Then** no
   falla, no duplica nada y no envía otro aviso.
4. **Given** un proyecto que no existe o un correo con formato inválido, **When** se invita, **Then**
   el servicio falla con un error que dice cuál de los dos es el problema y no escribe nada.
5. **Given** un correo recién invitado, **When** pide código en `/login`, **Then** lo recibe y entra.
6. **Given** una invitación nueva cuyo correo de aviso falla al enviarse, **When** termina el
   servicio, **Then** la membresía queda creada y el resultado le dice a quien invita que el aviso no
   se envió, para que avise por otro canal.

### Edge Cases

- **Correo que no llega** (filtro de spam, error del servicio de correo): la pantalla del segundo paso
  dice que revise spam y ofrece pedir otro código; un error de envío queda en los registros del Worker
  sin el código y sin cambiar lo que ve la persona.
- **Varios códigos pedidos seguidos**: solo vale el último; el cuarto en una hora para el mismo
  correo ya no se envía (FR-005). La hora cuenta desde la última solicitud que sí se envió.
- **Alguien pide códigos con el correo de otra persona** (riesgo aceptado, T30): gasta el tope de 3
  por hora de esa persona, que ve el mensaje de espera hasta una hora después de la última solicitud
  enviada. No da acceso a nada y una sesión ya iniciada no se afecta.
- **Invitar otra vez a alguien que ya es miembro**: no se repite el aviso.
- **El aviso de invitación no llega o falla**: la persona igual puede entrar pidiendo su código en
  `/login`; quien invita sabe que el aviso falló por el resultado del servicio.
- **Dos pestañas o dispositivos**: entrar en uno no cierra la sesión del otro; cada sesión dura 30
  días por su cuenta.
- **Redirección después de entrar**: solo a rutas del propio portal; una dirección externa o mal
  formada lleva a `/` (sin redirecciones abiertas).
- **Formulario enviado desde otro sitio**: se rechaza (protección contra CSRF, §11).
- **Sesión vencida a mitad de uso**: la siguiente página protegida lleva a `/login` y, tras entrar,
  regresa a donde estaba.
- **Usuario administrador**: entra igual que cualquier persona (código por correo); no hay contraseña.
- **Proyecto terminado**: se sigue pudiendo abrir (P13); el aislamiento no cambia.
- **Falla de la base de datos o del servicio de autenticación al revisar la sesión**: la respuesta de
  error lleva igual las cabeceras de no indexación y seguridad (nota del handoff de 001).
- **Código con espacios o guiones al pegarlo** (por ejemplo, "123 456"): se aceptan solo los dígitos.

## Requirements *(mandatory)*

### Functional Requirements

**Entrada con código**

- **FR-001**: El portal MUST permitir entrar solo con un código de un solo uso enviado por correo:
  6 dígitos, vigente 10 minutos, válido únicamente para el correo al que se envió. No hay contraseñas
  ni enlaces mágicos.
- **FR-002**: El registro MUST estar cerrado: solo un correo que ya existe como usuario recibe código
  y puede entrar. Pedir código o verificarlo nunca crea usuarios.
- **FR-003**: Para un correo no invitado, el portal MUST responder exactamente igual que para uno
  invitado (pantalla, textos, código de estado y sin diferencia de tiempo atribuible al envío), y
  MUST NOT enviar correo.
- **FR-004**: Un código MUST dejar de servir al usarse, al vencer, al pedirse uno nuevo para el mismo
  correo o tras 3 intentos fallidos.
- **FR-005**: Las solicitudes de código y de verificación MUST tener límite de frecuencia por origen
  (dirección de red), aplicado por el propio portal sin que exista otra vía pública para pedir o
  verificar códigos (decisión T34),
  guardado de forma compartida entre todas las instancias del portal (§7, decisión T23). Además, un
  mismo correo MUST recibir como máximo 3 códigos por hora, sin importar desde dónde se pidan
  (decisión T30); el tope cuenta igual para correos no invitados, para que la respuesta no cambie. Al
  exceder cualquiera de los dos límites, la persona ve un mensaje de espera, igual para correos
  invitados y no invitados, y no se envía correo.
- **FR-006**: El correo y el código MUST normalizarse antes de usarse: correo sin espacios alrededor y
  en minúsculas; del código solo cuentan los dígitos.
- **FR-007**: `/login` MUST tener dos pasos (correo, luego código) que funcionen sin JavaScript. El
  segundo paso MUST mostrar a qué correo se envió el código, permitir pedir otro, volver a escribir
  el correo, y ofrecer las ayudas del navegador para códigos de un solo uso y teclado numérico en
  teléfonos.
- **FR-008**: Los mensajes de error MUST distinguir solo tres casos: correo con formato inválido,
  código no válido (un único mensaje para incorrecto, vencido, usado o agotado, que explica las tres
  causas y ofrece pedir otro; decisión T35) y demasiadas solicitudes (esperar). Ninguno MUST revelar
  si el correo está invitado: un correo no invitado recibe exactamente los mismos mensajes y códigos
  de estado.

**Correo del código**

- **FR-009**: El código MUST enviarse con el servicio de correo de Cloudflare desde `avances@astel.mx`
  con nombre visible "Avances · Astel" (§8, decisión T33), sin que la respuesta al navegador espere al
  envío.
- **FR-010**: El correo MUST tener asunto "Tu código de acceso: NNNNNN", cuerpo en HTML y en texto
  plano, el nombre del portal ("Avances · Astel"), el código en grande y la vigencia de 10 minutos, y
  una línea que diga que si no lo pidió puede ignorarlo. Todo el texto MUST venir del sistema de
  traducciones.
- **FR-011**: El código MUST NOT aparecer en los registros de producción. En local, el envío se
  simula y el correo (con el código) se muestra en la consola de desarrollo.

**Sesión**

- **FR-012**: La sesión MUST durar 30 días y renovarse como máximo una vez al día mientras se use; la
  cookie de sesión MUST ser solo para el servidor y solo para conexiones seguras en producción.
- **FR-013**: Toda página y endpoint del portal MUST tener disponible quién es la persona y su sesión
  (o su ausencia) sin consultarlo por su cuenta.
- **FR-014**: MUST existir "Cerrar sesión", que invalida la sesión en el servidor. Solo se cierra
  sesión con el formulario (POST); abrir la dirección de salida con GET responde 405 y no cierra nada
  (decisión T38).
- **FR-015**: Tras entrar, la persona MUST volver a la página protegida que había pedido, solo si es
  una ruta del propio portal; si no, MUST ir a `/`.

**Autorización y aislamiento**

- **FR-016**: MUST existir tres funciones de autorización reutilizables por 004 y 005:
  - `requireUser`: exige sesión; sin ella, lleva a `/login` recordando la página pedida.
  - `requireAdmin`: exige sesión de un administrador; sin sesión lleva a `/login`; con sesión de
    alguien que no es administrador responde 404.
  - `requireProjectMember(slug)`: exige sesión y que la persona sea miembro del proyecto o
    administrador; si el proyecto no existe o la persona no es miembro responde 404, sin diferencia
    entre los dos casos. Devuelve el proyecto.
- **FR-017**: La página del proyecto (`/p/[slug]`) MUST existir en este spec protegida con
  `requireProjectMember`, con un contenido mínimo (nombre del proyecto y del cliente) que 004
  reemplaza por la vista completa.
- **FR-018**: `/` MUST llevar a `/login` sin sesión; con sesión, al proyecto si la persona tiene uno,
  a una lista (nombre del proyecto y cliente, ordenada por nombre) si tiene varios, y a un mensaje
  explicativo si no tiene ninguno. Para un administrador, "sus proyectos" son todos los proyectos del
  portal, ordenados por cliente y nombre (decisión T32).
- **FR-019**: Quitar a una persona de un proyecto MUST surtir efecto en la siguiente página que pida,
  aunque su sesión siga vigente.

**Invitación**

- **FR-020**: MUST existir un servicio `inviteMember(projectSlug, email)` que normaliza el correo, crea
  la persona si no existe (sin permisos de administrador, correo sin verificar) y la hace miembro del
  proyecto; repetirlo no duplica nada. Si el proyecto no existe o el correo es inválido, falla con un
  error distinguible y no escribe nada. Su resultado MUST indicar si la persona se creó, si la
  membresía es nueva y si el aviso se envió.
- **FR-021**: Cuando `inviteMember` crea una membresía nueva, MUST enviar a esa persona un correo de
  aviso (decisión T31) desde el mismo remitente, con asunto "Te invitaron a ver el avance de
  [proyecto]", cuerpo en HTML y texto plano, nombre del portal, nombre del proyecto y del cliente, el
  enlace a `/login` y la explicación de que entrará con un código que le llegará por correo. El aviso
  MUST NOT incluir ningún código ni enlace que inicie sesión por sí solo. Si la membresía ya existía,
  MUST NOT enviarse. Si el envío falla, la membresía MUST quedar y el resultado MUST decir que el
  aviso no se envió. El aviso no cuenta para el tope de códigos por correo de FR-005.

**Transversales**

- **FR-022**: Todo texto visible (páginas y correos) MUST venir del sistema de traducciones, en español.
- **FR-023**: Toda respuesta de este spec, incluidas las de error y las redirecciones, MUST conservar
  las cabeceras de §11 (`X-Robots-Tag: noindex` y las otras dos).
- **FR-024**: La página temporal "ok" de 001 MUST desaparecer: `/` pasa a ser la de FR-018.
- **FR-025**: Este spec MUST NOT agregar páginas de administración ni la vista completa del proyecto
  (004, 005 y 007), ni migraciones que borren o renombren algo (T20).

### Key Entities *(include if feature involves data)*

Todas existen desde 001 (§6); este spec no agrega tablas.

- **Usuario**: persona que puede entrar; correo único, indicador de administrador, correo verificado
  (pasa a verdadero la primera vez que entra).
- **Sesión**: entrada vigente de una persona en un navegador; vence a los 30 días.
- **Verificación**: código pendiente de un correo, con su vencimiento y sus intentos.
- **Límite de intentos**: contadores compartidos que frenan solicitudes en ráfaga.
- **Proyecto y miembro de proyecto**: definen qué proyectos ve cada persona.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona invitada entra al portal desde que escribe su correo en menos de 2 minutos
  (sin contar demoras del proveedor de correo), con no más de 2 formularios.
- **SC-002**: En el 100 % de los casos probados, un correo no invitado obtiene la misma respuesta que
  uno invitado, no recibe correo y no se crea ningún usuario.
- **SC-003**: El 100 % de los intentos con código incorrecto, vencido, usado o agotado tras 3 fallos
  termina sin sesión.
- **SC-004**: El 100 % de las peticiones de una persona a un proyecto ajeno o inexistente responde 404
  con la misma página; el 100 % de las peticiones de un no administrador a algo de administración
  responde 404.
- **SC-005**: Una sesión creada hace 29 días sigue válida; una de 31 días ya no.
- **SC-006**: El primer correo real de código y el primer aviso de invitación enviados desde
  producción llegan a una bandeja de Gmail y una de Outlook con remitente "Avances · Astel"
  `<avances@astel.mx>`, sin caer en spam, en menos de 1 minuto.
- **SC-007**: `check`, `test` y `lint` en verde, con pruebas de integración de cada escenario de US1 a
  US6 (correo simulado).

## Assumptions

- 001 está integrado y desplegado en `https://avances.astel.mx`; el esquema de §6 ya tiene todas las
  tablas necesarias. Este spec no necesita migraciones salvo que la librería de autenticación pida
  columnas nuevas para una función que se decida usar (se decide en el plan; si pasa, la migración
  solo agrega).
- El servicio de correo de Cloudflare está activo para `astel.mx` (SPF y rebotes verificados, DKIM
  visto en el panel) y `avances@astel.mx` está habilitado como remitente (2026-12-08).
- Límite de 3 intentos por código: es el valor por defecto de la librería y el que pide el plan de
  specs ("tras N intentos se bloquea").
- El enlace del aviso de invitación apunta al origen público del portal
  (`https://avances.astel.mx/login`); en local, al origen local.
- El mensaje para quien no tiene proyectos le dice que pida acceso a quien lo invitó (Astel); no se
  muestra un correo de contacto fijo en la v1.
- 004 reemplaza el contenido de `/p/[slug]`; 005 usa `inviteMember` y `requireAdmin`. Ninguno de los
  dos cambia sus firmas sin registrarlo en su handoff.
- Las pruebas no envían correos reales: el envío se sustituye por uno simulado que guarda el mensaje
  para leerlo. El primer correo real se prueba en producción después del merge (SC-006), por el
  dueño del repo.
