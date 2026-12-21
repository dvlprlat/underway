# Feature Specification: Correos de avance

**Feature Branch**: `013-notificaciones`

**Created**: 2026-12-20

**Status**: Draft

**Input**: Avisar por correo a las personas de un proyecto cuando su avance cambia de forma relevante (por ejemplo, una
etapa o parte terminada, o el proyecto terminado), sin inundarlas de correos. Restricciones: solo el correo que ya usa el
portal (Cloudflare Email Sending), sin servicios externos nuevos; con la marca y el logo de la instancia (T184);
transparencia (si el porcentaje baja también se dice); solo a personas invitadas al proyecto; cada persona puede dejar de
recibirlos; migraciones solo aditivas. Posterior a la v1 ("avisos por correo de cambios de estado" en `specs-v1.md`).

## Vocabulario

| Palabra | Qué es |
|---|---|
| **Correo de avance** | El correo nuevo de este spec: le cuenta a una persona qué cambió en un proyecto suyo |
| **Hito** | Un cambio que merece un correo de avance (por ejemplo, una parte terminada) |
| **Parte** | Lo que el repo llama *spec*, como en el reporte del cliente (T151) |
| **Persona del proyecto** | Quien tiene acceso al proyecto porque fue invitada (fila de miembros) |
| **Línea base** | Cómo estaba el proyecto cuando salió su último correo de avance (o cuando se encendieron los correos); el siguiente correo cuenta lo que cambió desde ahí |
| **Darse de baja** | Dejar de recibir los correos de avance de un proyecto, sin perder el acceso al portal |

Los "avisos" de la vista del cliente (006, "Fecha ajustada") y del inicio de `/admin` (012, T170) son otra cosa y no
cambian.

## Clarifications

### Session 2026-12-20

- Q: Cada cuánto llegan los correos de avance → A: Uno al día como máximo por proyecto, solo si hubo novedades: a las
  8:00 de México con lo del día anterior (de 0:00 a 23:59). Los días sin novedades no llega nada.
- Q: Qué novedades hacen que salga el correo del día → A: Que terminó una parte, una etapa o el proyecto; que se reabrió
  el proyecto; que se movió o quitó una fecha estimada; o que el avance bajó 5 puntos o más desde el último correo. Una
  bajada menor no manda correo sola, pero el siguiente correo la cuenta.
- Q: Quién recibe los correos de avance → A: Todas las personas invitadas al proyecto, sean o no administradoras. Un
  administrador solo recibe los de proyectos donde está invitado.
- Q: Los correos empiezan encendidos o apagados → A: Los proyectos que ya existen empiezan apagados. En el alta de un
  proyecto nuevo, el paso de invitar trae la casilla "Mandar correos de avance" ya marcada. Después se cambia en Ajustes.
- Q: Cómo se deja de recibirlos → A: Sin entrar al portal: el enlace del pie abre una página con "Dejar de recibirlos"
  (ese proyecto) y "Dejar de recibirlos de todos mis proyectos"; el botón de baja del programa de correo equivale a la
  primera. Se reactivan desde el portal, con sesión.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enterarme por correo de que mi proyecto avanzó (Priority: P1)

Una persona del proyecto recibe un correo cuando su proyecto alcanza un hito: por ejemplo, "Terminamos la etapa Base del
sitio". El correo lleva la marca y el logo de la instancia, el porcentaje y el conteo de tareas tal como los muestra el
portal, qué terminó y un botón para ver el reporte. No tiene que entrar al portal para saber que hubo una novedad.

**Why this priority**: es el propósito del spec; hoy el cliente solo se entera si entra a mirar.

**Independent Test**: con un proyecto con correos encendidos y una persona invitada, mandar un avance que termine una
parte y comprobar que llega un solo correo con la parte, el porcentaje, el conteo y el enlace al reporte.

**Acceptance Scenarios**:

