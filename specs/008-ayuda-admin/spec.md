# Feature Specification: Ayuda en las pantallas de administración

**Feature Branch**: `008-ayuda-admin`

**Created**: 2026-12-10

**Status**: Approved (dueño, 2026-12-10).

**Tareas**: 14 en `tasks.md`.

**Input**: Pedido del dueño (2026-12-10), redactado por el orquestador: "Que las pantallas de `/admin`
(spec 007) se expliquen solas para el dueño, que no domina el stack. Solo textos de ayuda y su
presentación; sin cambios de base de datos, de servicios, de permisos ni del CLI. Punto de partida: no
le quedaba claro para qué sirve el 'Identificador' al crear cliente y proyecto. Recorrer todas las
pantallas y formularios de `/admin` y `/admin/proyectos/[slug]` y proponer qué otras instrucciones
hacen falta. Todo texto en Paraglide, cero textos fijos (incluido el comando de alta de admins que hoy
está escrito en la página). Ayudas asociadas a su campo para lectores de pantalla."

**Etapa en `.avances.yml`**: Mejoras (etapa nueva, T93). **Nivel de
implementación**: Medio (el agente se propone en `plan.md`). **Depende de**: 007-admin-web (pantallas,
componentes y textos `admin_*`), integrado y desplegado. **En paralelo con**: ninguno conocido.

## Contexto

Desde la v1.1 el administrador (hoy, el dueño) da de alta clientes y proyectos, invita personas y
genera tokens desde la página `/admin`. Las pantallas funcionan, pero dan por sabido lo que hay detrás:
el dueño no supo qué poner en "Identificador" ni qué consecuencias tiene, y lo mismo pasa con otras
piezas que vienen del lado técnico (el token de ingesta y dónde se guarda, qué cambia para el cliente
al marcar un proyecto como terminado, cuándo se reinicia un spec, cómo se conecta el repo de un
proyecto nuevo).

Este spec agrega textos de ayuda breves en esas pantallas. No cambia qué se puede hacer ni cómo: las
reglas siguen siendo las de 005 y 007 (el identificador nunca cambia, T63; los tokens conviven, T62;
los permisos de admin solo por CLI, T82; confirmación en dos pasos, T81). La vista del cliente
(`/p/[slug]`) no cambia.

Contratos que aplica: `docs/contexto/especificacion-tecnica.md` §2 (`.avances.yml`, formato del
identificador), §4 y §4.2 (CLI y workflow del repo), §10 (pantallas de administración y accesibilidad).
Decisiones T41 (estado del proyecto), T62, T63, T81, T82 y T84.

## Clarifications

### Session 2026-12-10

- Q: ¿Cómo se presentan las ayudas? → A: Mixto: una frase corta siempre visible bajo cada campo y un
  bloque plegable "¿Cómo funciona?" por sección para las explicaciones largas (funciona sin
  JavaScript). Decisión T90.
- Q: Además del identificador, ¿qué explicaciones entran? → A: Todas las candidatas: tokens, conectar
  el repo, invitar y miembros, estado del proyecto, reiniciar spec y lista de administradores. Decisión
  T91.
- Q: ¿Cuándo aparece abierta la guía "Conectar el repo"? → A: Abierta mientras el proyecto no ha
  recibido su primer envío; después queda cerrada pero disponible. Decisión T92.
- Q: ¿En qué etapa de `.avances.yml` va 008? → A: En una etapa nueva "Mejoras", al final; "Versión 1.1"
  queda como se entregó. Decisión T93.
- Q: ¿La vista del cliente necesita ayudas? → A: No: solo `/admin` y `/admin/proyectos/[slug]`
  (incluido en T91).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Entender el identificador al crear cliente y proyecto (Priority: P1)

El administrador va a dar de alta un cliente nuevo y luego su primer proyecto. Junto a cada campo
"Identificador" lee, sin salir de la página, para qué sirve, dónde aparece, que no se podrá cambiar
después (el nombre sí), qué caracteres admite y un ejemplo. Con eso escribe un identificador correcto a
la primera.

