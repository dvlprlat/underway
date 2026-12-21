# Handoff · 013-notificaciones

- **Estado:** Terminado (28/28 tareas), a la espera de la revisión del orquestador, el PR y el merge del dueño.
- **Rama:** `013-notificaciones` · **Merge a main:** pendiente.
- **Agente y nivel:** Claude Code, Opus 5.5 · `high` (spec, clarify, plan, tasks, maquetas y revisiones). El plan asignó la
  implementación a Antigravity en razonamiento alto (respaldo Sonnet 5.5 · `high`); los commits de T001 a T025 y de sus
  correcciones no dicen qué agente escribió cada uno (algunos llevan la firma de Opus 5.5). Claude Code, Sonnet 5.5 ·
  `high`: T026 a T028 (cierre).
- **Revisión independiente:** Pausa 1 (reglas, línea base, idempotencia, token, ruta interna y CSRF; P1-1 a P1-7) y una
  segunda revisión (T2-1 a T2-8). Todo está corregido, con un commit por hallazgo. **T026 y T027
  (y este handoff) no han pasado por un revisor.**
- **Diseño:** aprobado por el dueño el 2026-12-20 comparando las capturas y los correos de muestra con las maquetas
  (Pausa 2), con las diferencias de `spec.md`, «Ajustes sobre las maquetas aprobadas».
- **Desbloquea:** nada planeado.

## Qué quedó hecho

Un correo de avance al día por persona y proyecto, a las 8:00 de México, solo si hubo novedades el día anterior, con baja
sin sesión. Rutas relativas a `apps/portal/`, salvo `packages/` y lo que diga lo contrario.

- **Reglas del resumen** en core: `packages/core/src/digest.ts` (`progressDigest`, 21 casos de prueba más los de la
  revisión). Qué avisa: parte, etapa o proyecto terminado, proyecto reabierto, fecha movida o quitada y bajada de 5
  puntos o más frente a la línea base. El porcentaje y el conteo son los del cierre del día; nunca lleva texto de tareas.
- **Datos:** migración `migrations/0003_correos_avance.sql` y `src/lib/server/db/schema.ts`: `project_notifications`
  (encendido y línea base), `notification_runs` (una decisión por proyecto y día), `notification_deliveries` (una entrega
  por persona), `notification_optouts` y `notification_global_optouts`.
- **Tarea diaria:** `src/lib/server/notifications/run.ts` (decidir, enviar, reintentar hasta 3 veces, limpiar lo de más de
  180 días), con su ruta interna `src/routes/_tareas/correos/+server.ts`.
- **Envoltorio del Worker:** `src/worker-entry.ts` y `scripts/worker-entry.ts` (se encadena al `build`; deja `main:
  "entry.js"`). Expone `scheduled` y pone el `Origin` del portal solo en `POST /baja/<token>/un-clic`.
- **Baja:** `src/lib/server/notifications/token.ts` (enlace firmado), `optout.ts`, `src/routes/baja/[token]/` (página de
  dos botones y `un-clic` de RFC 8058) y `src/routes/correos/` (ver y reactivar, con sesión; el administrador no puede
  reactivar a nadie).
- **Correo:** `progressEmail` en `src/lib/server/email/templates.ts`, cabeceras `List-Unsubscribe` y
  `List-Unsubscribe-Post` en `send.ts`, y el enlace «Correos» en la cabecera (`TopBar.svelte`).
- **Administración:** sección «Correos de avance» en Ajustes (`correos-encender` y `correos-apagar`), estado por persona y
  fallidos de 7 días en Personas, y la casilla «Mandar correos de avance» (marcada) en el paso 3 del alta.
- **Pruebas y herramientas:** `e2e/correos.e2e.ts`, `e2e/correos-muestra.ts` (`pnpm correos:muestra`), capturas y
  Lighthouse con las pantallas nuevas, `e2e/origen.ts` con las acciones nuevas.