1. **Given** un proyecto con correos encendidos y una parte en desarrollo, **When** llega un avance con todas sus tareas
   hechas, **Then** cada persona del proyecto recibe un correo que nombra esa parte como terminada.
2. **Given** que terminó la última parte de una etapa, **When** sale el correo, **Then** dice que la etapa terminó (no
   solo la parte).
3. **Given** que el proyecto pasó a terminado, **When** sale el correo, **Then** dice que el proyecto terminó, con la
   fecha de cierre y el conteo final.
4. **Given** cualquier correo de avance, **When** la persona lo abre, **Then** dice a qué día corresponde ("Al cierre del
   martes 15 de diciembre"), el porcentaje y el conteo son los que mostraba el portal al cierre de ese día, y el botón lleva al reporte del proyecto (pide el código de acceso si no tiene
   sesión; nunca la inicia por sí solo).
5. **Given** la instancia con logo de correo configurado, **When** se abre el correo, **Then** muestra el logo y el
   nombre de la marca como los demás correos del portal; sin logo, solo el nombre.

---

### User Story 2 - Que el correo diga también lo que no salió bien (Priority: P1)

Si desde el correo anterior el alcance creció y el porcentaje bajó, o una fecha estimada se movió, el correo lo dice con
la misma claridad que las buenas noticias: "El avance bajó de 72 % a 65 % porque se agregaron 14 tareas". No se omite ni
se manda a letra chica.

**Why this priority**: es la regla de transparencia (constitución I). Un correo que solo celebra maquilla el avance.

**Independent Test**: mandar un avance que termine una parte y a la vez agregue tareas en otra, de modo que el porcentaje
baje, y comprobar que el correo dice ambas cosas, la bajada con su causa.

**Acceptance Scenarios**:

1. **Given** que el porcentaje del proyecto es menor que en el último correo, **When** sale el siguiente, **Then** dice
   de cuánto a cuánto bajó y la causa (tareas agregadas, con cuántas), en el mismo nivel que los hitos.