**Why this priority**: es lo que el dueño pidió explícitamente y el único error de esta pantalla que no
tiene arreglo: un identificador mal elegido se queda para siempre en el enlace que reciben los clientes
y en el repo.

**Independent Test**: abrir `/admin` como admin y comprobar que los campos "Identificador" de "Nuevo
cliente" y "Nuevo proyecto" muestran cada uno su ayuda, distinta, y que un lector de pantalla la anuncia
al entrar al campo.

**Acceptance Scenarios**:

1. **Given** un admin en `/admin`, **When** mira el campo "Identificador" de "Nuevo proyecto",
   **Then** lee que es el nombre técnico que aparece en el enlace del proyecto (con la dirección del
   portal, por ejemplo `https://avances.astel.mx/p/tienda-acme`) y en la línea `proyecto:` del archivo
   `.avances.yml` del repo; que no se puede cambiar después y el nombre sí; que solo admite minúsculas,
   números y guiones simples (hasta 64 caracteres); y un ejemplo.
2. **Given** el mismo admin, **When** mira el campo "Identificador" de "Nuevo cliente", **Then** lee
   que solo sirve para agrupar proyectos y para la opción `--cliente` del CLI, que los clientes no lo
   ven, que no se puede cambiar después, el formato y un ejemplo; no menciona el enlace del proyecto.
3. **Given** un campo "Identificador" con un error de validación, **When** el lector de pantalla entra
   al campo, **Then** anuncia tanto la ayuda como el error.
4. **Given** los campos "Nombre" de cliente y proyecto, **When** el admin los mira, **Then** lee que el
   nombre es lo que ve el cliente (en el portal y en el correo de invitación) y que se puede cambiar
   después.

---

### User Story 2 - Saber qué hace cada acción de un proyecto antes de usarla (Priority: P2)

En la página de un proyecto, el administrador entiende cada sección sin preguntar: qué pasa al invitar
a alguien, qué es un token de ingesta, dónde se guarda y por qué se muestra una sola vez, qué ve el
cliente cuando el proyecto está terminado, cuándo conviene reiniciar un spec y qué significa quitar un
miembro.

**Why this priority**: son operaciones que el dueño hace pocas veces, justo las que se olvidan; un
error con un token detiene el avance de un cliente sin que se note de inmediato.

**Independent Test**: abrir `/admin/proyectos/demo` como admin y comprobar que cada sección (proyecto,
miembros, tokens, specs) tiene su explicación, sin JavaScript, y que los textos coinciden con las reglas
vigentes.

**Acceptance Scenarios**:

1. **Given** la sección de miembros, **When** el admin lee la ayuda de "Invitar", **Then** sabe que la
   persona recibe un correo, entra con su correo y un código de 6 dígitos (sin contraseña), que solo
   entran correos invitados y que ve únicamente los proyectos a los que la invitaron.
2. **Given** la sección de tokens, **When** el admin lee la ayuda, **Then** sabe que el token es la
   llave con la que el repo del proyecto envía su avance; que se guarda en GitHub, en el repo del
   proyecto (Settings → Secrets and variables → Actions → New repository secret, nombre
   `AVANCES_TOKEN`), no en Cloudflare; que se muestra una sola vez; que revocar el que usa el repo
   detiene el avance; y cómo cambiarlo sin cortar envíos (generar, guardar en GitHub, revocar el viejo).
3. **Given** la sección del proyecto, **When** el admin lee la ayuda del estado, **Then** sabe qué ve
   el cliente en cada estado (Activo; Terminado con su fecha), que el avance se sigue recibiendo y que
   el repo también puede cambiar el estado con `estado:` en `.avances.yml` (gana el último cambio).
4. **Given** la sección de specs con avance guardado, **When** el admin lee la ayuda, **Then** sabe
   que reiniciar sirve cuando se borró sin merge la rama de un spec y su avance quedó en el portal, y
   que el spec vuelve con el siguiente envío que lo incluya.