- **Documentación:** sección «Correos de avance» del `README.md`; contrato (`especificacion-tecnica.md` §1, §6, §8, §9, §10
  y §11) y decisiones T190 a T198; `.avances.yml` ya incluye `013-notificaciones` en «Mejoras».

### Qué se agrega al desplegar (comprobado contra `git diff origin/main`)

- **Migración `0003_correos_avance.sql`:** solo `CREATE TABLE` (cinco tablas) y un `CREATE INDEX`. No borra ni renombra
  nada; el código de `main` actual no la necesita y sigue funcionando con ella.
- **Cron en `apps/portal/wrangler.jsonc`:** `"triggers": { "crons": ["0 14-17 * * *"] }` (UTC: 8:00 a 11:00 en México).
- **Ningún secreto ni variable nuevos.** El enlace de baja y la clave de la tarea se derivan de `BETTER_AUTH_SECRET`
  (que ya existe); el correo sale por el binding `EMAIL` y el remitente de siempre. No cambian `.dev.vars.example`,
  `secrets.required`, `pnpm-lock.yaml`, dependencias ni `.github/`. En `package.json` del portal solo cambian dos scripts:
  `build` (agrega `tsx scripts/worker-entry.ts`) y `correos:muestra`.
- `templates/avances.mjs` cambia respecto de `origin/main` porque el bundle del CLI incluye los esquemas nuevos de core
  (`DIGEST_HEADLINES`, etc.); el envío del CLI no cambia. `pnpm bundle` no deja diferencias contra el bundle de la rama.
  `.avances.yml` y el payload de ingesta quedan igual, sin subir `schemaVersion`.

## Cómo probarlo

Resultados reales del 2026-12-20 en esta rama (14 GB de RAM: todo en secuencia):

```
pnpm install
pnpm check            # 0 errores, 0 advertencias (3356 archivos)
pnpm lint             # prettier y eslint en verde
pnpm test             # core 303, cli 152, portal 1093: 1548 en verde
pnpm test:e2e         # 22/22 (con setup)
pnpm build            # main = entry.js, triggers = "0 14-17 * * *"
pnpm bundle           # sin diferencias en templates/avances.mjs
pnpm --filter @avances/portal capturas         # y correos:muestra
pnpm --filter @avances/portal test:a11y        # 74 mediciones, todas en 100
pnpm exec tsx apps/portal/e2e/origen.ts        # contra preview: 31 acciones ajenas, todas 403
```

La prueba de navegador y Lighthouse usan `apps/portal/.dev.vars.e2e` (local, no está en git). Lighthouse cubre también las
pantallas del cliente: `/`, `/correos`, `/p/demo`, `/p/demo-largo` (resumen, etapas, historial, imprimir),
`/baja/[token]` (página, «Listo» y enlace inválido), además de `/admin` y sus pestañas. Sin desborde a 360 px en las
páginas nuevas (lo comprueban `correos.e2e.ts` y `capturas.ts`).

Recorrido local del quickstart §3, hecho de punta a punta: encender los correos de `demo`, `demo:local -- --ayer`, `build`,
`preview` y `curl '.../cdn-cgi/local/scheduled?cron=0+14+*+*+*'` mandó 2 correos («cambió la fecha de Base del sitio»);
la segunda corrida decidió 0; con las dos personas dadas de baja, la corrida decidió 1 y mandó 0; el `un-clic` respondió
`200` (token inválido `404`, campo distinto `400`, `POST` ajeno sin `Origin` `403`).

**Teclado:** `/baja/[token]` (confirmar con Enter) y `/correos` (reactivar con Enter) los cubre `e2e/correos.e2e.ts`; en
Ajustes, `e2e/admin.e2e.ts` ahora llega a «Apagar los correos» y «Encender los correos» solo con Tab, comprueba que el
foco se ve y los activa con Enter.

## Decisiones tomadas durante la implementación