2. **Given** que una etapa cambió su fecha estimada, **When** sale el correo, **Then** dice la fecha anterior y la nueva.
3. **Given** que una parte terminada volvió a tener tareas pendientes, **When** sale el correo, **Then** lo dice ("La
   parte X volvió a desarrollo: se agregaron 3 tareas").
4. **Given** cualquier correo de avance, **When** se revisa su texto, **Then** nunca dice que el proyecto avanzó si el
   porcentaje bajó, y nunca redondea hacia arriba.
5. **Given** que el avance bajó de 80 % a 74 % por una parte nueva y nada terminó, **When** es la mañana siguiente,
   **Then** sale un correo que lo dice; si bajó de 62 % a 61 %, no sale correo ese día, y el siguiente que salga dice que
   bajó y por qué.

---

### User Story 3 - Dejar de recibirlos cuando quiera (Priority: P1)

Cada correo de avance trae al pie "Dejar de recibir estos correos". Con un clic, la persona deja de recibirlos de ese
proyecto, sin entrar al portal y sin perder el acceso. Si cambia de opinión, los vuelve a activar desde el portal.

**Why this priority**: sin una baja sencilla, los correos se vuelven spam y dañan la reputación del dominio de la marca.

**Independent Test**: pulsar el enlace de baja de un correo, confirmar, mandar otro hito y comprobar que esa persona ya no
recibe nada y las demás sí; después reactivarlos desde el portal.

**Acceptance Scenarios**:

1. **Given** un correo de avance, **When** la persona pulsa "Dejar de recibir estos correos" y confirma, **Then** ve un
   mensaje de que ya no los recibirá de ese proyecto, sin haber iniciado sesión.
2. **Given** una persona dada de baja, **When** el proyecto alcanza otro hito, **Then** ella no recibe correo y las demás
   personas sí.
3. **Given** el programa de correo (por ejemplo Gmail) que muestra su propio botón "Cancelar suscripción", **When** la
   persona lo usa, **Then** el efecto es el mismo que el enlace del pie.
4. **Given** una persona dada de baja, **When** entra al portal, **Then** puede volver a activar los correos de ese
   proyecto.
5. **Given** que un programa revisa los enlaces del correo antes de que la persona los abra, **When** visita el enlace de
   baja, **Then** no da de baja a nadie: hace falta pulsar un botón.
6. **Given** la página de baja, **When** la persona elige "Dejar de recibirlos de todos mis proyectos", **Then** deja de
   recibir correos de avance de todos sus proyectos, también de los que la inviten después, hasta que los reactive.

---

### User Story 4 - Encender los correos por proyecto (Priority: P2)

Quien administra decide en qué proyectos se mandan correos de avance y ve, por proyecto, si están encendidos, quién los
recibe, quién se dio de baja y cuándo salió el último.

**Why this priority**: no todos los clientes quieren correos, y hay proyectos internos (como el del propio portal).

**Independent Test**: encender los correos en un proyecto y no en otro, mandar un hito a cada uno y comprobar que solo el
primero envía; revisar en la página del proyecto quién los recibe.

**Acceptance Scenarios**:

1. **Given** un proyecto con correos apagados, **When** alcanza un hito, **Then** no sale ningún correo de avance.
2. **Given** que quien administra enciende los correos de un proyecto, **When** después llega un hito, **Then** salen;
   lo que pasó antes de encenderlos no se cuenta.
3. **Given** la página del proyecto en `/admin`, **When** la abre, **Then** ve si los correos están encendidos, quiénes
   los reciben, quiénes se dieron de baja y la fecha del último envío.
4. **Given** una persona dada de baja, **When** quien administra ve la lista, **Then** no puede volver a suscribirla: solo
   ella puede hacerlo.
5. **Given** los proyectos que ya existían antes de este spec, **When** se despliega, **Then** todos tienen los correos
   apagados y nadie recibe nada hasta que quien administra los encienda.
6. **Given** el paso de invitar del alta de un proyecto nuevo, **When** lo ve, **Then** la casilla "Mandar correos de
   avance" está marcada; si la deja así, el proyecto queda con los correos encendidos, y si la desmarca, apagados.
7. **Given** la página Ajustes de un proyecto, **When** quien administra enciende o apaga los correos, **Then** el cambio
   aplica desde el siguiente envío de la mañana.

---

### User Story 5 - Sin inundar a nadie (Priority: P2)

Aunque el desarrollador mande diez avances en un día, la persona recibe a lo más un correo al día por proyecto, a la
mañana siguiente, que resume todo lo que pasó.
La primera carga de un proyecto, la reconstrucción del historial y las correcciones de quien administra no mandan correos.

**Why this priority**: un correo por cada push haría que la gente se diera de baja o los marcara como spam.

**Independent Test**: mandar diez avances seguidos que terminen tres partes y comprobar que llega un solo correo con las
tres; mandar la primera carga completa de un proyecto nuevo y comprobar que no llega nada.

**Acceptance Scenarios**:

1. **Given** varios hitos en el mismo día, **When** salen los correos, **Then** cada persona recibe uno solo por
   proyecto con todos los hitos.
2. **Given** una parte que terminó y volvió a desarrollo dentro del mismo día, **When** sale el correo, **Then** se
   cuenta según cómo quedó al final, sin anunciar un hito que ya no es cierto.
3. **Given** la primera carga de un proyecto (o la primera después de encender los correos), **When** llega, **Then** no
   sale correo: esa carga es la línea base.
4. **Given** que quien administra borra el avance guardado de una parte, **When** se revisan los hitos, **Then** eso no
   cuenta como hito ni como bajada.
5. **Given** que el martes hubo seis avances y terminaron dos partes, **When** son las 8:00 del miércoles (hora de
   México), **Then** cada persona recibe un solo correo con las dos; el jueves, sin novedades el miércoles, no recibe
   nada.

---

### Edge Cases

- Una persona es de varios proyectos: recibe correos separados, uno por proyecto, y se da de baja de uno o de todos.
- Quitan a una persona del proyecto: deja de recibir correos desde ese momento; su enlace de baja ya no hace nada y
  muestra el mismo mensaje genérico que un enlace inválido (no revela si el proyecto existe).
- Un enlace de baja alterado, viejo o inventado: mensaje genérico, sin revelar proyectos ni correos, sin errores
  técnicos.
- Un proyecto terminado se reabre: la mañana siguiente sale un correo que lo dice, y después vuelve a mandar correos con
  los hitos nuevos.
- Un proyecto terminado: después del correo que anuncia el cierre, no manda más mientras siga terminado.
- Una parte técnica termina: se nombra con su título y la etiqueta "Técnico", igual que en el portal (constitución II).
- Partes con detalle oculto o técnicas: el correo nunca incluye texto de tareas de ninguna parte; solo títulos de etapas y
  partes y conteos (constitución III).
- El proyecto cambia de nombre o la etapa se renombra entre dos correos: el correo usa los nombres vigentes; una etapa
  renombrada no se anuncia como terminada si no lo está.
- Se agrega una parte nueva a `.avances.yml` (alcance mayor): si hace bajar el porcentaje, se dice como cualquier bajada.
- Se quita una parte con tareas pendientes y el porcentaje sube: no manda correo por sí solo, y el siguiente correo dice
  que esa parte salió del plan (constitución I).
- Avances recibidos entre las 0:00 y las 8:00: cuentan para el día en que llegaron, es decir, para el correo de la mañana
  siguiente.
- El avance baja de 62 % a 58 % y luego sube a 66 % sin que nada termine: no sale correo (ni bajada de 5 puntos ni hito).
- Una etapa recibe su primera fecha estimada (no tenía): no cuenta como fecha movida (como T42), pero el correo siguiente
  muestra la fecha.
- El envío de un correo falla: se reintenta más tarde sin duplicar el de quienes ya lo recibieron; si no se puede, queda
  registrado para quien administra.
- El proyecto queda sin personas invitadas: no se manda nada, sin error.
- Quien administra no es persona del proyecto: no recibe sus correos aunque vea todos los proyectos.
- El correo de una persona rebota: el portal no lo detecta en esta versión (ver Supuestos).

## Requirements *(mandatory)*

### Functional Requirements

**Qué avisa**

- **FR-001**: El sistema MUST detectar hitos comparando cómo está el proyecto ahora con su línea base, no contando envíos
  sueltos. Mandan correo: una parte terminada, una etapa terminada (todas sus partes terminadas), el proyecto terminado,
  el proyecto reabierto, una fecha estimada movida o quitada, y una bajada del porcentaje del proyecto de 5 puntos o más
  respecto de la línea base. Nada más manda correo por sí solo.
- **FR-001a**: La línea base MUST moverse solo cuando sale un correo de avance (o al encender los correos o recibir la
  primera carga); por eso las bajadas pequeñas se acumulan hasta llegar a 5 puntos o hasta que salga un correo por otro
  motivo.
- **FR-002**: Todo correo de avance MUST decir, si ocurrió desde la línea base (aunque no sea lo que lo hizo salir): que
  el porcentaje del proyecto bajó (de cuánto a cuánto y cuántas tareas se agregaron), que una fecha estimada cambió
  (anterior y nueva), que una parte terminada volvió a desarrollo, que el proyecto se reabrió, y que se quitaron partes o
  tareas del plan (cuáles partes y cuántas tareas), para que una subida por quitar alcance no parezca trabajo hecho.
- **FR-003**: Una etapa terminada MUST anunciarse como etapa (con sus partes), no como una lista de partes sueltas; el
  proyecto terminado MUST anunciarse como tal, con su fecha de cierre.
- **FR-004**: El correo MUST mostrar el porcentaje y el conteo del proyecto con las mismas reglas del portal (por total de
  tareas, redondeo hacia abajo, siempre con el conteo: "65 % · 130 de 200 tareas").
- **FR-005**: El correo MUST NOT incluir texto de tareas de ninguna parte; solo nombres de proyecto, cliente, etapas y
  partes, estados, fechas y conteos.
- **FR-006**: El correo MUST NOT presentar como avance un periodo en que el porcentaje bajó, ni omitir una bajada que
  ocurrió desde la línea base.

**A quién y cuándo**

- **FR-007**: Los correos de avance MUST enviarse a todas las personas del proyecto (invitadas), sean o no
  administradoras, que no se hayan dado de baja de él; nunca a otras direcciones. Ser administrador no da correos de
  proyectos donde no se está invitado.
- **FR-008**: Cada proyecto MUST tener un interruptor de correos de avance que solo quien administra puede cambiar, en
  Ajustes del proyecto. Los proyectos que ya existen y los creados por la API o el CLI empiezan apagados; el paso de
  invitar del alta guiada (012) lleva una casilla "Mandar correos de avance", marcada de inicio, que fija el valor.
- **FR-009**: Encender los correos MUST fijar la línea base en ese momento: lo anterior no se anuncia.
- **FR-010**: La primera carga de avance de un proyecto, la reconstrucción del historial y borrar el avance guardado de
  una parte MUST NOT generar correos ni contar como bajada.
- **FR-011**: El sistema MUST revisar los proyectos una vez al día, a las 8:00 de México, comparando cómo quedaron al
  final del día anterior con su línea base, y mandar un solo correo por persona y proyecto con todo lo que haya que
  contar. Si no hay nada, no se manda nada. Nunca más de un correo de avance por persona y proyecto al día.
- **FR-012**: Un proyecto terminado MUST NOT mandar correos después del que anuncia su cierre, hasta que se reabra.
- **FR-013**: Un correo que no se pudo enviar MUST reintentarse sin duplicar los que sí salieron, y el fallo MUST quedar a
  la vista de quien administra.

**Darse de baja**

- **FR-014**: Cada correo de avance MUST llevar un enlace que funcione sin sesión y abra una página con dos botones:
  dejar de recibir los de ese proyecto, o los de todos sus proyectos (presentes y futuros). Abrir el enlace no da de baja.
- **FR-015**: Cada correo MUST declarar la baja en sus cabeceras para que el programa de correo ofrezca su propio botón,
  que da de baja de ese proyecto en un solo paso.
- **FR-016**: El enlace de baja MUST ser propio de la persona y el proyecto, imposible de adivinar, y MUST NOT revelar a
  quien lo abra ningún otro dato que el nombre del proyecto; un enlace inválido o de alguien que ya no es del proyecto
  muestra un mensaje genérico.
- **FR-017**: Una persona MUST poder ver y cambiar desde el portal, con sesión, si recibe los correos de cada proyecto
  suyo y quitar la baja de todos; quien administra MUST NOT poder reactivarlos por ella. Si los correos del proyecto
  están apagados, la persona lo ve así, sin poder encenderlos.
- **FR-018**: Darse de baja MUST NOT quitar el acceso al portal ni afectar los correos de código de acceso o invitación.

**Administración**

- **FR-019**: La página del proyecto en `/admin` MUST mostrar si los correos están encendidos, quiénes los reciben, quiénes
  se dieron de baja, la fecha del último envío y cualquier fallo pendiente.
- **FR-020**: Encender o apagar los correos MUST seguir las reglas de `/admin`: solo administradores, 404 para los demás y
  una línea en los registros sin correos (T179).

**Forma**

- **FR-021**: El correo MUST tener versión HTML y texto plano, con la marca y el logo de la instancia como los correos de
  código e invitación (T160, T184), y textos en español desde el sistema de traducciones.
- **FR-022**: El asunto MUST nombrar el proyecto y el hito principal (por ejemplo, "Tienda en línea: terminó la etapa
  Base del sitio").
- **FR-023**: Los correos MUST salir solo por el servicio de correo que ya usa el portal, desde el mismo remitente.
- **FR-024**: Los cambios de datos MUST hacerse con migraciones que solo agregan.

### Key Entities

- **Preferencia de correos del proyecto**: si un proyecto manda correos de avance, desde cuándo y quién lo cambió.
- **Baja**: que una persona no quiere los correos de un proyecto, desde cuándo. Se conserva aunque los correos del
  proyecto se apaguen y se vuelvan a encender, o aunque la quiten y la vuelvan a invitar.
- **Baja de todo**: que una persona no quiere correos de avance de ningún proyecto, ni de los futuros, desde cuándo.
- **Línea base**: lo necesario para comparar (porcentaje, conteo, estado de cada parte y etapa, fechas y estado del
  proyecto) al salir el último correo de avance, o al encender los correos.
- **Envío**: qué correo de avance se mandó a quién, de qué proyecto, cuándo y con qué resultado; sirve para no duplicar,
  reintentar y mostrar el último envío. No guarda el cuerpo del correo.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Con correos encendidos, el 100 % de los hitos de un día llega a cada persona suscrita en el correo de la
  mañana siguiente.
- **SC-002**: Ninguna persona recibe más de un correo de avance por proyecto al día, aunque haya diez avances ese día, y
  el correo llega antes de las 9:00 de México del día siguiente.
- **SC-003**: En pruebas con bajadas de porcentaje y fechas movidas, el 100 % de los correos las menciona, y ningún correo
  muestra un porcentaje o conteo distinto del que mostraba el portal al cierre del día que cuenta.
- **SC-004**: Darse de baja toma un clic y una confirmación, sin sesión, y desde ese momento esa persona recibe 0 correos
  de ese proyecto.
- **SC-005**: La primera carga de un proyecto con 33 partes ya terminadas produce 0 correos.
- **SC-006**: Ningún correo de avance contiene texto de tareas (comprobado con partes normales, técnicas y con detalle
  oculto).
- **SC-007**: El correo se lee bien en Gmail y Outlook, en computadora y celular, con y sin imágenes.
- **SC-008**: Ninguna dirección que no sea persona del proyecto recibe un correo de avance (comprobado con personas
  quitadas, administradores que no son del proyecto y proyectos ajenos).

## Assumptions

- Los correos salen por el mismo binding de correo y remitente que el código de acceso y la invitación; no se agrega otro
  proveedor ni una cola externa. Para enviarlos a las 8:00 se usa lo que ya ofrece la plataforma del Worker (tareas
  programadas), sin servicios nuevos.
- La hora de referencia es la de México (`America/Mexico_City`), como el historial (T154).
- Una persona que nunca ha entrado al portal sigue siendo persona del proyecto y recibe los correos.
- El portal no detecta rebotes ni quejas en esta versión; si una dirección rebota, quien administra la quita a mano.
- No se cambia `.avances.yml`, el payload de ingesta, el cálculo del porcentaje ni la vista del cliente, salvo el lugar para
  reactivar los correos.
- El volumen esperado es bajo (decenas de personas y proyectos), muy por debajo de los límites del servicio de correo.
- Quien administra y quiere los correos de un proyecto se invita a sí mismo a él.

### Ajustes sobre las maquetas aprobadas

El 2026-12-20 el dueño aprobó el diseño comparando las capturas y los correos de muestra con las maquetas (Pausa 2), con
estas diferencias:

- En las muestras y capturas locales de los correos la marca aparece en texto (sin `BRAND_EMAIL_LOGO_PNG` cargado); en producción sale el logo si el secreto está configurado.
- La cabecera del portal mantiene el enlace «Tus proyectos» (convención existente del portal) junto a «Correos».
- Las fechas usan el formato vigente del portal (`es-MX` con `Intl`).
- La línea de enlace de respaldo en los correos («Si el botón no funciona…») solo corta tras `/` (sin partir `//`) o `-` mediante `<wbr>` y `overflow-wrap: break-word; word-break: normal`, en lugar de partir palabras a la mitad.
