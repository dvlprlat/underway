# Research · 013-notificaciones

Decisiones técnicas del plan. Cada una con lo elegido, el porqué y lo descartado. Verificado contra el código de `main`
(`f69418b`) y las dependencias instaladas (SvelteKit 3.5.0, adapter-cloudflare 9.0.1, wrangler 4.171.1).

## R1 · Tarea de las 8:00: Cron Trigger con un Worker envoltorio

**Decisión**: un Cron Trigger de Workers (`triggers.crons`) y un archivo de entrada propio que envuelve el Worker que genera
el adapter. El envoltorio exporta el mismo `fetch` y agrega `scheduled`, que llama a `fetch` con una petición interna a
`POST /_tareas/correos`. Todo el trabajo corre dentro de SvelteKit, con el mismo código, `cloudflare:workers` y Paraglide
que el resto del portal.

- `adapter-cloudflare` 9.0.1 copia `files/worker.js`, que solo exporta `fetch`, y no tiene opción para otros handlers
  (`index.d.ts`: `config`, `platformProxy`, `worker`). Escribe `.svelte-kit/cloudflare/worker/wrangler.json` con
  `main: "index.js"` y apunta `.wrangler/deploy/config.json` a él.
- Un script posterior al build (`scripts/worker-entry.ts`, encadenado en el `build` del portal) copia el envoltorio a
  `.svelte-kit/cloudflare/worker/entry.js` y cambia `main` a `entry.js` en ese `wrangler.json`. `wrangler deploy` lo empaqueta
  como hoy. Workers Builds corre `pnpm run build` y luego `pnpm run ci:deploy` (handoff de 001), así que no cambia nada en el
  panel.
- La petición interna lleva `Content-Type: application/json` (no la frena el CSRF de SvelteKit, que solo mira tipos de
  formulario) y la cabecera `x-avances-tarea` con `HMAC-SHA256(BETTER_AUTH_SECRET, "avances:tarea:correos:v1")` en hex. La
  ruta compara en tiempo constante y, sin cabecera válida, responde el mismo `404` que una ruta inexistente. No hay secreto
  nuevo.
- Horario: `"0 14-17 * * *"` (UTC), es decir 8:00, 9:00, 10:00 y 11:00 en `America/Mexico_City` (UTC−6 todo el año desde
  2022). La primera corrida decide y envía; las otras reintentan (R6). Si México volviera al horario de verano, solo cambia la
  hora de envío: el día se calcula con `Intl` en `America/Mexico_City`.
- Límites (documentación de Cloudflare, plan Paid): un cron puede durar 15 min; los crons van en UTC; una invocación se puede
  perder mientras se propaga un cambio de configuración, y no se garantiza que no se repita. Por eso la corrida es
  idempotente (R5) y hay cuatro.
- Prueba local: `pnpm preview` (que es `wrangler dev` sobre lo compilado) y `GET /cdn-cgi/local/scheduled?cron=0+14+*+*+*`
  (wrangler ≥ 4.139). `vite dev` no corre crons; las pruebas llaman al servicio directo.

**Alternativas**: importar el servicio desde el envoltorio (lo empaquetaría wrangler aparte de Vite: dos copias de
Paraglide y de la marca); un Durable Object con alarma o Workflows (también exigen exportar algo desde el Worker, más
piezas); disparar el envío con la primera visita o ingesta después de las 8:00 (sin tráfico no sale nada); GitHub Actions
programado (servicio externo, constitución IX).

## R2 · Qué se compara: el registro diario de 011

**Decisión**: "cómo quedó el proyecto al cierre de ayer" es la fila más reciente de `project_days` con `day` ≤ ayer (hora de
México). Es un `DayState` de core (`dayState()`): etapas en orden, fecha estimada y, por parte, id, título, estado, total y
hechas. Nunca trae texto de tareas (T154). La línea base guarda un `DayState` igual.

- `project_days` se escribe después de cada ingesta y de borrar el avance de una parte, con el estado completo. La última
  fila de un día es el estado al cierre de ese día; un día sin actividad no tiene fila y vale la anterior.
- El estado del proyecto (activo o terminado) no está en `DayState`: se toma de `projects.status` y `closed_at` al correr la
  tarea. Un cambio entre las 0:00 y las 8:00 entra en el correo de ese mismo día (desviación menor de FR-011, aceptada: es
  una acción de quien administra y no cambia conteos).
