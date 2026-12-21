# Contrato · Tarea diaria de correos

Servicio `runProgressEmails(deps, now)` en `apps/portal/src/lib/server/notifications/run.ts`. Lo llama la ruta interna
`POST /_tareas/correos` ([`rutas.md`](rutas.md)), que a su vez llama el `scheduled` del envoltorio (R1). Las pruebas lo
llaman directo con un reloj fijo.

## Envoltorio del Worker

- Fuente: `apps/portal/src/worker-entry.ts`, sin imports de SvelteKit ni de `#lib` (lo empaqueta wrangler, no Vite; lo
  revisan `tsc` y las pruebas). Exporta `wrapWorker(worker)`, que devuelve `{ fetch, scheduled }`.
- `scripts/worker-entry.ts` (después de `vite build`, en el script `build` del portal) copia ese archivo a
  `.svelte-kit/cloudflare/worker/worker-entry.ts`, escribe junto a él `entry.js` (`import worker from './index.js'; import {
  wrapWorker } from './worker-entry.ts'; export default wrapWorker(worker);`) y pone `main: "entry.js"` en
  `.svelte-kit/cloudflare/worker/wrangler.json`. Si no encuentra ese archivo o su `main` no es `index.js`, falla el build.
  Se comprueba con `pnpm preview` y `GET /cdn-cgi/local/scheduled` (nunca con `wrangler deploy`, ni en seco).
- `fetch(req, env, ctx)`: si es `POST` y `pathname` cumple `^/baja/[A-Za-z0-9_.-]+/un-clic$`, copia la petición con
  `Origin: env.PUBLIC_ORIGIN` (R8). Todo lo demás pasa igual. Siempre termina en `worker.fetch`.
- `scheduled(controller, env, ctx)`: `ctx.waitUntil(worker.fetch(new Request(env.PUBLIC_ORIGIN + '/_tareas/correos',
  { method: 'POST', headers: { 'content-type': 'application/json', 'x-avances-tarea': <clave> }, body:
  JSON.stringify({ scheduledTime: controller.scheduledTime }) }), env, ctx))`. La clave: `HMAC-SHA256(BETTER_AUTH_SECRET,
  "avances:tarea:correos:v1")` en hex, calculada con Web Crypto.
- `wrangler.jsonc`: `"triggers": { "crons": ["0 14-17 * * *"] }`.

## Algoritmo de `runProgressEmails`

`today` = día de `now` en `America/Mexico_City`; `yesterday` = el anterior. Si `now` es antes de las 8:00 de México (cron
adelantado), no hace nada.

### Paso A · Decidir (solo proyectos sin fila en `notification_runs` para `today`)

Para cada proyecto con `project_notifications.enabled = 1`:

1. Leer `projects` (slug, nombre, cliente, `status`, `closed_at`, `config_json`), la línea base y la fila más reciente de
   `project_days` con `day <= yesterday`.
2. Sin fila de `project_days`: nada (no hay avance todavía). No se escribe `notification_runs`.
3. Línea base vacía (`baseline_json` NULL): `batch` que inserta `notification_runs(today, run_id, digest_json NULL)` y fija la
   línea base al estado leído, con `WHERE EXISTS` del `run_id`. Sin correos.
4. Si no: `digest = progressDigest(...)` ([`resumen.md`](resumen.md)).
   - `null`: inserta `notification_runs(today, run_id, NULL)`; la línea base no se mueve.
   - con resumen: en un solo `batch`, inserta `notification_runs(today, run_id, digest_json, baseline_day)`, inserta una
     entrega `pending` por persona elegible y mueve la línea base (estado leído, `status`, `baseline_day = día de esa fila`,
     `baseline_skip_json = NULL`). Lo segundo y lo tercero con `WHERE EXISTS (SELECT 1 FROM notification_runs WHERE
     project_id = ? AND day = ? AND run_id = ?)`.
5. **Persona elegible**: fila en `project_members`, sin fila en `notification_optouts` para ese proyecto y sin fila en
   `notification_global_optouts`.

### Paso B · Enviar (todas las corridas)

1. Pasar a `failed` las entregas de `today` en `sending` con `updated_at` de hace más de 30 min.
2. Para cada entrega de `today` en `pending`, o en `failed` con `attempts < 3`:
   - tomarla: `UPDATE … SET status='sending', attempts=attempts+1, updated_at=? WHERE … AND status IN ('pending','failed')
     AND attempts < 3`; si no cambió una fila, seguir con la siguiente;
   - volver a comprobar que la persona es elegible y el proyecto sigue con correos encendidos; si no, `skipped`;
   - armar el correo con el `digest_json` de `notification_runs`, la marca y el token de esa persona; enviar;
   - `sent` con `sent_at`, o `failed` con `last_error_code` (nombre del error del servicio; nunca el mensaje completo ni el
     correo).

### Paso C · Limpieza (solo la primera corrida del día que decide algo)

Borrar `notification_runs` y `notification_deliveries` con `day` de hace más de 180 días.

### Registros del Worker

Una línea por proyecto decidido (`id`, `today`, `headline` o `sin novedades`) y una por corrida (`enviados`, `fallidos`,
`omitidos`). Nunca correos, nombres de personas ni contenido.

## Efecto de otras acciones

| Acción | Efecto |
|---|---|
| Encender (Ajustes o alta) | Upsert de `project_notifications` con `enabled = 1`, línea base = estado vivo (`dayState` con config y `spec_states`), o vacía si no hay config |
| Apagar | `enabled = 0`; la línea base se queda (se vuelve a fijar al encender) |
| Borrar el avance de una parte (`resetSpecState`) | Si hay fila en `project_notifications`, agrega el id a `baseline_skip_json` en el mismo `batch` |
| Quitar a una persona | Nada extra: deja de ser elegible y su entrega pendiente queda `skipped` |
| Borrar un proyecto | No hay borrado de proyectos en el portal; las FK borran en cascada si algún día lo hay |

## Pruebas obligatorias (integración con D1 local)

- Dos llamadas a `runProgressEmails` con el mismo `now` y dos en paralelo: una sola fila de `notification_runs` y un correo
  por persona.
- Primera carga con 33 partes terminadas y correos encendidos antes: 0 correos (SC-005).
- Avances a las 7:00 de hoy no entran en el correo de hoy, sí en el de mañana.
- Persona dada de baja entre el paso A y el B: `skipped`, no recibe.
- Envío que falla dos veces y sale a la tercera: un solo `sent`; que falla tres: `failed`, visible en Personas.
- Proyecto apagado, sin personas, o terminado en la base y ahora: sin entregas.
- Borrar el avance de una parte y volver a recibirla el mismo día o al siguiente: sin hito falso.
- Sin la cabecera `x-avances-tarea` o con una incorrecta, la ruta responde `404` y no corre nada.
