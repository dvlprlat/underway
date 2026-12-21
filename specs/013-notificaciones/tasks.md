---

description: "Lista de tareas de 013-notificaciones"
---

# Tasks: Correos de avance

**Input**: `specs/013-notificaciones/`: plan.md, spec.md, research.md (R1 a R12), data-model.md, contracts/ (`resumen.md`,
`correo.md`, `tarea.md`, `rutas.md`), quickstart.md y maquetas/

**Implementa**: lo decide el dueño (plan, "Tramos, agente y nivel"). Propuesta: tramo 1 (fases 1 y 2) con Claude Code, Opus
5.5 · `high`, o Antigravity en razonamiento alto si su cuota alcanza; tramos 2 y 3 con Antigravity en razonamiento alto o
Sonnet 5.5 · `high`. Relevos solo en las pausas.

**Tests**: incluidos; los contratos traen casos obligatorios.

**Regla del repo**: una tarea por commit, marcada en **ese mismo commit** (`feat(013): … (T0NN)`). Sin agrupar. El portal lee
estos checkboxes.

**Mientras implementas**: corre solo las pruebas del archivo que tocas; `pnpm check` y `pnpm lint` al cerrar cada fase.
Vitest, Playwright y Lighthouse, uno a la vez (14 GB de RAM). Rutas sin prefijo: dentro de `apps/portal/`.

**Siempre**: cero textos fijos (Paraglide); nada de `style="…"` en páginas (los correos sí llevan estilos en línea, como
`templates.ts`); ninguna consulta nueva lee `items_json`; los registros no llevan correos, nombres ni tokens. Nunca corras
`wrangler deploy` (ni `--dry-run`), `pnpm ci:deploy` ni migraciones remotas. `.avances.yml`, el payload, `/api/admin`, el
CLI y el reporte no cambian.

## Phase 1: Datos

**Purpose**: esquema que usan todas las historias.

- [x] T001 Agregar a `src/lib/server/db/schema.ts` las cinco tablas de data-model.md (`project_notifications`, `notification_optouts`, `notification_global_optouts`, `notification_runs`, `notification_deliveries`, con sus PK, FK en cascada y el índice `notification_deliveries(day, status)`), generar `migrations/0003_correos_avance.sql` con `pnpm db:generate`, revisar que solo tenga `CREATE TABLE` y `CREATE INDEX`, aplicarla con `pnpm db:migrate:local` y agregar las tablas a `resetAdminTables` de `src/lib/server/admin/test-fixtures.ts`

---

## Phase 2: Reglas, línea base, tarea y seguridad

**Purpose**: todo lo que decide quién recibe qué. Bloquea las historias. Ningún correo sale todavía: el envío recibe la
plantilla como dependencia.