Las del plan están en `docs/contexto/decisiones.md` (T190 a T198). Las que surgieron después:

- El enlace de baja firma las partes ya codificadas en base64url unidas con punto (P1-7a); el contrato ya lo dice.
- `/_tareas/correos` responde `404` en JSON como el webhook (P1-3); una entrega en `sending` de un día anterior pasa a
  `failed` (P1-4); `scheduled` es `async` y falla si la ruta interna falla (P1-5); `worker-entry.ts` no puede tener
  imports ni re-exports (P1-6).
- Con la línea base de un día posterior a la fila más reciente no se compara ni se escribe corrida (P1-1): encender hoy
  tras un avance de hoy no anuncia ese avance mañana a las 8:00 por error. `baseline_skip_json` conserva atómicamente las
  marcas de borrado posteriores al día comparado (P1-2).
- Encender los correos ya encendidos no reinicia la línea base (T2-4). `tasksAdded` cuenta solo tareas de partes que
  entran en el porcentaje (T2-5). Dejar y volver en `/correos` se rechaza si el proyecto tiene los correos apagados (T2-6).
- `ProgressDigest` lleva `tasksUndone`, para no maquillar una bajada (T2-1). `un-clic` acepta `multipart/form-data` y
  `application/x-www-form-urlencoded` (T2-2).
- `e2e/demo-data.ts` con `--ayer`: si los correos de `demo` están encendidos, fija la línea base en «antes» (anteayer) y
  borra corridas y envíos de `demo`; sin correos encendidos no hace nada (T027).

## Desviaciones del plan o de la especificación técnica

- **Diferencias con las maquetas, aprobadas por el dueño** (`spec.md`, «Ajustes sobre las maquetas aprobadas»): en las
  muestras la marca va en texto porque no hay `BRAND_EMAIL_LOGO_PNG` local (en producción sale el logo si el secreto está
  cargado); la cabecera conserva «Tus proyectos» junto a «Correos»; las fechas usan el formato del portal (`es-MX`); el
  enlace de respaldo del correo solo se corta tras `/` o `-`.
- **Quickstart §3 corregido:** el recorrido original no producía correo. Enciende los correos en `dev`, no en `preview`
  (en `preview` las formas de `/admin` dan `403`: el origen del build es siempre el de producción), y la línea base de
  «antes» la deja `demo:local -- --ayer`. El `curl` de `un-clic` en local necesita `PUBLIC_ORIGIN=https://avances.astel.mx`
  en el archivo de variables del preview, por la misma razón (el envoltorio fija ese `Origin`; en producción coinciden). La
  simulación local de correo no escribe las cabeceras: `List-Unsubscribe` y `List-Unsubscribe-Post` las comprueban
  `templates.test.ts`, `send.test.ts` y `run.integration.test.ts`. README y quickstart ya dicen esto.
- **Desviación menor de FR-011 aceptada en el plan** (`research.md`): un cambio entre las 0:00 y las 8:00 entra en el
  correo de ese mismo día.
- El contrato (`especificacion-tecnica.md` §1, §6, §8, §9, §10 y §11) coincide con lo hecho; no cambia `.avances.yml`, el
  payload de ingesta ni `schemaVersion`.

## Tareas no completadas o justificadas

Nada: 28/28 marcadas.

## Deuda técnica y riesgos

**No verificado** (no se puede hacer en local o sin salir del repo):

- **Gmail y Outlook reales:** logo, lectura con imágenes bloqueadas, celular, y que aparezca el botón «Cancelar
  suscripción» de Gmail (puede tardar con un remitente nuevo) y lleve a la baja (SC-007). Es el quickstart §5, del dueño.
- **El Cron Trigger real:** solo se probó con `/cdn-cgi/local/scheduled`. La primera corrida real será a las 8:00 (UTC-6)
  del día siguiente a encender un proyecto con avance. Se ve en Cloudflare como se explica abajo.