- El porcentaje sale de `stateProgress()` de core, el mismo que usan el reporte y el historial, así que el correo muestra
  exactamente lo que mostraba el portal al cierre de ese día (SC-003).
- Si `.avances.yml` marca una parte `tecnico: true`, la etiqueta "Técnico" sale de la config vigente (`projects.config_json`).

**Alternativas**: comparar contra el estado vivo a las 8:00 (mezcla dos días y rompe "lo del día anterior"); contar
`events` (no cubre etapas, partes quitadas ni el porcentaje, y una parte que termina y se reabre el mismo día daría un hito
falso).

## R3 · Reglas de comparación en `packages/core`

**Decisión**: función pura `progressDigest(baseline, current)` en `packages/core/src/digest.ts`, con sus pruebas
(constitución VI y VIII). Recibe dos `{ state: DayState, status, closedAt }` y la lista de partes técnicas; devuelve `null`
(no se manda nada) o un resumen estructurado, sin textos en español. Las reglas exactas están en
[`contracts/resumen.md`](contracts/resumen.md). Lo esencial:

- Mandan correo (FR-001): parte terminada, etapa terminada, proyecto terminado, proyecto reabierto, fecha estimada movida o
  quitada, y bajada de 5 puntos o más del porcentaje (enteros hacia abajo, como el portal).
- Se cuentan si ocurrieron, pero no mandan correo solas (FR-002): bajada menor, tareas agregadas, tareas quitadas, partes
  que salieron del plan, partes que volvieron a desarrollo, tareas terminadas.
- Una etapa cuenta como terminada solo si todas sus partes están terminadas ahora **y** alguna no lo estaba en la línea
  base (por id de parte): renombrar o reordenar etapas no anuncia nada.
- Las partes de una etapa terminada se listan dentro de ella, no sueltas.
- Proyecto terminado en la línea base y ahora: `null`, sin importar lo demás (FR-012).

**Alternativas**: reglas en el portal (las pruebas de dominio y el historial ya viven en core); umbral relativo (5 % del
valor) en vez de 5 puntos (más difícil de explicar al cliente).

## R4 · Línea base y casos que no deben mandar correo

**Decisión**: `project_notifications.baseline_json` (un `DayState`), `baseline_status`, `baseline_day` y
`baseline_skip_json` (ids de partes que no se comparan).

- **Encender** (Ajustes o alta): la línea base es el estado vivo en ese momento (`dayState()` con la config y `spec_states`,
  como `recordProjectDay`). Sin config todavía: línea base vacía.
- **Línea base vacía** (proyecto sin avance al encender): la primera corrida que encuentra estado la llena y no manda nada.
  Así la primera carga, aunque traiga 33 partes terminadas, no avisa (SC-005).
- **Sale un correo**: la línea base pasa a ser el estado comparado. **No sale correo**: no se mueve (FR-001a), y las
  bajadas pequeñas se acumulan.
- **Borrar el avance de una parte** (Ajustes, `/api/admin`, CLI): se agrega su id a `baseline_skip_json`. Mientras esté ahí,
  esa parte no cuenta para hitos ni conteos de cambio, y para medir la bajada se usa en las dos columnas su valor actual. La
  lista se vacía cuando la línea base se mueve. Así, borrar y volver a recibir la misma parte no anuncia una "parte
  terminada" falsa (FR-010).
- **Reconstruir el historial** (T155) escribe días anteriores: no cambia la fila más reciente ni la línea base.
- **Apagar y volver a encender**: se vuelve a fijar la línea base al encender (FR-009).

**Alternativas**: volver a fijar toda la línea base al borrar una parte (perdería las demás novedades del día); fijar la
parte borrada como "por iniciar" (al volver a llegar se anunciaría como terminada).

## R5 · Idempotencia de la corrida

**Decisión**: una fila por proyecto y día en `notification_runs` (PK `project_id, day`), escrita con `ON CONFLICT DO
NOTHING` y un `run_id` aleatorio. En el mismo `db.batch()` se insertan las entregas pendientes y se mueve la línea base, cada
una con `WHERE EXISTS (… run_id = ?)`: solo quien ganó la fila escribe lo demás. D1 ejecuta el `batch` de forma atómica (T21).