5. **Given** la lista de administradores en `/admin`, **When** el admin la lee, **Then** sabe que es
   de solo lectura, que se cambia desde la terminal con la llave maestra y cuál es el comando; el
   comando sale de los textos traducibles, no está escrito en la página.

---

### User Story 3 - Conectar el repo de un proyecto nuevo (Priority: P3)

Después de crear un proyecto, el administrador sigue en la página del proyecto los pasos para que su
repo empiece a reportar: qué archivos copiar, qué poner en `proyecto:` (ya con el identificador real del
proyecto), dónde guardar el token y cómo hacer el primer envío completo.

**Why this priority**: se hace una vez por proyecto; hoy los pasos solo están en `templates/README.md`
del repo del portal, fuera de la pantalla donde se generan el proyecto y el token.

**Independent Test**: crear un proyecto `tienda-acme` desde `/admin`, abrir su página y comprobar que
la guía muestra los pasos con `proyecto: tienda-acme`; seguirlos con el repo de ejemplo deja el avance
visible en `/p/tienda-acme`.

**Acceptance Scenarios**:

1. **Given** un proyecto recién creado, **When** el admin abre su página, **Then** encuentra la guía
   "Conectar el repo" con, en orden: copiar los tres archivos de `templates/` a sus rutas; escribir
   `proyecto: <identificador del proyecto>` y una entrada por cada carpeta de `specs/` en
   `.avances.yml`; generar un token y guardarlo como `AVANCES_TOKEN`; y lanzar el primer envío desde
   GitHub (Actions → avances → Run workflow, marcando `all`).
2. **Given** un proyecto que ya recibió su primer envío, **When** el admin abre su página, **Then**
   la guía aparece cerrada (un clic la abre) y no estorba la lectura de las secciones.
3. **Given** un proyecto que todavía no recibe ningún envío, **When** el admin abre su página,
   **Then** la guía aparece abierta.

### Edge Cases

- Un identificador con caracteres no permitidos: el error de validación de 007 se muestra igual que
  hoy, junto con la ayuda; la ayuda no reemplaza al error.
- Página en 360 px: las ayudas no generan desplazamiento horizontal (los comandos y rutas largas se
  parten o se desplazan dentro de su caja).
- Sin JavaScript: todas las ayudas se leen y, si son plegables, se abren y cierran.
- La pantalla de confirmación (T81) y la del token recién generado ya explican su consecuencia: no se
  duplican ahí las ayudas de la sección.
- El ejemplo del enlace usa la dirección del portal donde se está trabajando (en local, la local), para
  no mostrar una dirección equivocada.
- Un viewer sigue recibiendo el mismo 404 en `/admin`: las ayudas no agregan nada visible ni datos para
  quien no es admin.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El campo "Identificador" de "Nuevo proyecto" MUST mostrar una ayuda que diga: que es el
  nombre técnico del proyecto; que aparece en el enlace del proyecto (dirección del portal + `/p/` +
  identificador) y en `proyecto:` de `.avances.yml`; que no se puede cambiar después y el nombre sí; el
  formato permitido (minúsculas, números y guiones simples, hasta 64 caracteres); y un ejemplo.
- **FR-002**: El campo "Identificador" de "Nuevo cliente" MUST mostrar una ayuda propia: agrupa
  proyectos y se usa en `--cliente` del CLI; los clientes no lo ven; no se puede cambiar después; mismo
  formato; un ejemplo.
- **FR-003**: Los campos "Nombre" (nuevo cliente, nuevo proyecto y "Cambiar nombre") MUST indicar que
  el nombre es lo que ve el cliente y que se puede cambiar.
- **FR-004**: Junto a "Invitar" MUST haber una ayuda con: correo de aviso, entrada con código de 6
  dígitos sin contraseña, registro cerrado (solo correos invitados) y acceso solo a ese proyecto.