- **Límite de `waitUntil`:** `scheduled` termina la tarea dentro de `ctx.waitUntil`; la documentación habla de hasta 15
  minutos para un cron, pero no se probó con volumen. Con decenas de personas y proyectos sobra margen; si crece, lo que no
  alcance queda en `sending` o `failed` y las corridas de las 9:00 a las 11:00 lo reintentan (hasta 3 veces).
- **Entrega real:** no se detectan rebotes ni quejas (supuesto del spec). Si una dirección rebota, quien administra la
  quita a mano.
- **Rotar `BETTER_AUTH_SECRET`** invalida todos los enlaces de baja ya enviados y la clave de la tarea (se deriva del
  mismo secreto): el cron sigue funcionando con la clave nueva, pero los correos viejos dejarían de dar de baja hasta el
  siguiente. Es consecuencia de no guardar tokens (T193).
- La revisión independiente no vio T026, T027 ni este handoff.

## Lo que el siguiente agente necesita saber

- Una ruta o acción nueva de `/admin` va en `src/routes/admin/route-table.ts`; `e2e/origen.ts` y la prueba de
  frontera salen de ahí (y ahora incluyen `/correos` y `/baja`).
- Un `build` del portal ya no termina en `vite build`: `scripts/worker-entry.ts` falla si el adapter deja de producir
  `main: "index.js"`. Sin él no hay `scheduled`.
- `src/worker-entry.ts` no puede importar nada (`no_bundle: true`).
- La hora de México vive en `src/lib/calendar.ts`. Si cambia, cambia también el cron de `wrangler.jsonc`.
- Una clave `email_progress_*` o `admin_*` de `messages/es.json` sin uso hace fallar una prueba.
- `playwright` no reutiliza un servidor abierto: cierra antes el del puerto 5174.

## Pasos del dueño, después del merge

**Qué hace Workers Builds al desplegar** (`pnpm run build`, luego `pnpm run ci:deploy`): el `build` compila el portal y
arma el envoltorio con `scheduled`; `ci:deploy` aplica la migración `0003` a la D1 de producción (`wrangler d1
migrations apply DB --remote`: cinco tablas nuevas, vacías) y despliega el Worker con el Cron Trigger. No hay que cargar
ningún secreto. Ningún proyecto manda correos hasta que los enciendas: todos los proyectos de hoy quedan apagados.

**Comprobar que el cron quedó activo:** en Cloudflare, Workers & Pages → `avances` → Settings → Triggers → Cron Triggers
debe aparecer `0 14-17 * * *`. Las ejecuciones se ven en Observability, con líneas `notifications: corrida dia=...
decididos=... enviados=... fallidos=...` (sin correos ni contenido).

**Encender los correos de un proyecto para probarlos:**

1. Entra a `https://avances.astel.mx/admin/proyectos/avances/ajustes` y pulsa «Encender los correos». Eso fija la línea
   base con el estado de ese momento: lo anterior no se anuncia.
2. En Personas, invítate al proyecto (los administradores no reciben los correos de proyectos donde no están invitados).
3. Manda un avance que termine una parte, mueva una fecha o baje el porcentaje 5 puntos o más (un push a `main` del repo
   conectado).
4. A las 8:00 del día siguiente llega el correo (SC-002); si no hubo novedades, no llega nada. Si pasa algo raro, Personas
   muestra los envíos fallidos de los últimos 7 días.
5. Abre «Dejar de recibir estos correos» del pie para ver la baja; luego reactiva desde «Correos» en la cabecera.
6. Quickstart §5: con `pnpm dev` y `"remote": true` en el `send_email` de la copia local de wrangler, manda los tres
   correos de las maquetas a una cuenta de Gmail y otra de Outlook y revisa lo de «No verificado» (los HTML de muestra
   salen de `pnpm --filter @avances/portal correos:muestra`).
7. Para una instalación nueva: en el paso 3 del alta la casilla ya viene marcada.
