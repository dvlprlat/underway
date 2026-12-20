# Quickstart · 009-conexion-github

Guía para comprobar que la conexión con GitHub funciona. Los detalles están en `contracts/` y
`data-model.md`; aquí solo van los pasos y lo que se espera ver.

**Variables en local (T129):** `pnpm dev` y `preview` generan `apps/portal/wrangler.local.jsonc` (copia
de `wrangler.jsonc` que además admite las dos secretas de GitHub) y leen `.dev.vars`; las pruebas de
navegador leen solo `apps/portal/.dev.vars.e2e`.

## 1. Sin App configurada (compatibilidad, SC-006)

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local && pnpm db:seed:local
pnpm check && VITEST_MAX_WORKERS=2 pnpm test && pnpm lint
pnpm bundle && git status --short          # sin cambios: templates/avances.mjs al día
```

- Todas las pruebas existentes de `/api/ingest`, CLI y `/admin` pasan sin cambios.
- Con `.dev.vars` sin las piezas de GitHub, `pnpm dev`: `/admin/proyectos/demo` no muestra
  "Repositorio de GitHub" y `curl -i -X POST localhost:5173/api/github/webhook` responde `404` en
  JSON con `x-robots-tag: noindex`.
- `node templates/avances.mjs push --all` contra el portal local con el token del seed: igual que
  antes (`Enviado: …`).

## 2. Pruebas automáticas de la App (sin red)

`pnpm test` incluye (R14):

- Firma: aviso sin cabecera, con firma de otro secreto o con un byte cambiado → `401`, cero filas
  nuevas en todas las tablas (SC-003).
- Duplicados: la misma entrega dos veces → la segunda responde `duplicate` y no lee.
- Ramas (T102): push normal, rama nueva, push forzado, `before` inexistente, borrado de rama,
  etiqueta y push a la rama principal sin cambios. Cada caso lee los specs de la tabla de R4.
- Comparativa (SC-004): el mismo repo leído por el CLI y por la App deja iguales `spec_states`,
  `events` y `payload_json`, salvo `source`, `sentAt` y los ids.
- Regla 3 (SC-005): ninguna tabla contiene la frase de una tarea de un spec técnico ni de uno con
  `detalle: false`.
- Lista permitida: el lector solo baja el `.avances.yml` y los `tasks.md` del árbol leído; enlaces y
  submódulos dan `unsupported_entry`.
- Config del commit: push incremental con `detalle: false` en la rama y `true` guardado → sin texto.
- Dos pushes casi simultáneos: el segundo no hace lectura completa.
- Dueño: el repo vuelve bajo otra cuenta → `no_access` con `owner_changed`.
- Registros: nunca aparecen token, JWT, PEM, secreto del webhook ni cuerpo del aviso.
- Token de instalación pedido con `repository_ids: [repo]` y solo lectura.
- Bajas (T103): quitar el repo de la instalación → `no_access`; devolverlo → `active` con lectura
  completa pendiente; desconectar conserva `spec_states`.
- Autocurado (T104, T120): una lectura fallida, o sin terminar pasados 45 s, deja
  `needs_full_read`; el siguiente push lee todo.
- `boundary.test.ts`: un viewer recibe 404 en las cuatro actions nuevas sin escribir nada (SC-007).

## 3. Navegador y accesibilidad (local)

Con la configuración de App de prueba en `.dev.vars.e2e` (ver `contracts/admin-github.md`, "Pruebas
obligatorias"), que ya trae `PUBLIC_ORIGIN=http://localhost:5174`:

```sh
pnpm test:e2e
AVANCES_ENV_FILE=.dev.vars.e2e pnpm --filter @avances/portal dev --port 5174 --strictPort   # terminal 1
pnpm test:a11y                                               # terminal 2
```

Esperado: e2e en verde (incluidas las pruebas nuevas de la sección) y accesibilidad ≥ 95 en los
perfiles de siempre.

## 4. Con una App real, antes del merge (dueño e implementador)

Requiere que el dueño haya registrado la App de `avances.astel.mx` con `contracts/github-app.md` y
puesto las cuatro piezas en su `apps/portal/.dev.vars` local. Las secretas las escribe el dueño; no
pasan por el chat, y desde entonces ningún agente abre, lee ni sobrescribe ese archivo (T127). El implementador pone el client ID y el nombre corto en `wrangler.jsonc`.

1. Instalar la App en un repo de prueba con `.avances.yml` (`proyecto: demo`) y dos specs, uno con
   `tecnico: true`.
2. `pnpm dev`, entrar como admin, `/admin/proyectos/demo` → «Actualizar lista»: aparece el repo.
3. «Conectar»: "Lectura correcta: 2 specs actualizados"; `/p/demo` muestra los dos specs; en la D1
   local, `snapshots.source = 'github'` y ningún texto de tareas del spec técnico (consultar
   `spec_states.items_json` y `snapshots.payload_json`).
4. Romper `.avances.yml` en el repo, push y «Volver a leer todo»: aparece el error traducido y el
   avance no cambia. Arreglarlo y releer: correcto.
5. Con esto quedan comprobados contra GitHub real el árbol desde el commit (V13), la llave PKCS#1
   (V1) y el token limitado al repo (V7).

Los avisos no llegan a `localhost`. El push automático se comprueba en producción (§5).

## 5. En producción, después del merge (dueño)

1. `npx wrangler secret list` en `apps/portal`: aparecen `GITHUB_APP_PRIVATE_KEY` y
   `GITHUB_WEBHOOK_SECRET`.
2. En la App (GitHub → Settings → Developer settings → la App → Advanced), la entrega `ping` o la
   primera de instalación aparece con respuesta `200`.
3. Conectar el repo del propio portal al proyecto `avances` desde `/admin/proyectos/avances`. Por
   T103 conviven App y token, y la página muestra el aviso de dos caminos.
4. Marcar una tarea en un spec, push: el nuevo conteo se ve en `/p/avances` en menos de 1 minuto
   (SC-002); en "Advanced", la entrega del push respondió `202`.
5. Anotar cuánto tarda una lectura completa real y cuántas peticiones hace (umbral de 150 specs, T125).
6. Cuando todo funcione, decidir si se revoca el token del portal y se borra su workflow (T103). No
   es obligatorio.