- La fila guarda el resumen calculado (`digest_json`, sin texto de tareas) o `NULL` si no hubo nada que contar. Los
  reintentos arman el correo con ese mismo resumen: todos reciben lo mismo aunque el proyecto cambie a las 9:00.
- Dos corridas simultáneas o un cron repetido no duplican nada: la segunda no gana la fila.

**Alternativas**: candado en `rate_limit` (no ata el candado a las escrituras); marcar `last_run_day` en
`project_notifications` (no deja un registro por día para reintentos ni para la pantalla de administración).

## R6 · Envío, reintentos y fallos

**Decisión**: una fila por persona en `notification_deliveries` (PK `project_id, day, user_id`), con `status`
(`pending`, `sending`, `sent`, `failed`, `skipped`), `attempts` y `last_error_code`.

- Antes de enviar, cada entrega se toma con un `UPDATE … SET status = 'sending', attempts = attempts + 1 WHERE status IN
  ('pending','failed') AND attempts < 3`; si no cambió una fila, otra corrida la tiene. Una en `sending` de hace más de 30 min
  (corrida que murió) vuelve a `failed`.
- Justo antes de enviar se comprueba que la persona siga en el proyecto, sin baja de ese proyecto ni de todos: si no,
  `skipped` (FR-007).
- Las corridas de las 9:00, 10:00 y 11:00 solo reintentan entregas del día. Después de 3 intentos queda `failed` y la ve
  quien administra (FR-013, FR-019). Nada se reintenta al día siguiente: ese correo ya sería viejo.
- Un correo por persona (cada uno lleva su enlace de baja), en serie. Con decenas de personas sobra tiempo; D1 cuenta como
  subpetición (10 000 por invocación en Paid).
- Registros del Worker: proyecto (id), día, cuántos enviados y fallidos, y el código de error; nunca correos ni el contenido
  (como T179).
- Limpieza: la corrida de las 8:00 borra `notification_runs` y `notification_deliveries` de más de 180 días.

## R7 · Baja sin sesión: enlace firmado

**Decisión**: el enlace es `PUBLIC_ORIGIN/baja/<token>`, con `token = base64url(userId) "." base64url(projectId) "."
base64url(HMAC-SHA256(k, base64url(userId) "." base64url(projectId)))` y `k = HMAC-SHA256(BETTER_AUTH_SECRET, "avances:baja:v1")`. No se guarda
nada: el portal recalcula y compara en tiempo constante.

- Es imposible de adivinar sin el secreto y no caduca. Si se rota `BETTER_AUTH_SECRET`, los enlaces viejos muestran el
  mensaje genérico y la persona puede darse de baja desde el portal.
- Los ids son internos y no dicen nada a quien vea el enlace. La página solo muestra el nombre del proyecto (FR-016).
- Token mal formado, firma inválida, persona o proyecto inexistente, o persona que ya no es del proyecto: el mismo `404` con
  el mismo cuerpo genérico.
- `Referrer-Policy: same-origin` ya está en todas las respuestas, y la página no carga nada de fuera: el token no sale del
  portal.

**Alternativas**: tabla de tokens aleatorios (una escritura por persona y proyecto, sin beneficio); enlace que pide entrar
con código (lo descartó el dueño en clarify).

## R8 · Baja en un paso desde el programa de correo (RFC 8058)

**Decisión**: cada correo lleva `List-Unsubscribe: <PUBLIC_ORIGIN/baja/<token>/un-clic>` y `List-Unsubscribe-Post:
List-Unsubscribe=One-Click`. Cloudflare Email Sending acepta las dos en `headers` (lista de permitidas; exige `https` y
el valor exacto de la segunda) y no las agrega por su cuenta.

- Gmail y otros mandan `POST` de formulario (`multipart/form-data` según el SHOULD de RFC 8058 §3.1 o
  `application/x-www-form-urlencoded`) con `List-Unsubscribe=One-Click`, sin `Origin` del portal. El CSRF de SvelteKit 3.5 (`is_csrf_forbidden`) rechaza ese `POST` con `403` antes de llegar a la
  ruta, y `csrf.trustedOrigins` no sirve sin `Origin`.