- [x] T002 [P] Crear `packages/core/src/digest.ts` con `progressDigest` y sus tipos (contracts/resumen.md), exportarlo en `packages/core/src/index.ts` y probar los 21 casos obligatorios en `packages/core/src/digest.test.ts`; `pnpm bundle` sin cambios en `templates/avances.mjs` salvo lo que el bundle agregue por exportación (si cambia, explicarlo en el commit)
- [x] T003 [P] Crear `src/lib/server/notifications/token.ts`: `signUnsubscribeToken`, `verifyUnsubscribeToken` (research R7) y `taskKey` (clave de `x-avances-tarea`, research R1), con Web Crypto y comparación en tiempo constante; pruebas: ida y vuelta, un carácter alterado en cada parte, ids con caracteres raros, otro secreto, cadena vacía y token de más de 300 caracteres
- [x] T004 Crear `src/lib/server/notifications/settings.ts`: `enableNotifications` (fija data-model.md `project_notifications.baseline_json`, `baseline_status`, `baseline_day` y `baseline_at` con el estado vivo, o los deja vacíos sin config), `disableNotifications` y `loadNotificationSettings`; y `src/lib/server/notifications/eligible.ts` (persona elegible, contracts/tarea.md paso A.5). Pruebas de integración con D1: encender, apagar y volver a encender, sin config, persona quitada, baja de proyecto y baja de todo (data-model.md `notification_optouts`, `notification_global_optouts`)
- [x] T005 Hacer que `resetSpec` de `src/lib/server/admin/specs.ts` agregue el id de la parte a data-model.md `project_notifications.baseline_skip_json` en el mismo `batch`, solo si el proyecto tiene fila (research R4); pruebas: con y sin fila, dos partes borradas, id repetido
- [x] T006 Crear `src/lib/server/notifications/run.ts` con el paso A de contracts/tarea.md (decidir: `notification_runs` con `run_id`, entregas `pending` y línea base en un solo `batch` con `WHERE EXISTS`; data-model.md `notification_runs.digest_json`, `compared_day` y `baseline_day`). Pruebas de integración: dos corridas seguidas y dos en paralelo (una fila, entregas una vez), línea base vacía que se llena sin correo, primera carga de 33 partes terminadas sin correo (SC-005), avance de las 7:00 que no entra hoy, proyecto apagado, sin personas, terminado en la base y ahora, y reset sin hito falso al volver a recibir la parte
- [x] T007 Agregar a `src/lib/server/notifications/run.ts` los pasos B y C (enviar con una función `render` y `send` inyectadas; data-model.md `notification_deliveries.status`, `attempts`, `last_error_code`, `sent_at`) y las líneas de registro. Pruebas: falla dos veces y sale a la tercera, falla tres (`failed`), baja entre A y B (`skipped`), `sending` viejo que vuelve a `failed`, limpieza de 180 días, y que ningún registro contiene un correo
- [x] T008 [P] Agregar `headers` opcional a `OutgoingEmail` y `createSendEmail` en `src/lib/server/email/send.ts`; prueba de que se pasan al binding y de que los correos de código e invitación no llevan ninguno
- [x] T009 Crear `src/routes/_tareas/correos/+server.ts` (contracts/rutas.md) y hacer que `src/lib/server/auth/hook.ts` trate `/_tareas/correos` como ruta de token y `/baja/*` sin sesión obligatoria; pruebas: sin clave, clave de otro secreto, `GET`, cuerpo de formulario (todas `404` con el cuerpo de una ruta inexistente) y clave buena (corre `runProgressEmails`)
- [x] T010 Crear `src/worker-entry.ts` con `wrapWorker` (contracts/tarea.md "Envoltorio del Worker"): `fetch` que pone el `Origin` del portal solo en `POST` a `^/baja/[A-Za-z0-9_.-]+/un-clic$` y `scheduled` que llama a `/_tareas/correos`. Pruebas con un Worker falso: la petición reescrita, una ruta parecida que no se reescribe (`/baja/x/un-clic/otra`, `GET`, `/login`), y `scheduled` con la clave correcta dentro de `waitUntil`
- [x] T011 Crear `scripts/worker-entry.ts`, encadenarlo en el script `build` de `package.json` del portal y agregar `"triggers": { "crons": ["0 14-17 * * *"] }` a `wrangler.jsonc` (y a la copia local de `scripts/local-config.ts` si hace falta); prueba del script sobre una carpeta de ejemplo (`main` cambia a `entry.js`, falla si no hay `wrangler.json` o su `main` no es `index.js`); correr quickstart §2

**Pausa 1**: termina el turno y reporta. Revisión independiente (Opus 5.5 · `high`) de reglas, línea base, idempotencia,
token, ruta interna y excepción de CSRF antes de seguir.

---

## Phase 3: User Story 1 - Enterarme por correo de que mi proyecto avanzó (P1) 🎯 MVP

**Goal**: el correo de avance sale con la marca, el porcentaje del cierre del día y el botón al reporte.

**Independent Test**: proyecto encendido, una persona, un avance que termina una parte y una corrida: un correo con la
parte, el porcentaje y el conteo del reporte de ese día y el enlace a `/p/<slug>`.

- [x] T012 [US1] Agregar a `messages/es.json` las claves `email_progress_*` y crear `progressEmail()` en `src/lib/server/email/templates.ts` según contracts/correo.md (asunto, cuerpo en orden, pie propio, texto plano), con las pruebas obligatorias de ese contrato en `src/lib/server/email/templates.test.ts`
  - *Nota (P1-7b)*: `tasksAdded` en `digest.ts` suma tareas de partes que estaban `not_started` (y no entraban en el porcentaje de la línea base); cuidar la redacción al explicar bajadas para no exagerar su causa.