- **FR-005**: La sección de tokens MUST explicar: qué es el token; que se guarda como secreto
  `AVANCES_TOKEN` en GitHub (ruta en la interfaz de GitHub), no en Cloudflare; que se muestra una sola
  vez; que revocar el que usa el repo detiene el avance; y los pasos para cambiarlo sin cortar envíos
  (T62).
- **FR-006**: La sección del proyecto MUST explicar los estados Activo y Terminado, qué ve el cliente en
  cada uno, que el avance se sigue recibiendo y que el repo puede cambiar el estado (T41).
- **FR-007**: La sección de specs con avance guardado MUST explicar cuándo se reinicia un spec y qué
  pasa después.
- **FR-008**: La sección de miembros MUST explicar qué significa quitar a alguien (deja de ver el
  proyecto, su cuenta no se borra, se puede volver a invitar) y qué significan "ya entró" y "todavía no
  entra".
- **FR-009**: La página de cada proyecto MUST ofrecer una guía plegable "Conectar el repo" con los
  pasos de US3, usando el identificador real del proyecto. Aparece abierta mientras el proyecto no
  tiene avance guardado de ningún spec (todavía no recibe envíos) y cerrada después (T92, T94).
- **FR-010**: La sección "Administradores" MUST seguir siendo de solo lectura (T82) y su comando MUST
  salir de los textos traducibles; ningún texto visible de `/admin` queda escrito en los componentes.
- **FR-011**: Cada ayuda ligada a un campo MUST estar asociada a ese campo para tecnologías de apoyo, de
  modo que se anuncie junto con la etiqueta y, si hay, junto con el error.
- **FR-012**: Todas las ayudas MUST leerse sin JavaScript, en 360 px sin desplazamiento horizontal y
  con contraste AA; la accesibilidad medida de `/admin` y `/admin/proyectos/[slug]` no baja del umbral
  de 007.
- **FR-013**: El spec MUST NOT cambiar base de datos, servicios de administración, permisos, rutas, el
  CLI ni la vista del cliente.
- **FR-014**: Presentación mixta (T90): la ayuda de cada campo (identificadores, nombres, correo de
  "Invitar") son frases cortas siempre visibles bajo el campo; las explicaciones de sección (proyecto
  y estado, miembros, tokens, specs) van en un bloque plegable cerrado por defecto, con su propia
  pregunta ("¿Qué es un token y dónde se guarda?", T94), que se abre sin JavaScript. La sección
  "Administradores" conserva su nota visible, que ya es corta. Textos exactos en
  `contracts/help-texts.md`.
- **FR-015**: La vista del cliente (`/p/[slug]`) MUST NOT cambiar (T91).

### Key Entities

- **Texto de ayuda**: frase o bloque breve en español, sin datos del usuario salvo el identificador del
  proyecto y la dirección del portal; vive con los demás textos de la interfaz.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El dueño crea un cliente y un proyecto desde `/admin` con un identificador válido a la
  primera, sin consultar documentación fuera de la página.
- **SC-002**: El dueño conecta el repo de un proyecto nuevo siguiendo solo la guía de la página del
  proyecto, hasta ver su avance en el portal.
- **SC-003**: 100 % de los campos "Identificador" y "Nombre" y del campo de "Invitar" tienen ayuda
  asociada que un lector de pantalla anuncia al entrar al campo.
- **SC-004**: 0 textos visibles escritos directamente en los componentes de `/admin`.
- **SC-005**: La puntuación de accesibilidad de `/admin` y `/admin/proyectos/[slug]` se mantiene en
  95 o más (007 dejó 100) en móvil y escritorio.

## Assumptions

- Solo hay un idioma (español) en la v1; los textos nuevos se agregan al mismo archivo de mensajes.
- La vista del cliente no necesita ayudas nuevas (confirmado en el clarify, T91).
- Los pasos de conexión del repo son los de `templates/README.md` vigentes; si cambian, se actualizan
  los dos.
- Las pruebas existentes de 007 (navegador y accesibilidad) siguen siendo la red de seguridad; este
  spec agrega pruebas solo de presencia y asociación de las ayudas.