- Por eso el envoltorio de R1, solo para `POST` a una dirección que cumpla exactamente `^/baja/[A-Za-z0-9_.-]+/un-clic$`,
  reemplaza `Origin` por `PUBLIC_ORIGIN` antes de pasarla a SvelteKit. Es seguro porque esa ruta no usa la sesión ni
  cookies: la autoriza el token. Cualquier otra ruta sigue con el CSRF de siempre.
- `/baja/<token>/un-clic` (`+server.ts`) lee `request.formData()` (acepta `multipart/form-data` y `application/x-www-form-urlencoded`)
  y exige el único campo `List-Unsubscribe=One-Click`; responde `200` vacío si el token es válido y `404` si no. `GET` → `405`.
- El enlace del pie del correo lleva a `/baja/<token>` (página con botones). Abrirlo no da de baja (FR-014): un revisor de
  enlaces (por ejemplo, el de Outlook) hace `GET`.

**Alternativas**: `mailto:` en `List-Unsubscribe` (necesitaría Email Routing para recibir); desactivar el CSRF de todo el
portal (`trustedOrigins: ['*']`), inaceptable.

## R9 · Dónde se reactivan: `/correos`

**Decisión**: página nueva `/correos` (con sesión), con la lista de los proyectos de la persona y, por cada uno, si recibe
los correos y un botón para cambiarlo; arriba, si tiene baja de todo, un aviso con "Volver a recibirlos". Se enlaza desde
el pie de cada correo ("Elegir qué correos recibo"), desde la página de baja y desde la cabecera del portal ("Correos").

- Reactivar un proyecto con baja de todo: se quita la baja de todo y se dejan bajas de cada uno de los demás proyectos
  actuales, en un solo `batch`. Así solo vuelve el que eligió.
- Proyecto con correos apagados: "Este proyecto no manda correos de avance", sin botón (FR-017).
- Un administrador ve aquí solo los proyectos donde está invitado, como cualquier persona (T191).

**Alternativas**: un interruptor dentro del reporte de cada proyecto (agrega algo a la vista del cliente y no resuelve la
baja de todo); solo en la página de baja (habría que guardar el correo para volver).

## R10 · Plantillas de correo

**Decisión**: `progressEmail()` en `apps/portal/src/lib/server/email/templates.ts`, con el `layout()` de siempre (marca,
logo de T184, tablas y estilos en línea de T160). El pie cambia solo en este correo: explica por qué lo recibe y lleva los
dos enlaces. Textos en `messages/es.json` con prefijo `email_progress_`. `createSendEmail` acepta `headers` opcionales y
los pasa a `binding.send()`.

- La barra de avance es una tabla de dos celdas con `bgcolor` (Outlook no pinta `div` con ancho). Con imágenes bloqueadas
  se lee igual: no usa imágenes, salvo el logo.
- Asunto y contenido según [`contracts/correo.md`](contracts/correo.md); maquetas en [`maquetas/`](maquetas/README.md).

## R11 · Datos: migración `0003` solo aditiva

Cinco tablas nuevas, sin tocar columnas existentes (detalle en [`data-model.md`](data-model.md)). Los proyectos que ya
existen no tienen fila en `project_notifications`: sin fila = apagado (FR-008), así que no hay que rellenar nada. El código de
`main` sigue funcionando contra el esquema nuevo.

## R12 · Partición, agente y nivel

**Decisión**: un solo spec en tres tramos con dos pausas. Nivel **Alto** en el tramo 1 (reglas de dominio, línea base,
idempotencia, enlace firmado y la excepción de CSRF) y **Medio-alto** en el tramo 2 (pantallas y correo).

- Propuesta (la decide el dueño, W4): tramo 1 con Claude Code, Opus 5.5 · `high`, por la parte de seguridad y los casos borde
  de la comparación; o Antigravity con el modelo más capaz en razonamiento alto si su cuota alcanza para el tramo. Tramos 2 y
  3 con Antigravity en razonamiento alto o Sonnet 5.5 · `high`.
- Revisión independiente: Opus 5.5 · `high` en la pausa 1; Sonnet 5.5 · `high` al cierre.

**Alternativas**: partir en dos specs (correo y baja), que dejaría correos sin baja en producción entre ambos.