- [x] T013 [US1] Conectar `progressEmail`, la marca (`readBrand`, logo de T184) y los enlaces firmados en la función `render` de `src/lib/server/notifications/run.ts`, con las cabeceras `List-Unsubscribe` y `List-Unsubscribe-Post` (research R8); prueba de integración de punta a punta con D1: avance, corrida y correo simulado con el mismo porcentaje y conteo que `src/lib/server/report.ts` para ese día (SC-003) y sin texto de tareas aunque `items_json` esté lleno (SC-006)
- [x] T014 [P] [US1] Crear `e2e/correos-muestra.ts` (script `correos:muestra` en `package.json`) que escribe los tres correos de las maquetas (`correo-avance`, `correo-bajada`, `correo-terminado`) con `progressEmail` en `e2e/capturas/correos/`, para la pausa 2 y para mandarlos a Gmail y Outlook (quickstart §5); agregar a `e2e/demo-data.ts` la opción `--ayer` (fecha como de ayer las filas de `project_days` del proyecto de ejemplo)

**Checkpoint**: con correos encendidos a mano en D1, la corrida manda el correo correcto.

---

## Phase 4: User Story 2 - Que el correo diga también lo que no salió bien (P1)

**Goal**: bajadas, fechas, partes reabiertas o quitadas se dicen al mismo nivel que los hitos.

**Independent Test**: un avance que termina una parte y agrega tareas en otra (el porcentaje baja): el correo dice las dos.

- [x] T015 [US2] Pruebas de integración en `src/lib/server/notifications/run.test.ts` para los escenarios 1 a 5 de US2 del spec, de punta a punta (avance, corrida, texto del correo): bajada con causa, fecha movida, parte reabierta, nunca "avanzó" si bajó, bajada de 80 % a 74 % sin hitos (sale) y de 62 % a 61 % (no sale; el siguiente correo la cuenta); corregir lo que salga en `digest.ts` o `templates.ts`

---

## Phase 5: User Story 3 - Dejar de recibirlos cuando quiera (P1)

**Goal**: baja en un clic y confirmación sin sesión, baja en un paso desde el programa de correo y reactivación en `/correos`.

**Independent Test**: darse de baja desde el enlace, correr otra vez y no recibir nada (las demás personas sí); reactivar en
`/correos`.

- [x] T016 [US3] Crear `src/routes/baja/[token]/+page.server.ts` y `+page.svelte` (contracts/rutas.md "Página de baja"; maquetas `baja.html`, `baja-lista.html`, `baja-invalida.html`) con las acciones `proyecto` y `todos` (data-model.md `notification_optouts.source`, `notification_global_optouts.source`) y sus textos `unsubscribe_*`; pruebas: `GET` no cambia nada, token alterado, persona quitada y proyecto inexistente con el mismo `404` y el mismo cuerpo, segunda baja igual, `POST` desde otro origen rechazado
- [x] T017 [US3] Crear `src/routes/baja/[token]/un-clic/+server.ts` (solo `POST` con cuerpo `List-Unsubscribe=One-Click`; `source = one_click`); pruebas: cuerpo exacto, otro cuerpo (`400`), token inválido (`404`), `GET` (`405` con `Allow`) y, a través de `wrapWorker`, un `POST` sin `Origin` que da de baja mientras `/login` sin `Origin` sigue en `403`
- [x] T018 [US3] Crear `src/routes/correos/+page.server.ts` y `+page.svelte` (contracts/rutas.md "`/correos"; maquetas `correos.html`, `correos-todos.html`) con las acciones `dejar`, `volver` y `volver-todos` (research R9) y el enlace "Correos" en `src/lib/components/TopBar.svelte` para toda persona con sesión; pruebas: sin sesión redirige a `/login`, proyecto ajeno con el `404` de siempre (viewer y admin no invitado), proyecto apagado sin botón, volver con baja de todo deja bajas en los demás
- [x] T019 [US3] Prueba de navegador `e2e/correos.e2e.ts`: abrir el enlace de un correo simulado, confirmar, ver "Listo", entrar y reactivar en `/correos`, con teclado y a 360 px

**Checkpoint**: MVP completo (US1 a US3), con los correos encendidos a mano.

---

## Phase 6: User Story 4 - Encender los correos por proyecto (P2)

**Goal**: quien administra enciende o apaga por proyecto y ve quién los recibe.

**Independent Test**: encender en un proyecto y no en otro, correr y ver que solo el primero envía; revisar Personas.

- [x] T020 [US4] Agregar la sección "Correos de avance" y las acciones `correos-encender` y `correos-apagar` a `src/routes/admin/proyectos/[slug]/ajustes/` (contracts/rutas.md, maquetas `admin-ajustes.html` y `admin-ajustes-apagados.html`; data-model.md `project_notifications.enabled`, `changed_at`, `changed_by`), con la línea de registro (T179) y las filas nuevas en `src/routes/admin/route-table.ts`; pruebas: viewer y sin sesión con `404`, encender fija la línea base (lo anterior no se anuncia), apagar no borra bajas
- [x] T021 [US4] Mostrar en `src/routes/admin/proyectos/[slug]/personas/` el estado de correos por persona, el último envío y los fallidos de los últimos 7 días (contracts/rutas.md, maqueta `admin-personas.html`; data-model.md `notification_deliveries.sent_at`, `notification_optouts.created_at`), sin forma de reactivar a nadie; pruebas con cada estado y con los correos apagados (no se muestra nada)
- [x] T022 [US4] Hacer que `createProjectWithClient` de `src/lib/server/admin/onboarding.ts` encienda los correos con línea base vacía, y agregar la casilla "Mandar correos de avance" al paso 3 de `src/routes/admin/nuevo/[slug]/` y la línea del resumen final (contracts/rutas.md, maqueta `admin-nuevo-3.html`); pruebas: marcada por defecto, desmarcada apaga, "Hacerlo después" no cambia nada, un proyecto creado por `/api/admin` queda sin fila (apagado)
- [x] T023 [US4] Actualizar `e2e/admin.e2e.ts` con encender, apagar y la casilla del alta, y `e2e/origen.ts` con las acciones nuevas

---

## Phase 7: User Story 5 - Sin inundar a nadie (P2)

**Goal**: a lo más un correo al día por persona y proyecto; nada en cargas iniciales ni correcciones.

**Independent Test**: diez avances en un día con tres partes terminadas: un solo correo con las tres.

- [x] T024 [US5] Pruebas de integración de punta a punta en `src/lib/server/notifications/run.test.ts` para los escenarios 1 a 5 de US5 del spec: diez avances y tres partes en un correo, parte que termina y se reabre el mismo día, primera carga y primera después de encender, borrar el avance de una parte, y martes con novedades frente a miércoles sin ellas (con `--ayer` de T014 como datos); corregir lo que salga

**Pausa 2**: termina el turno y reporta. El dueño compara las capturas y los correos de muestra con las maquetas.

- [x] T025 Agregar a `e2e/capturas.ts` las páginas nuevas (`/baja/[token]` en sus tres variantes, `/correos` en sus dos, Ajustes encendido y apagado, Personas, paso 3 del alta) a 1280 y 360 px, y a `e2e/lighthouse.ts` `/baja/[token]` y `/correos`; correr capturas, `correos:muestra` y Lighthouse (100 de accesibilidad, sin desborde a 360 px)

---

## Phase 8: Verificación y cierre

- [x] T026 Agregar al `README.md` del repo una sección "Correos de avance" para quien instala Underway (qué hacen, que vienen apagados, el Cron Trigger de `wrangler.jsonc` y cómo probarlos en local) y confirmar que `docs/contexto/especificacion-tecnica.md` §1, §6, §8, §9, §10 y §11 coinciden con lo hecho
- [x] T027 Correr quickstart.md §1 a §4 completo y corregir lo que salga
- [x] T028 Escribir `docs/handoff/013-notificaciones.md` (resultados, desviaciones y quickstart §5 y §6 para el dueño) y actualizar `docs/ESTADO.md`

---

## Dependencies & Execution Order

- Fase 1 → fase 2 → US1 → US2 → US3 → US4 → US5 → pausa 2 → cierre.
- T002 y T003 no dependen entre sí; T006 necesita T002 y T004; T007 necesita T006 y T008; T009 necesita T003 y T007; T010 y
  T011 van después de T009. T013 necesita T012. T017 necesita T010. T024 necesita T014.
- No se publica por partes: el merge lleva las ocho fases (correos sin baja no pueden llegar a producción).
- Un solo agente por tramo, en orden. Las `[P]` no comparten archivos, pero no ganan mucho en paralelo por la RAM.

## Parallel Example

```text
Fase 2: T002, T003 y T008
US1: T014 junto a T012
```

## Implementation Strategy

El valor mínimo es US1 + US2 + US3 (correo honesto con baja). US4 agrega el interruptor en pantalla y US5 confirma que no se
inunda a nadie con pruebas de punta a punta. Las pausas sirven para corregir temprano: la primera, lo que decide y protege;
la segunda, lo que se ve.
