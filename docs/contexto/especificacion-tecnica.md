# Especificación técnica · Underway

Contrato técnico del sistema. Cualquier cambio a un esquema, endpoint o regla de cálculo se hace en este archivo en el mismo PR que lo implementa, y se anota en la sección de desviaciones del handoff.

Versión del contrato: `schemaVersion: 1` · Fecha: 2026-12-07 · Revisión: 2026-12-08 (decisiones T19 a T27 de `decisiones.md`; se aplicó antes de implementar nada, por eso no sube `schemaVersion`). Spec 002 (2026-12-08): T30 a T38 en §5.3, §7, §8 y §10; no tocan el payload ni `.avances.yml`, así que `schemaVersion` sigue en 1. Spec 003 (T40 a T43): reintentos del CLI, estado del proyecto, `date_changed`, códigos `401`/`413`, formas de `events.detail_json` y acciones de GitHub v7 en el workflow de plantilla. Revisión del orquestador (T44, T45): tope de texto de tareas y fases (§3.1, §3.2), orden de comprobaciones de `/api/ingest`, límites del payload y respuestas `405`/`500` (§5, §5.1). No cambia el formato del payload ni de `.avances.yml`. Spec 005 (T60 a T64): `/api/admin` solo con `ADMIN_TOKEN`, consultas, renombrar, rotación de tokens, códigos de respuesta y sin rate limit en §4 y §5.2; tampoco cambia el payload ni `.avances.yml`. Spec 006 (T70 a T76): reglas de presentación de los avisos en §10 (fecha "antes", suma de tareas, aviso de tareas quitadas, pendientes con fecha); no cambia el payload, `.avances.yml` ni el esquema. Spec 007 (T80 a T84): página `/admin` y su enlace en la cabecera en §10 y una frase en §5.2; no cambia la API, el payload, `.avances.yml` ni el esquema. Spec 009 (T100 a T119): modo App de GitHub (§1, §4.3, §5.4, §6, §9, §10, §11): ruta de avisos nueva, cuatro tablas y `snapshots.source`; el payload y `.avances.yml` no cambian, así que `schemaVersion` sigue en 1. Spec 010 (T140 a T145): el software se llama Underway y el CLI, `underway` (§1, §4), con avisos de licencia en el bundle y `AVANCES_URL` escrita en la plantilla del workflow (§4.2); la API, el payload, `.avances.yml` y el esquema no cambian, así que `schemaVersion` sigue en 1. Spec 011 (T150 a T161): reporte del cliente por pestañas, historial por día y marca fuera del repo (§5.1, §5.2, §6, §8, §9, §10, §11); el payload, `.avances.yml` y el cálculo del porcentaje no cambian, así que `schemaVersion` sigue en 1. Spec 013 (T190 a T198): correos de avance diarios con baja sin sesión (§1, §6, §8, §9, §10, §11): cinco tablas, un Cron Trigger y un envoltorio del Worker; el payload, `.avances.yml`, `/api/admin` y el cálculo del porcentaje no cambian, así que `schemaVersion` sigue en 1.

---

## 1. Componentes

| Componente | Ubicación | Responsabilidad |
|---|---|---|
| Portal | `apps/portal` | UI del cliente y del admin, auth, `/api/ingest`, `/api/admin`, `/api/github/webhook` y lectura de repos con la App de GitHub (spec 009) |
| Core | `packages/core` | Tipos, esquemas zod, parser de `tasks.md`, estado de spec, cálculo de %, limpieza de texto de tareas, diff entre estados, lectura de eventos y tareas guardadas, reglas de los avisos de la vista (T75) y resumen de los correos de avance (`progressDigest`, spec 013) |
| CLI | `packages/cli` | Comando `underway`: lee un repo de cliente, valida, envía; comandos de admin |
| Plantillas | `templates/` | Workflow de GitHub, `.avances.yml` de ejemplo y `avances.mjs` (bundle del CLI) para repos de cliente |

Flujo: push en repo de cliente → workflow ejecuta `node .github/avances.mjs push` → CLI lee `specs/` y `.avances.yml`, valida, calcula y envía JSON a `POST /api/ingest` con el token del proyecto → el Worker valida, guarda snapshot, actualiza el estado por spec y registra eventos → el cliente entra con OTP y ve el estado vigente.

Correos de avance (spec 013, T190 a T197): cada día a las 8:00 de México un Cron Trigger llama, a través del envoltorio del Worker, a `POST /_tareas/correos`; por cada proyecto con correos encendidos se compara el estado al cierre de ayer (`project_days`) con su línea base y, si hay un hito, sale un correo por persona invitada que no se haya dado de baja. Detalle en `specs/013-notificaciones/contracts/`.

Flujo con la App de GitHub (spec 009, §4.3): push en un repo conectado → GitHub manda un aviso firmado a `POST /api/github/webhook` → el portal verifica la firma, responde y, en segundo plano, lee de GitHub `.avances.yml` y `specs/*/tasks.md` de lo que cambió → arma el mismo payload de §5.1 y lo guarda por el mismo camino que `/api/ingest`. Los dos flujos conviven (T103).

---

## 2. Configuración por proyecto: `.avances.yml`

Vive en la raíz del repo del proyecto de cliente. Claves en español porque lo escribe una persona.

```yaml
proyecto: tienda-cliente-x            # slug del proyecto en el portal (obligatorio)
estado: activo                        # activo | terminado (opcional, default activo)
etapas:                               # obligatorio, al menos una
  - nombre: Base del sitio            # obligatorio
    fecha_estimada: 2026-12-20        # opcional, ISO YYYY-MM-DD
    specs:                            # obligatorio, al menos uno
      - id: 001-setup                 # nombre exacto de la carpeta en specs/
        titulo: Preparar el servidor y la base de datos   # obligatorio, lenguaje de negocio
        tecnico: true                 # opcional, default false
      - id: 002-catalogo
        titulo: Catálogo de productos
        detalle: false                # opcional, default true: false oculta la lista de tareas
pendientes_cliente:                   # opcional
  - que: Logotipo en alta resolución
    desde: 2026-12-10                 # ISO YYYY-MM-DD
```

Reglas de validación (esquema zod en `packages/core`, usado por CLI y portal):

- `proyecto`: `^[a-z0-9]+(-[a-z0-9]+)*$`, máx. 64.
- Cada `id` de spec aparece una sola vez en todo el archivo.
- **Todo directorio en `specs/` debe tener entrada en el archivo.** Si falta alguno, el CLI termina con error y lista los faltantes.
- Una entrada cuyo directorio no existe en la rama actual es válida (puede existir en otra rama); el CLI la reporta como aviso, no como error.
- `tecnico: true` implica `detalle: false` aunque no se escriba.
- Fechas inválidas o en otro formato: error.
- Claves desconocidas (por ejemplo, `fecha_estimda`): error. Los nombres de etapa son únicos (una etapa se identifica por su `nombre`). `nombre`, `titulo` y `que` se guardan sin espacios al borde (spec 003).

---

## 3. Lectura de un spec (Spec Kit)

Estructura esperada: `specs/NNN-nombre/` con `spec.md`, `plan.md`, `tasks.md` (los tres opcionales salvo `spec.md`).

### 3.1 Parser de `tasks.md`

- Una tarea es una línea que, tras recortar espacios, coincide con `^- \[( |x|X)\] (.+)$`.
- `hecha = true` si la marca es `x` o `X`.
- Fase: el encabezado `## ...` más reciente antes de la tarea (texto completo, p. ej. `Phase 3: User Story 1 - ...`), recortado a 300 caracteres con `…` al final si es más largo (decisión T44). Se guarda pero en la v1 no se muestra.
- Tareas dentro de bloques de código (```) se ignoran.
- Subtareas con sangría cuentan como tareas.

### 3.2 Limpieza del texto de una tarea (lo que verá el cliente)

Aplicar en este orden:

1. Quitar el ID inicial: `^T\d{3,}\s+`.
2. Quitar marcas: `\[P\]`, `\[US\d+\]`, `\[Story\]` y cualquier `\[[A-Z]{1,4}\d*\]` al inicio.
3. Quitar spans de código cuyo contenido parezca ruta (`/`, `\` o extensión `.\w{1,5}$`).
4. Quitar tokens sueltos que parezcan ruta (contienen `/` y no son URL).
5. Quitar preposiciones colgantes al final (`in`, `en`, `at`, `on`, `para`) y espacios dobles.
6. Si queda vacío, usar "Tarea técnica".
7. Si pasa de 500 caracteres, recortar a 499 (sin espacios al final ni medio par sustituto) y agregar `…`, para un total de 500 como máximo (decisión T44). Hay líneas reales de `tasks.md` de más de 1000 caracteres.

La limpieza es idempotente: aplicarla dos veces da lo mismo que una (el portal vuelve a limpiar lo que ya llega limpio). Los caracteres se cuentan como `string.length` de JavaScript, igual que el esquema del payload.

Precisiones de la implementación (spec 003, `packages/core/src/clean.ts`): en el paso 2, `[P]`, `[US\d+]` y `[Story]` se quitan donde estén y las demás marcas `[A-Z]{1,4}\d*` solo al inicio; los pasos 1 y 2 se repiten hasta que no quede id ni marca al inicio (`[P] T001 ...`); en el paso 4 una URL es un token que empieza con `esquema://`; y los pasos 1 a 7 se aplican hasta un punto fijo (a lo más unas pocas pasadas), lo que garantiza la idempotencia aun en casos raros, como un recorte que deja media URL. Los spans de código que no parecen ruta se conservan con sus backticks.

Ejemplo: `T010 [P] [US1] Create endpoint in src/routes/api/ingest/+server.ts` → `Create endpoint`.

Tests obligatorios en `packages/core` con al menos 15 casos reales del formato de Spec Kit.

### 3.3 Estado de un spec

El estado lo decide el número de tareas de `tasks.md`, no qué archivos existen. Se evalúa en este orden y gana la primera fila que se cumple:

| Condición | `status` | Etiqueta al cliente |
|---|---|---|
| Está en `.avances.yml` pero nunca se ha recibido | `not_started` | Por iniciar |
| Al menos una tarea y alguna pendiente | `in_progress` | En desarrollo (X%) |
| Al menos una tarea y todas hechas | `done` | Terminado |
| 0 tareas y existe `plan.md` o `tasks.md` | `planned` | Planeado |
| 0 tareas y no hay `plan.md` ni `tasks.md` (solo `spec.md`, o carpeta sin archivos reconocidos) | `defining` | En definición |

### 3.4 Cálculo del porcentaje

- Spec: `hechas / total` de su `tasks.md`.
- Etapa: `Σ hechas / Σ total` de sus specs con `status` `in_progress` o `done`. Los specs técnicos cuentan.
- Proyecto: igual, sumando todas las etapas.
- Specs `not_started`, `defining` y `planned` quedan fuera del % y se cuentan aparte como "partes por empezar" (spec 011, T150).
- Redondeo: entero hacia abajo (nunca mostrar 100% si falta una tarea).
- Siempre se muestra junto al conteo: `60% · 12 de 20 tareas`.
- Si una etapa o el proyecto no tiene tareas contables (Σ total = 0), no se muestra porcentaje ni conteo: se muestra "Sin tareas planeadas todavía".

---

## 4. CLI `underway`

Paquete `packages/cli`, binario `underway`, Node 24, sin dependencias nativas.

Distribución en la v1 (decisión T19): mientras el CLI no esté publicado en npm, `packages/cli` genera un bundle de un solo archivo sin dependencias, `templates/avances.mjs`, con la versión del CLI en la cabecera (`// underway 0.3.0 · generado desde packages/cli · no editar a mano`). El repo del cliente copia ese archivo a `.github/avances.mjs` y el workflow lo ejecuta con `node`. Al final del archivo van, como comentarios, los avisos de licencia de Underway y de las librerías que incluye (T143). `node .github/avances.mjs --version` imprime la misma versión. Para actualizarlo se vuelve a copiar el archivo. Cuando el CLI se publique en npm, el workflow pasa a `npx` y este archivo desaparece de `templates/`.

| Comando | Qué hace |
|---|---|
| `underway validar` | Valida `.avances.yml` contra `specs/`. Sale con código 1 si hay errores. |
| `underway push` | Valida, construye el payload con los specs que cambiaron y lo envía. |
| `underway push --all` | Envía todos los specs de la rama actual (alta de un proyecto avanzado). |
| `underway push --base <sha>` | Fuerza el commit base del diff. |
| `underway push --dry-run` | Imprime el payload sin enviar. |
| `underway admin cliente crear --slug --nombre` | |
| `underway admin cliente renombrar --cliente --nombre` | Cambia solo el nombre; el slug nunca cambia (decisión T63). |
| `underway admin proyecto crear --cliente --slug --nombre` | |
| `underway admin proyecto renombrar --proyecto --nombre` | Cambia solo el nombre (decisión T63). |
| `underway admin proyecto listar` | Clientes con sus proyectos, estado y número de miembros (decisión T61). |
| `underway admin proyecto estado --proyecto --estado activo\|terminado` | |
| `underway admin invitar --proyecto --email` | Crea el usuario si no existe y lo hace miembro. |
| `underway admin quitar --proyecto --email` | |
| `underway admin miembros --proyecto` | Miembros del proyecto (decisión T61). |
| `underway admin token crear --proyecto` | Imprime el token una sola vez. No revoca los anteriores; avisa cuántos otros vigentes hay (decisión T62). |
| `underway admin token listar --proyecto` | Id, prefijo, fechas y estado de cada token; nunca el token ni su hash (decisión T61). |
| `underway admin token revocar --id` | |
| `underway admin spec reiniciar --proyecto --spec` | Borra el estado de un spec (rama borrada sin merge). |
| `underway admin usuario admin --email [--quitar]` | Marca (o desmarca) a un usuario como administrador; lo crea si no existe. Es la forma de crear el primer admin en producción (decisión T28). |

Variables de entorno: `AVANCES_URL` (dirección del portal; ver abajo), `AVANCES_TOKEN` (ingesta), `AVANCES_ADMIN_TOKEN` (admin), `GITHUB_EVENT_BEFORE` y `AVANCES_DEFAULT_BRANCH` (las pasa el workflow; ver 4.1).

`AVANCES_URL` (decisión T182):

- `underway push` usa `https://avances.astel.mx` si falta o está vacía.
- `underway admin` la exige: sin ella, o si no es válida, sale con código 1, escribe el error en stderr y no hace ninguna petición. Solo admite `https`, o `http` cuando el host es `localhost`, `127.0.0.1` o `[::1]`; rechaza usuario y contraseña, query y fragmento. El error no repite el valor. La ayuda (`underway admin`) no necesita ni la llave ni la dirección.

### 4.1 Qué specs envía `push` (lógica de ramas)

Spec Kit trabaja cada spec en su rama; el portal guarda el último estado de cada spec, no el de una rama.

1. Determinar commit base:
   - `--base` si se pasó.
   - Si no, `GITHUB_EVENT_BEFORE` (en el workflow: `github.event.before`) si existe y no es `0000000000000000000000000000000000000000`.
   - Si el commit elegido no existe en el clon (`git cat-file -e <sha>^{commit}` falla, por ejemplo tras un force-push), descartarlo y seguir con el siguiente paso.
   - Si no, `git merge-base HEAD origin/<rama principal>`. La rama principal es `AVANCES_DEFAULT_BRANCH` (el workflow pasa `github.event.repository.default_branch`); si no está, la que apunte `origin/HEAD`; si no, `main`.
   - Si no hay base posible, comportarse como `--all`.
   - Un `--base` que no existe en el clon es un error (código 1), no se descarta: lo pidió la persona (spec 003).
   - El envío lleva `baseCommit` = la base elegida, o `null` cuando no hubo base o con `--all` (salvo que también se pase `--base`), y `full: true` con `--all` o sin base.
2. `git diff --name-only <base> HEAD -- specs/ .avances.yml` → ids de spec cuyo directorio cambió y si `.avances.yml` cambió.
3. Enviar solo esos specs (o todos con `--all`). `config` (el `.avances.yml` completo) se envía solo si `.avances.yml` cambió en el diff o si se usa `--all` (decisión T14).
4. Si ningún spec cambió y `.avances.yml` tampoco, no enviar nada y salir con código 0.
5. Si el portal responde `400 missing_config` (el proyecto todavía no tiene config guardada), el CLI termina con error y sugiere `underway push --all`.
6. Si el envío falla por red, `429` o `5xx`, el CLI reintenta 2 veces con espera corta; si sigue fallando, termina con código 1 para que el workflow quede en rojo y se pueda reejecutar (reejecutar usa el mismo `github.event.before`, así que reenvía lo mismo). Los demás `4xx` no se reintentan: terminan con código 1 mostrando `error` y `message` (decisión T40).

Consecuencia: una copia vieja de un spec en `main` nunca pisa el avance de su rama, porque `main` solo envía ese spec cuando su carpeta cambia ahí, es decir, al hacer merge. Lo mismo vale para la config: una rama vieja solo reemplaza la config del portal si ella misma modifica `.avances.yml`.

Arranque antes de que el portal esté en línea: el repo del cliente puede tener su `.avances.yml` y su workflow desde el primer día. Mientras no exista el secreto `AVANCES_TOKEN`, el CLI valida, avisa que no hay token y sale con código 0. Cuando el proyecto se da de alta, `underway push --all` (con el workflow manual) carga lo acumulado.

### 4.2 Workflow para repos de cliente (`templates/github-workflow.yml`)

```yaml
name: avances
on:
  push:
    branches: ['**']
  workflow_dispatch:
    inputs:
      all:
        description: Enviar todos los specs (--all)
        type: boolean
        default: false
jobs:
  push:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: node .github/avances.mjs push ${{ inputs.all && '--all' || '' }}
        env:
          AVANCES_TOKEN: ${{ secrets.AVANCES_TOKEN }}
          AVANCES_URL: https://avances.astel.mx # cámbiala por la dirección de tu portal
          GITHUB_EVENT_BEFORE: ${{ github.event.before }}
          AVANCES_DEFAULT_BRANCH: ${{ github.event.repository.default_branch }}
```

El CLI no necesita `npm install`: `.github/avances.mjs` es el bundle copiado de `templates/avances.mjs`. El nombre del paquete npm se define al publicar; entonces el paso `run` cambia a `npx --yes <paquete-cli>@1 push`.

### 4.3 Lectura por la App de GitHub (spec 009)

Alternativa al workflow: el portal lee el repo. Detalle en `specs/009-conexion-github/` (`research.md` R1 a R17 y `contracts/`).

- **Conexión** (T101, T116): el desarrollador instala la App de la instancia en GitHub y elige repos; un admin asigna repo → proyecto en `/admin/proyectos/[slug]`. Un repo por proyecto y un proyecto por repo, identificados por el id numérico del repo. Nadie inicia sesión con GitHub en el portal.
- **Qué se lee** (T102, T109): mismas equivalencias que §4.1. Push normal: base = `before`. Rama nueva, push forzado o `before` inexistente: base común con la rama principal (`compare/{principal}...{after}` → `merge_base_commit`). Sin base común: toda la rama. Borrado de rama o etiqueta: nada. En la rama principal, si la base común es el propio commit nuevo: nada (como el CLI; un push forzado hacia atrás en esa rama no se guarda hasta que un push posterior toque esos specs o se use «Volver a leer todo»). Al conectar, en "Volver a leer todo" y tras una lectura fallida (autocurado, T104): toda la rama principal (`full: true`, `baseCommit: null`). Riesgo aceptado: la lectura de autocurado reemplaza con la copia de la principal el avance de specs que avanzan en otras ramas (como un `push --all` desde `main`) hasta que cada rama vuelva a hacer push. Una lectura en curso (`read_started_at`) no obliga a leer todo; con más de 45 s cuenta como `timeout` (T120). Con más de 150 specs (en el repo para una lectura completa, o cambiados en un push), la lectura no corre en segundo plano: la completa solo desde «Volver a leer todo» (T125); a lo más 6 peticiones simultáneas a GitHub. Un spec cambió si el SHA de su carpeta `specs/<id>` difiere entre el árbol base y el nuevo; `.avances.yml` cambió si difiere el SHA de su blob.
- **Archivos** (T110, T121, T122): solo `.avances.yml` y `specs/<id>/tasks.md`, con ruta y SHA sacados del árbol leído, `blob` `100644` o `100755`, tope de 1 MB; `spec.md` y `plan.md` cuentan por su presencia. Cuando hay algo que leer se baja el `.avances.yml` del commit nuevo, haya cambiado o no. Un `.avances.yml` o `tasks.md` que existe pero no es un archivo normal (enlace simbólico, submódulo o directorio), o `specs` o `specs/<id>` enlace o submódulo, hacen fallar la lectura (`unsupported_entry`).
- **Validación y guardado** (T106, T121): `parseAvancesYaml` y `checkCoverage` (core) sobre la config del commit leído, como el CLI, que también decide `detalle` y `tecnico`; el payload cumple §5.1 con `project` = `proyecto` de esa config (debe ser el slug del proyecto conectado), lleva `config` solo si el blob cambió respecto de la base o la lectura es completa, y se guarda con `applyIngest` (pasos 6 a 9 de §5.1, `planIngest`, un solo `batch`). Mismos eventos, límites y errores; `snapshots.source = 'github'`.
- **Regla 3** (T100): el texto de tareas de specs `tecnico: true` o `detalle: false` se descarta antes de guardar (`toPayloadSpec` y `sanitizePayload`); nunca se guarda ni se registra.
- **Fallas** (T115, T120): una lectura fallida no guarda avance; deja en la conexión un código de error y un detalle corto que `/admin` muestra en español, y marca la siguiente lectura como completa.
- **Dueño** (T123, T127): la conexión guarda la cuenta dueña. Si el id del repo leído no coincide o el repo pasó a otra cuenta, queda `no_access` (`owner_changed` en el segundo caso) y el admin reconecta.

---

## 5. API

Todas las respuestas llevan `X-Robots-Tag: noindex`. Errores en JSON: `{ "error": "<codigo>", "message": "<texto>", "detail": <opcional> }`.

Códigos de `/api/ingest` (decisiones T43 y T45): `401 unauthorized` (sin token, token inválido o revocado), `413 payload_too_large`, `429 rate_limited`, `400 invalid_payload`, `403 project_mismatch` (el `project` del payload o el `proyecto` de la config efectiva no es el proyecto del token), `400 missing_config`, `400 unknown_spec`, `405 method_not_allowed` (cualquier método distinto de `POST`, con `Allow: POST`) y `500 internal_error` (falla inesperada, por ejemplo de D1; no se guarda nada). Todas en JSON con la forma de arriba.

### 5.1 `POST /api/ingest`

- Auth: `Authorization: Bearer <token de ingesta>`. Se compara el hash SHA-256 con `ingest_tokens.token_hash` de tokens no revocados. Sin token, o con uno inválido o revocado: `401 unauthorized`.
- Tamaño: un cuerpo de más de 1 MB (1 048 576 bytes) responde `413 payload_too_large` sin procesarlo (T43).
- Orden de comprobaciones (decisión T45). Cada paso que falla responde y termina; ninguno escribe:
  1. `Content-Length` declarado mayor que 1 MB → `413 payload_too_large` (sin leer el cuerpo ni consultar D1).
  2. Token ausente, con formato inválido, inexistente o revocado → `401 unauthorized`.
  3. `INGEST_RATE_LIMITER` con el id del token → `429 rate_limited`.
  4. Leer el cuerpo contando bytes con tope de 1 MB (un `Content-Length` ausente o falso no lo salta) → `413 payload_too_large`.
  5. JSON inválido o fuera del esquema (incluidos los límites de abajo y `schemaVersion`) → `400 invalid_payload` con `detail`.
  6. `project` del payload distinto del slug del proyecto del token → `403 project_mismatch`.
  7. Sin `config` en el envío ni `projects.config_json` guardada → `400 missing_config`.
  8. `proyecto` de la config efectiva distinto del slug del proyecto del token → `403 project_mismatch`.
  9. Algún `specs[].id` fuera de la config efectiva → `400 unknown_spec`.
  Cualquier excepción no prevista (lectura o `batch` de D1) → `500 internal_error`, sin guardar nada.
- Límites del payload (decisión T45, parte de `400 invalid_payload`): a lo más 500 specs, ids únicos; por spec, `tasks.total` ≤ 10 000 y `tasks.done` ≤ `tasks.total`; si viene `items`, `items.length` = `tasks.total` y el número de `items` con `done: true` = `tasks.done`; `items[].text` de 1 a 500 caracteres y `items[].phase` de hasta 300 o `null` (el CLI ya los recorta, §3.1 y §3.2).
- `schemaVersion` distinto de `1`: `400 invalid_payload`, con un mensaje que pide actualizar `.github/avances.mjs` (T43).
- `detail` de `400 invalid_payload`: lista de `{ "path": "specs[0].tasks.total", "message": "..." }` en español (`path` vacío para la raíz o un cuerpo que no es JSON). `detail` de `400 unknown_spec`: `{ "specs": ["..."] }` (spec 003).
- Rate limit: binding de Rate Limiting de Workers `INGEST_RATE_LIMITER` (sección 9), 60 requests por periodo de 60 s, con el id del token como clave. Si se excede: `429 rate_limited`. El límite es aproximado: Cloudflare lo cuenta por ubicación, no de forma global.
- `config` es opcional (ver 4.1). La config efectiva es la del payload si viene; si no, `projects.config_json`. Si no hay ninguna: `400 missing_config`. Una `config_json` guardada que ya no cumple el esquema se trata como ausente (spec 003).
- El proyecto del token debe coincidir con el `project` del payload y con `proyecto` de la config efectiva; si no, `403 project_mismatch`.

Payload (claves en inglés, contrato interno):

```json
{
  "schemaVersion": 1,
  "project": "tienda-cliente-x",
  "branch": "003-carrito",
  "commit": "a1b2c3d",
  "baseCommit": "9f8e7d6",
  "sentAt": "2026-12-15T18:04:00Z",
  "full": false,
  "config": { "...": ".avances.yml ya parseado y validado; opcional: solo si cambió o con --all" },
  "specs": [
    {
      "id": "003-carrito",
      "files": { "spec": true, "plan": true, "tasks": true },
      "tasks": { "total": 20, "done": 12 },
      "items": [
        { "text": "Crear el resumen del carrito", "done": true, "phase": "Phase 3: User Story 1 - Carrito" }
      ]
    }
  ]
}
```

- `items` se omite en specs `tecnico: true` o `detalle: false` (regla: lo que no se muestra no se envía ni se guarda, T100). El portal descarta `items` de esos specs si llegan; con la App de GitHub (§4.3) los descarta antes de guardar.
- `items[].text` llega ya limpio (sección 3.2); el portal vuelve a aplicar la limpieza por seguridad.

- Todo `specs[].id` del payload debe existir en la config efectiva. Si alguno no existe, se rechaza el request completo con `400 unknown_spec` y la lista de ids en `detail`; no se guarda nada.

Procesamiento (decisión T21). D1 no tiene transacciones interactivas: primero se lee y se calcula todo, y después se escribe con un solo `db.batch()`, que D1 ejecuta de forma atómica.

1. Hacer las comprobaciones en el orden de arriba (incluida la validación con zod y `unknown_spec` contra la config efectiva).
2. Leer `projects` y las filas de `spec_states` de los specs del payload.
3. Calcular, sin escribir:
   - la fila de `snapshots`;
   - si vino `config`: por cada etapa (identificada por `nombre`) cuya `fecha_estimada` cambió de un valor a otro o se quitó, un evento `date_changed`; poner la primera fecha a una etapa que no tenía no genera evento (decisión T42). La nueva `config_json` y `config_received_at`. `projects.status` cambia solo si `config.estado` es distinto del `estado` de la `config_json` guardada antes (o si no había): `terminado` → `finished` con `closed_at` = hora de recepción; `activo` → `active` con `closed_at` = NULL. El comando `admin proyecto estado` (005) escribe los mismos campos; gana el último cambio (decisión T41);
   - por cada spec del payload: su `status` (sección 3.3), comparado con `spec_states` actual: evento `tasks_added` si `total` sube **y el total anterior era mayor que 0** (pasar de `not_started` o `planned` a `in_progress` no genera aviso), `tasks_removed` si baja, `status_changed` si cambia el estado; y el upsert de `spec_states`.
4. Escribir todo con un solo `db.batch([...])`.
5. Registrar el día en `project_days` (spec 011, T154): se releen la config y `spec_states` y se guarda el estado completo del proyecto. Ocurre después del `batch`; si falla, se anota en la consola y la respuesta no cambia.
6. Responder `200 { "snapshotId": "...", "updatedSpecs": ["003-carrito"], "events": 2 }`.

Se acepta la condición de carrera entre la lectura del paso 2 y la escritura del paso 4: dos requests simultáneos del mismo proyecto podrían calcular eventos sobre el mismo estado anterior. Con un solo desarrollador por proyecto es poco probable, y el estado final de `spec_states` sigue siendo el del último request.

### 5.2 `/api/admin/*`

- Auth: solo `Authorization: Bearer <ADMIN_TOKEN>` (secreto del Worker), comparado en tiempo constante (decisión T60). Una sesión del navegador, aunque sea de un admin, no sirve; el hook de sesión no lee la sesión en `/api/admin` (T36, acuerdo A4). La API llama a las funciones de servicio de `apps/portal/src/lib/server/admin/`; la página `/admin` de 007 las llama directo desde form actions con `requireAdmin`, sin pasar por la API. Dar o quitar el permiso de administrador solo se hace aquí (o con el CLI), nunca desde la página (T82).

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/admin/clients` | | `200 { clients }`: clientes con sus proyectos y número de miembros (T61) |
| `POST /api/admin/clients` | `{ slug, name }` | `201 { client }`; `409 client_exists` |
| `PATCH /api/admin/clients/:slug` | `{ name }` | `200 { client, previousName, changed }` (T63) |
| `POST /api/admin/projects` | `{ clientSlug, slug, name }` | `201 { project }`; `404 client_not_found`, `409 project_exists` |
| `PATCH /api/admin/projects/:slug` | `{ status?, name? }` (al menos uno) | `200 { project, previousName, changed: { status, name } }` (`name`: T63; `status`: T41) |
| `GET /api/admin/projects/:slug/members` | | `200 { members }` (T61) |
| `POST /api/admin/projects/:slug/members` | `{ email }` | `201` (membresía nueva) o `200` `{ email, userCreated, membershipCreated, notified }`; crea usuario si no existe (`inviteMember`) |
| `DELETE /api/admin/projects/:slug/members/:email` | `{}` | `204`; `404 member_not_found` |
| `GET /api/admin/projects/:slug/tokens` | | `200 { tokens }`: id, prefijo y fechas, sin `token` ni hash (T61) |
| `POST /api/admin/projects/:slug/tokens` | `{}` | `201 { id, token, prefix, createdAt, otherActive }` (token en claro una sola vez; los anteriores siguen vigentes, T62) |
| `DELETE /api/admin/tokens/:id` | `{}` | `200 { token, changed }` (revoca; `changed: false` si ya estaba revocado); `404 token_not_found` |
| `POST /api/admin/projects/:slug/specs/:specId/reset` | `{}` | `204` (borra la fila de `spec_states`; conserva snapshots y eventos, y registra el día en `project_days`, T154); `404 spec_state_not_found` |
| `PUT /api/admin/admins/:email` | `{}` | `200 { user, userCreated, changed }` (crea si no existe, `is_admin = 1`, sin correo) |
| `DELETE /api/admin/admins/:email` | `{}` | `200 { user, changed }` (`is_admin = 0`; no borra al usuario); `404 user_not_found` |

Reglas comunes (spec 005; detalle en `specs/005-admin/contracts/admin-api.md`):

- Sin llave válida, ruta desconocida o método sobre una ruta inexistente: `404 not_found`, siempre con
  el mismo cuerpo (no revela qué existe). Método no admitido en una ruta existente: `405
  method_not_allowed` con `Allow`.
- Cuerpo de más de 16 KiB: `413 payload_too_large`. JSON inválido o fuera del esquema de core: `400
  invalid_body` con `detail` (`{ path, message }`). Correo inválido: `400 invalid_email`. Otros "no
  existe": `404 client_not_found`, `project_not_found`, `user_not_found`. Falla inesperada: `500
  internal_error`.
- `message` sale de Paraglide (`admin_error_<código>`) y siempre en español, sea cual sea `PORTAL_LANG` (spec 014: el handler corre dentro de `withLocale('es', …)`; la API es un contrato para el CLI y no cambia con el idioma de la instancia). Fechas en ISO 8601 UTC; `status`
  es `active` o `finished`.
- Los slugs, ids de spec y correos de la ruta se decodifican con `decodeURIComponent`; un slug o id de
  spec con formato inválido cuenta como inexistente.
- Todo método distinto de `GET` debe llevar `Content-Type: application/json` y un cuerpo JSON (`{}` si
  no hay datos): sin ese tipo, la protección CSRF de SvelteKit responde `403` en producción antes de
  llegar a la API (verificado en SvelteKit 3.5, spec 005). El CLI lo hace siempre.
- Sin límite de frecuencia propio (decisión T64): una petición sin llave cuesta dos SHA-256 y no toca
  D1; la llave debe ser aleatoria y larga (32 bytes).

### 5.3 `/api/auth/*`

No se monta en la v1 (decisión T34): responde 404. El login, la sesión y la salida usan form actions
de `/login` y `/logout` que llaman a `auth.api.*` en el servidor. Ver sección 7.

### 5.4 `POST /api/github/webhook` (spec 009)

Avisos de la App de GitHub. Sin sesión (como `/api/ingest`); la excepción del hook es la ruta exacta (T127). Contrato completo en `specs/009-conexion-github/contracts/webhook.md` (decisiones T107, T108, T113, T114).

- Orden de comprobaciones: App sin configurar → `404 not_found`; `Content-Length` > 25 MB → `413 payload_too_large`; faltan `X-GitHub-Event`, `X-GitHub-Delivery` o `X-Hub-Signature-256` → `400 bad_request`; cuerpo leído > 25 MB → `413`; firma HMAC-SHA256 del cuerpo crudo con `GITHUB_WEBHOOK_SECRET` inválida → `401 invalid_signature`; JSON fuera del esquema del evento → `400 invalid_payload`; entrega ya registrada → `200 {"duplicate": true}`. Otro método → `405 method_not_allowed` con `Allow: POST`; falla inesperada → `500 internal_error`.
- `ping` → `200`; `installation` e `installation_repositories` → se aplican antes de responder (`200`), y un `added` sin acceso a todos los repos relee además la lista completa en `waitUntil` (T133); `push` → `202` siempre (conectado o no) y la lectura de §4.3 sigue en `waitUntil`; otro evento → `200 {"ignored": true}`.
- Sin límite de frecuencia propio; nada toca D1 antes de verificar la firma.

---

## 6. Base de datos (D1, Drizzle)

Todas las tablas se definen completas en el spec 001 para que los specs paralelos no choquen en migraciones. Ids: texto (UUID v7 o nanoid). Fechas: enteros epoch ms (`integer({ mode: 'timestamp_ms' })`).

Tablas de Better Auth: `user`, `session`, `account`, `verification` y `rateLimit` (esta última porque el rate limit del login se guarda en base de datos, sección 7), generadas con su CLI para Drizzle y sqlite. Campo adicional en `user`: `is_admin` (boolean, default false). El CLI (paquete `auth` 1.7) genera las columnas en snake_case y nombra la tabla SQL del modelo `rateLimit` como `rate_limit` (en Drizzle se exporta como `rateLimit`); se deja tal como lo genera el CLI (spec 001).

Migraciones (decisión T20): solo agregan (expand/contract). Ninguna migración borra ni renombra una columna o tabla en el mismo cambio que deja de usarla: primero se publica el código que ya no la usa y en un cambio posterior se elimina. Así, el código anterior sigue funcionando contra el esquema nuevo durante el deploy.

| Tabla | Columnas | Notas |
|---|---|---|
| `clients` | `id`, `slug` (único), `name`, `created_at` | |
| `projects` | `id`, `client_id` → clients, `slug` (único), `name`, `status` (`active`\|`finished`), `closed_at`, `config_json`, `config_received_at`, `created_at`, `history_backfilled_at` | `config_json` = última `.avances.yml` recibida. `history_backfilled_at` (spec 011): cuándo se rellenó el historial anterior; NULL = pendiente (T155) |
| `project_members` | `project_id`, `user_id`, `created_at` | PK compuesta |
| `ingest_tokens` | `id`, `project_id`, `token_hash`, `prefix` (primeros 6 chars, para identificarlo), `created_at`, `last_used_at`, `revoked_at` | El token en claro nunca se guarda |
| `snapshots` | `id`, `project_id`, `branch`, `commit`, `base_commit`, `received_at`, `payload_json` | Historial completo; base para avisos e IA futuros |
| `spec_states` | `project_id`, `spec_id`, `status`, `tasks_total`, `tasks_done`, `items_json`, `has_spec`, `has_plan`, `has_tasks`, `branch`, `commit`, `snapshot_id`, `updated_at` | PK (`project_id`, `spec_id`). Estado vigente de cada spec |
| `events` | `id`, `project_id`, `spec_id` (nullable), `stage_name` (nullable), `type` (`tasks_added`\|`tasks_removed`\|`status_changed`\|`date_changed`), `detail_json`, `snapshot_id`, `created_at` | Alimenta los avisos "Se agregaron 2 tareas" y "Fecha ajustada". `detail_json` (spec 003): `tasks_added`/`tasks_removed` → `{"from":10,"to":12}`; `status_changed` → `{"from":"planned","to":"in_progress"}` (sin estado previo cuenta como `not_started`); `date_changed` → `{"from":"2026-12-20","to":"2027-01-10"}` o `"to":null`, con `stage_name` y `spec_id` NULL |
| `project_days` | `project_id` → projects (borra en cascada), `day` (`AAAA-MM-DD`, hora de México), `stages_json`, `recorded_at` | Spec 011 (T154). PK (`project_id`, `day`). Estado del proyecto al cierre de cada día con actividad: etapas, fechas y, por parte, id, título, estado y conteos. Nunca texto de tareas |
| `github_installations` | `id` (id de GitHub), `account_login`, `account_id`, `account_type`, `status` (`active`\|`suspended`\|`deleted`), `created_at`, `updated_at` | Spec 009 (T112, T117) |
| `github_repositories` | `id` (id del repo en GitHub), `installation_id`, `full_name`, `available`, `updated_at` | Repos a los que la App tiene acceso; los mantienen los avisos y "Actualizar lista" |
| `github_connections` | `id`, `project_id` (único, borra en cascada) → projects, `repo_id` (único), `installation_id`, `repo_full_name`, `default_branch`, `status` (`active`\|`no_access`), `needs_full_read`, `read_started_at`, `owner_id`, `connected_by`, `connected_at`, `last_attempt_at`, `last_read_at`, `last_read_branch`, `last_read_commit`, `last_error_code`, `last_error_detail`, `last_error_at` | Repo asignado a un proyecto (T101, T103, T115). Desconectar borra la fila y conserva el avance |
| `github_deliveries` | `delivery_id` (PK), `event`, `received_at` | Avisos ya procesados; se borran a los 7 días (T113) |

| `project_notifications` | `project_id` (PK, borra en cascada), `enabled`, `changed_at`, `changed_by`, `baseline_json`, `baseline_status`, `baseline_day`, `baseline_skip_json`, `baseline_at` | Spec 013 (T192, T196). Sin fila = correos apagados. `baseline_json` es un `DayState`: nunca texto de tareas |
| `notification_optouts` | `user_id`, `project_id`, `source` (`link`\|`one_click`\|`portal`), `created_at` | PK (`user_id`, `project_id`). Baja de una persona en un proyecto (T193) |
| `notification_global_optouts` | `user_id` (PK), `source`, `created_at` | Baja de todos los proyectos, también los futuros |
| `notification_runs` | `project_id`, `day`, `run_id`, `compared_day`, `baseline_day`, `digest_json`, `created_at` | PK (`project_id`, `day`). Decisión diaria por proyecto (T197); `digest_json` NULL = sin correo |
| `notification_deliveries` | `project_id`, `day`, `user_id`, `status` (`pending`\|`sending`\|`sent`\|`failed`\|`skipped`), `attempts`, `last_error_code`, `updated_at`, `sent_at` | PK (`project_id`, `day`, `user_id`). Sin cuerpo ni dirección. Se borran a los 180 días, con `notification_runs` |

`snapshots.source` (spec 009): `token` (por defecto, filas anteriores) o `github`.

Índices: `projects.slug`, `project_members.user_id`, `ingest_tokens.token_hash`, `events(project_id, created_at)`, `github_repositories.installation_id`, `github_deliveries.received_at`, `notification_deliveries(day, status)`.

---

## 7. Autenticación

- Better Auth, adaptador Drizzle con proveedor `sqlite`, instancia creada por request en `hooks.server.ts` a partir de `env.DB`, con `import { env } from 'cloudflare:workers'` (en Workers los bindings no existen fuera del handler). Con `@sveltejs/adapter-cloudflare` 9 no hay `event.platform`; el adapter provee `cloudflare:workers` también en `pnpm dev` (spec 001). Opciones base ya escritas en `apps/portal/src/lib/server/auth/options.ts` (`authOptions({ db, sendVerificationOTP })`).
- El adaptador se importa de `@better-auth/drizzle-adapter` (verificado en 1.7.30, spec 001; `better-auth/adapters/drizzle` sigue existiendo como reexportación).
- Plugin `emailOTP`: `otpLength: 6`, expiración de 10 minutos (`expiresIn: 600`, nombre verificado en 1.7.30), `disableSignUp: true`, 3 intentos por código (`allowedAttempts`, valor por defecto), `storeOTP: 'hashed'` (el código no se guarda en claro).
- Sin handler HTTP (decisión T34): el portal no monta `/api/auth/*`. `/login` tiene dos form actions (`solicitar`, `verificar`) que llaman a `auth.api.sendVerificationOTP` y `auth.api.signInEmailOTP`; `/logout` acepta solo POST (un GET responde 405, decisión T38) y llama a `auth.api.signOut`. Un hook lee la sesión con `auth.api.getSession({ headers, returnHeaders: true })`, copia los `Set-Cookie` de la renovación y llena `locals.user` y `locals.session`. En `/api/ingest` y `/api/admin` el hook no crea la instancia de Better Auth ni lee sesión (`locals.user = null`): esas rutas se autentican por token (decisión T36, acuerdo A4).
- Mensajes (decisión T35): incorrecto, vencido, usado y agotado se muestran con un solo mensaje y el mismo código de estado, porque para un correo no invitado la librería siempre responde "incorrecto".
- `sendVerificationOTP` envía con el binding `EMAIL` y no bloquea la respuesta: usar `waitUntil` de `cloudflare:workers` (la documentación de Better Auth recomienda no esperar el envío para evitar ataques de tiempo).
- Sesión: `expiresIn` 30 días (`60 * 60 * 24 * 30`), renovación diaria (`updateAge: 60 * 60 * 24`). `advanced.backgroundTasks.handler = waitUntil` y `advanced.ipAddress.ipAddressHeaders = ['cf-connecting-ip']`. En local, `.dev.vars` sobreescribe `PUBLIC_ORIGIN` con `http://localhost:5173` para que la cookie funcione sin HTTPS.
- Rate limit de Better Auth: `rateLimit: { enabled: true, storage: "database" }` (tabla `rate_limit`, modelo `rateLimit`). En Workers la memoria no se comparte entre isolates, así que el almacenamiento en memoria no sirve. `enabled: true` va explícito porque Better Auth solo lo activa por defecto en producción. **Verificado en 1.7.30 (spec 002):** ese limitador solo corre en el handler HTTP, que la v1 no monta (T34), y su clave es siempre IP + ruta; queda configurado pero inerte.
- Límites del login (decisiones T23, T30 y T34), aplicados por las form actions sobre la misma tabla `rate_limit` con claves propias (`avances:...`) y el algoritmo atómico de Better Auth: solicitudes de código 3 por 60 s por IP (`cf-connecting-ip`) y 3 por hora por correo (HMAC-SHA256 del correo normalizado con `BETTER_AUTH_SECRET`, invitado o no; decisión T37). La ventana cuenta desde la última solicitud permitida; verificaciones 5 por 60 s por IP. Al excederse, no se envía correo y la respuesta es la misma para invitados y no invitados. Detalle en `specs/002-acceso/data-model.md`.
- Validación de correo (decisión T36, acuerdo A3): `normalizeEmail` (sin espacios y en minúsculas) y `emailSchema` (zod, máximo 254 caracteres) de `packages/core`, usados por `/login`, `inviteMember` y el CLI.
- Invitar = crear fila en `user` (email normalizado: sin espacios y en minúsculas; `email_verified = false`) si no existe + fila en `project_members`. Si la membresía es nueva, se envía un aviso por correo (decisión T31, plantilla en §8); si ya existía, no. Si el aviso falla, la membresía queda y el resultado lo informa a quien invita (`inviteMember` devuelve si creó al usuario, si la membresía es nueva y si el aviso se envió). Evaluado en 002 (research R4): no se usa el plugin `admin` (agrega columnas `role`, `banned`, `banReason`, `banExpires` e `impersonatedBy` y un modelo de roles que duplica `is_admin`); `inviteMember` inserta con Drizzle en un solo `db.batch()` (`id = newId()`, `name = ''`; `project_members.created_at` lo fija el código). El handoff de 002 lo documenta.
- Un correo no invitado que pide código recibe la misma respuesta que uno invitado (no revelar quién existe), pero no se envía correo.

## 8. Correo

- Binding en `wrangler.jsonc`: `"send_email": [{ "name": "EMAIL" }]`. En local (`pnpm dev` y `wrangler dev`) no se envía nada: miniflare guarda cada correo en `apps/portal/.wrangler/tmp/email/<id>/` (`email-text/` y `email-html/`) y no lo imprime en la consola (verificado en 002); con `"remote": true` se envían de verdad. `vite.config.ts` ignora `.wrangler/` en el watcher de dev para que escribir ese archivo no recargue la página.
- Remitente: `avances@astel.mx` (variable `MAIL_FROM`) con nombre visible "Avances · Astel" (T33), que sale de `BRAND_NAME` (T153). El dominio `astel.mx` está dado de alta en Cloudflare Email Service (SPF y rebotes verificados, DKIM visto en el panel; 2026-12-08).
- Nombre del portal en correos y pantallas: `BRAND_NAME`; en esta instancia, "Avances · Astel" (T33, T153).
- Diseño (T160): tablas, estilos en línea y letra del sistema, sin imágenes, salvo el logo opcional (T184): con `BRAND_EMAIL_LOGO_PNG`, la franja de arriba lleva un `<img>` de 140 px de ancho con la URL absoluta `PUBLIC_ORIGIN/marca/logo-correo.png?v=<versión>` y el nombre de la marca como `alt`, con la misma letra que hoy tiene el nombre, para que con imágenes bloqueadas se lea igual. Sin el valor, el correo queda como antes. El texto plano no cambia. Gmail y Outlook no muestran SVG: por eso es un PNG.
- Plantilla del OTP: asunto "Tu código de acceso: 123456", cuerpo en HTML y texto plano, con el nombre del portal, el código grande, la vigencia de 10 minutos y una línea para quien no lo pidió. Textos desde Paraglide.
- Correo de avance (spec 013, T190 a T193; contrato en `specs/013-notificaciones/contracts/correo.md`): asunto con el proyecto y el hito principal ("Tienda en línea: terminó la etapa Base del sitio"), porcentaje y conteo del cierre del día comparado, qué terminó, qué cambió (bajadas, tareas agregadas o quitadas, fechas movidas, partes que salen o se reabren) al mismo nivel, botón a `PUBLIC_ORIGIN/p/<slug>` y pie con "Dejar de recibir estos correos" (`/baja/<token>`) y "Elegir qué correos recibo" (`/correos`). Cabeceras `List-Unsubscribe: <PUBLIC_ORIGIN/baja/<token>/un-clic>` y `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058, T195). Nunca texto de tareas. Un correo por persona.
- Plantilla del aviso de invitación (decisión T31): asunto "Te invitaron a ver el avance de [proyecto]", cuerpo en HTML y texto plano, con el nombre del portal, el proyecto y su cliente, el enlace a `PUBLIC_ORIGIN/login` y la explicación de que se entra con un código que llega por correo. Nunca lleva un código ni un enlace que inicie sesión por sí solo. Textos desde Paraglide.

## 9. Configuración del Worker

`wrangler.jsonc` del portal:

- `d1_databases`: binding `DB`.
- `send_email`: binding `EMAIL`.
- `ratelimits`: binding `INGEST_RATE_LIMITER` para `/api/ingest`:

  ```jsonc
  "ratelimits": [
    { "name": "INGEST_RATE_LIMITER", "namespace_id": "1001", "simple": { "limit": 60, "period": 60 } }
  ]
  ```

  `period` solo admite 10 o 60 segundos. El conteo es por ubicación de Cloudflare, así que el límite es aproximado.
- `vars`: `PUBLIC_ORIGIN = "https://avances.astel.mx"`, `MAIL_FROM = "avances@astel.mx"`.
- Secretos (`wrangler secret put`): `BETTER_AUTH_SECRET`, `ADMIN_TOKEN`.
- Idioma del portal (spec 014), opcional: `PORTAL_LANG`, `es` (predeterminado) o `en`. Se carga en `vars` del `wrangler.jsonc` de cada instancia o con `wrangler secret put PORTAL_LANG`; en local, en `.dev.vars` (`scripts/local-config.ts` lo conserva para wrangler, como los `BRAND_*`). No es un secreto, pero no debe cargarse solo en el panel de Cloudflare: el siguiente `wrangler deploy` reemplaza las variables del panel por las de `wrangler.jsonc`. Se interpreta recortando, pasando a minúsculas y tomando lo anterior a `-` o `_` (`en-US` → `en`); sin valor o vacío es `es` sin aviso, y un valor inválido es `es` con un `console.warn` `portal_lang_invalid` (una vez por isolate). Este repo (la instancia de Astel) no lo define: ahí solo hay un comentario junto a `vars`. No va en `secrets.required`.
- App de GitHub (spec 009, T111), opcional por instancia: variables `GITHUB_APP_CLIENT_ID` y `GITHUB_APP_SLUG` en `vars` (vacías hasta registrar la App) y secretos `GITHUB_APP_PRIVATE_KEY` (PEM PKCS#1 o PKCS#8) y `GITHUB_WEBHOOK_SECRET`. Sin las cuatro, la App se considera no configurada: no hay sección en `/admin` y `/api/github/webhook` responde `404`. No van en `secrets.required`; en local, `dev` y `preview` usan copias generadas e ignoradas por git que sí los nombran (T129): `wrangler.local.jsonc` para `dev` y `wrangler.local.preview.jsonc`, hecha a partir de la config del build, para `preview`. Con `AVANCES_ENV_FILE=<archivo>` (solo pruebas) se usa ese archivo de variables en lugar de los valores de `.dev.vars`. Registro de la App: `docs/guias/github-app.md`.
- Marca de la instancia (spec 011, T153), opcional: `BRAND_NAME` (hasta 60 caracteres), `BRAND_LOGO_SVG` y `BRAND_ICON_SVG` (SVG de hasta 5 KB), cargados con `wrangler secret put` para que no estén en el repo y se conserven al publicar. Sin ellos, "Underway" y su ícono. No van en `secrets.required`; en local, como las de GitHub (T129).
- Logo de los correos (T184), opcional: `BRAND_EMAIL_LOGO_PNG`, un PNG en base64 en una sola línea (hasta 3 KiB ya decodificado, que en base64 caben en los 5 KiB de un secreto). Debe empezar con la firma PNG y traer su cabecera IHDR; se muestra a 140 px de ancho y el alto sale de su proporción (máximo 80 px). Un valor inválido se ignora con un aviso sin imprimirlo y los correos van sin logo. Se carga con `wrangler secret put` y, en local, como los demás `BRAND_*`.
- Cron Trigger (spec 013, T194): `"triggers": { "crons": ["0 14-17 * * *"] }` (UTC; 8:00 a 11:00 de México). `adapter-cloudflare` 9 solo exporta `fetch`; `scripts/worker-entry.ts`, encadenado en `pnpm build`, pone como `main` de `.svelte-kit/cloudflare/worker/wrangler.json` un `entry.js` que envuelve el Worker con `wrapWorker` (`src/worker-entry.ts`): agrega `scheduled`, que llama a `POST /_tareas/correos` por dentro, y pone el `Origin` del portal en `POST /baja/<token>/un-clic` (T195). Sin secretos nuevos. En local: `pnpm preview` y `GET /cdn-cgi/local/scheduled`.
- Ruta: dominio personalizado `avances.astel.mx`.
- `workers_dev: false` y `preview_urls: false`: el único origen público es `avances.astel.mx`. Un segundo origen en `*.workers.dev` rompería la protección CSRF (`paths.origin`) y las cookies de Better Auth, y las URLs de preview usarían la D1 de producción.

SvelteKit 3: `paths.origin` en `vite.config.ts` con el origen público (protección CSRF de formularios). Nombre verificado en SvelteKit 3.5 (existe desde 3.0).

Deploy (decisión T20): Workers Builds, conectado a GitHub, con rama de producción `main`. Su comando de deploy aplica las migraciones remotas y después despliega: `pnpm run ci:deploy`, que equivale a `pnpm db:migrate:remote && wrangler deploy` (el script lo crea el spec 001). Configuración de Workers Builds:

- **Git branch:** `main`.
- **Deploy command:** `pnpm run ci:deploy`.
- **API token:** token de usuario con los permisos del token que Workers Builds genera por defecto más **D1 · Edit**. El token por defecto no incluye D1, y sin ese permiso falla `wrangler d1 migrations apply --remote`.
- **Builds de ramas que no son de producción:** desactivados en la v1. Si se activan, su comando debe ser `wrangler versions upload`, nunca migraciones; esas versiones usan la misma D1 de producción.
- Node 24 desde `.node-version`; pnpm desde `packageManager` en `package.json`.

## 10. Interfaz

Rutas:

| Ruta | Quién | Contenido |
|---|---|---|
| `/login` | Público | Paso 1: correo. Paso 2: código de 6 dígitos. |
| `/` | Sesión | Si el usuario tiene un proyecto, redirige a él; si tiene varios, lista con el avance de cada uno (spec 011, T152); si no tiene ninguno, mensaje. Para un admin, "sus proyectos" son todos los del portal, ordenados por cliente y nombre (decisión T32). |
| `/p/[slug]` | Miembro o admin | Reporte: Resumen (spec 011) |
| `/p/[slug]/etapas`, `/p/[slug]/historial` | Miembro o admin | Reporte: Etapas e Historial (`?todo=1`, completo) |
| `/p/[slug]/imprimir` | Miembro o admin | Todo el reporte en un documento, sin lista de tareas |
| `/marca/logo.svg`, `/marca/icono.svg` | Público | Marca de la instancia (T153); sin sesión ni cookies |
| `/marca/logo-correo.png` | Público | Logo de los correos (T184), `image/png`; `404` si no hay `BRAND_EMAIL_LOGO_PNG`. `ETag` del contenido y, con `?v=<versión vigente>` en la URL, caché inmutable de un año; sin ella, una hora. Sin sesión ni cookies |
| `/baja/[token]` | Público (enlace firmado) | Baja de los correos de avance (spec 013): de ese proyecto o de todos; `GET` no cambia nada. Enlace inválido o de quien ya no es del proyecto: `404` genérico. `/baja/[token]/un-clic` solo `POST` del programa de correo (RFC 8058) |
| `/correos` | Sesión | Qué proyectos le mandan correos de avance a la persona; dejar o volver a recibirlos (T193). Enlace "Correos" en la cabecera |
| `/_tareas/correos` | Interna | Solo `POST` del envoltorio del Worker con la clave `x-avances-tarea`; sin ella, `404` (T194) |
| `/admin` | Admin | Inicio: proyectos que necesitan atención, al corriente y terminados (`?terminados=1`). Spec 012. Con `?state=<dirección>` (regreso de instalar la App) va al paso 2 de ese alta (T177). |
| `/admin/nuevo`, `/admin/nuevo/[slug]` | Admin | Alta en tres pasos: cliente y nombre, repo, invitación (`?paso=`) |
| `/admin/proyectos/[slug]` | Admin | Un proyecto: Resumen, con avisos, avance por parte, repo y personas |
| `/admin/proyectos/[slug]/personas` | Admin | Invitar, volver a invitar, quitar |
| `/admin/proyectos/[slug]/repositorio` | Admin | Conexión de GitHub (spec 009) y llaves de envío (tokens de ingesta) |
| `/admin/proyectos/[slug]/ajustes` | Admin | Nombre, dirección, cliente, terminar o reabrir, borrar el avance guardado de una parte |
| `/admin/clientes`, `/admin/administradores` | Admin | Clientes (crear, renombrar); administradores, de solo lectura (T82) |

Administración (specs 007 y 012, decisiones T80 a T84 y T170 a T180; detalle en `specs/012-admin-guiada/contracts/`):

- Basta la sesión normal de 30 días si es de un admin (T80). Sin sesión, `/login?redirectTo=…`; con sesión de viewer, el mismo 404 (estado y texto visible) que un proyecto inexistente, también en cada `load` y form action (cada una vuelve a comprobar el permiso antes de leer o escribir). `/admin` no tiene layout visual propio para que ese 404 no revele nada.
- Las form actions llaman a los servicios de `lib/server/admin/` (T60). Se pinta en el servidor sin JavaScript de cliente (`csr = false`) y con `Cache-Control: private, no-store`.
- Quitar un miembro, revocar una llave, desconectar el repo y borrar el avance de una parte pasan por una pantalla de confirmación del portal: el primer envío no cambia nada (T81).
- La llave nueva se muestra una sola vez, en la respuesta del formulario, con el nombre del secreto (`AVANCES_TOKEN`) y cuántas otras vigentes hay; recargar esa respuesta puede generar otra (T83).
- La cabecera del portal muestra a un admin el enlace "Administración" en todas las páginas con sesión; un viewer no lo ve ni recibe ese dato (T84).
- Avisos (T170): calculados en cada visita, solo en proyectos activos, en este orden: repo sin acceso, última lectura fallida, sin repo ni llave, sin avance recibido, nadie invitado, y ningún cliente ha entrado a los 3 días de la primera invitación.
- Dirección (identificador) del proyecto: se crea a partir del nombre (T172) y se corrige solo mientras nada la use (T174). Cliente y proyecto se crean juntos o no se crea ninguno (T173).
- Correos de avance (spec 013): Ajustes enciende o apaga los del proyecto; Personas muestra quién los recibe, quién se dio de baja, el último envío y los fallidos de los últimos 7 días; el paso 3 del alta trae la casilla "Mandar correos de avance" marcada (T192). Quien administra no puede reactivar la baja de nadie.
- Volver a invitar (T175): mismo correo de §8, solo a miembros que no han entrado; 1 por hora por persona y proyecto, 30 correos de invitación por hora por administrador.

`/logout` solo acepta POST (formulario "Cerrar sesión"); un GET responde 405 (decisión T38). La página de error (`+error.svelte`, spec 002) muestra un texto según el código (404, 503 o genérico) y nunca el mensaje del error, la URL ni el slug: el 404 de un proyecto ajeno y el de uno inexistente son la misma página.

Reporte del proyecto (spec 011, T150 a T159; detalle y textos en `specs/011-reporte-cliente/contracts/paginas.md`, reglas del historial en `contracts/historial.md`). Reemplaza la vista única de 004 y 006:

- **Encabezado fijo**: nombre, cliente, última actualización (fecha y hora de `America/Mexico_City`, T52), porcentaje, barra y "X de Y tareas, sin contar N partes por empezar". Terminado: fecha de cierre.
- **Resumen**: partes terminadas, en desarrollo y por empezar; próxima fecha (si ya pasó, lo dice, T152); tareas terminadas y cambio de alcance en los últimos 7 días; "Pendiente de tu parte" y "En qué estamos trabajando", con 5 elementos como máximo.
- **Etapas**: en el orden de `.avances.yml`, con fecha, la anterior si cambió en 30 días (T70) o "Terminada en {mes}" si se puede sostener (T157), estado, conteo y porcentaje. Cada parte con título, estado, conteo, porcentaje, "Técnico" y, si `detalle` es true en la config vigente, sus tareas en un desplegable cerrado. Con 12 partes o menos, todo abierto; si no, solo las etapas en marcha.
- **Historial**: porcentaje al cierre de cada semana (lunes a domingo), causa de cada bajada y cambios por semana (T156). Con menos de dos semanas de registro, sin gráfica.

Al cliente se le dice "partes" y no se le muestra el id del spec (T151). Números y fechas con `Intl` en `es-MX` (T55), o en `en-US` si la instancia está en inglés (ver "Idioma del portal" abajo); las fechas estimadas son de calendario, sin conversión. Sin config válida: nombre, cliente y "todavía no hay avance publicado". Todas responden con `Cache-Control: private, no-store`, no se hidratan (`csr = false`, T76) y comprueban el acceso cada una por su cuenta (T158).

Accesible (contraste AA, navegable con teclado), responsive desde 360 px. Sin JavaScript obligatorio para leer la vista (SSR).

### Idioma del portal (spec 014)

Un idioma por instancia, elegido con `PORTAL_LANG` (§9): `es` (base, el de la instancia de Astel) o `en` (inglés de EE. UU.). Detalle en `specs/014-idioma-ingles/contracts/`.

- **Estrategia (Paraglide, `["custom-instance", "baseLocale"]`):** el idioma lo decide un solo módulo, `src/lib/i18n/locale.ts` (`instanceLocale()`, `localeForRecipient()` y `withLocale()`). En el servidor la estrategia se define en `src/lib/server/locale-hook.ts` (la importa `hooks.server.ts`); en el navegador lee el `lang` del documento (`src/hooks.client.ts`). Ninguna cookie, dirección ni `Accept-Language` cambia el idioma. La misma estrategia va en `vite.config.ts` y en el script `paraglide` de `apps/portal/package.json`.
- **Dónde aplica:** páginas (incluidas las de error, `/baja/*` y `/correos`) y su `<title>`, y los tres correos (código, invitación y avance), que se arman dentro de `withLocale(localeForRecipient({ email }), …)`; el `lang` del HTML del correo es el del correo. No cambian: `/api/ingest`, `/api/github/webhook`, `/api/admin` (su `message` siempre en español, §5.2), el CLI y los mensajes de validación de `.avances.yml` (vienen de core, en español); tampoco el contenido que mandan los repos ni las claves de `.avances.yml`.
- **Formatos por idioma** (`src/lib/format.ts`, un perfil por idioma): español `es-MX`, hora de 24 horas ("14:05"); inglés `en-US`, hora de 12 horas ("2:05 PM"), fechas como "December 20, 2026", día de la semana con coma ("Tuesday, December 15") y eje de gráfica "Sep 21". El signo de porcentaje lo pone el catálogo ("72 %" en español, "72%" en inglés). La zona horaria sigue siendo `America/Mexico_City` en los dos idiomas.
- **Catálogo:** `apps/portal/messages/es.json` (base) y `en.json`, con las mismas claves y variables; `messages/catalog.test.ts` falla nombrando la clave si falta una, si difieren las variables, si falta una rama de plural, si un texto en inglés es idéntico al español sin estar en `messages/identicos.json` (con su razón) o si está vacío o lleva letras del español (`á é í ó ú ü ñ ¿ ¡`; excepciones con razón en `messages/acentuados.json`). `src/lib/i18n/sin-espanol.test.ts` comprueba que en inglés no queda español del catálogo en los correos ni en las pantallas con prueba de render.
- **Mensajes nuevos:** todo mensaje que se agregue nace en `es.json` y en `en.json` en el mismo commit. El español existente no se cambia por este mecanismo.
- **Texto de dominio fuera del catálogo:** `EMPTY_TASK_TEXT` ("Tarea técnica") se queda en español en core y en los datos; `taskText()` (`src/lib/task-text.ts`) lo presenta con `task_empty_text`.

## 11. Seguridad

- Tokens de ingesta: 32 bytes aleatorios en base64url con prefijo `avn_`; se guarda solo el hash SHA-256.
- Comparaciones de tokens en tiempo constante.
- Toda consulta de viewer filtra por `project_members`; proyecto ajeno o inexistente → 404.
- CSRF: form actions de SvelteKit con `paths.origin` configurado.
- Cabeceras desde `hooks.server.ts`: `X-Robots-Tag: noindex`, `Referrer-Policy: same-origin`, `X-Content-Type-Options: nosniff`. Los archivos estáticos no pasan por el Worker: llevan las mismas tres cabeceras desde `apps/portal/_headers` (adapter-cloudflare 9 lo exige en la raíz del proyecto, no en `static/`).
- CSP con la opción `csp` de SvelteKit (en `vite.config.ts`) en `mode: 'auto'`: SvelteKit agrega hashes de sus scripts inline en las páginas prerenderizadas y un nonce por respuesta en las renderizadas en el servidor. Directivas base: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. La CSP no se arma a mano en `hooks.server.ts`.
- `/marca/*.svg` (spec 011): solo se usan dentro de `<img>` y `<link rel="icon">`, con `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`. `/marca/logo-correo.png` (T184) lleva `Content-Security-Policy: default-src 'none'` y, como todo lo que pasa por el Worker, `X-Robots-Tag: noindex` y `nosniff`.
- `static/robots.txt`: `User-agent: *` / `Disallow: /`.
- Correos de avance (spec 013): el enlace de baja es `base64url(userId).base64url(projectId).base64url(HMAC-SHA256(k, base64url(userId) + "." + base64url(projectId)))` con `k = HMAC-SHA256(BETTER_AUTH_SECRET, "avances:baja:v1")`, comparado en tiempo constante; no se guarda. La ruta interna de la tarea exige `x-avances-tarea = hex(HMAC-SHA256(BETTER_AUTH_SECRET, "avances:tarea:correos:v1"))`. La única excepción al CSRF de SvelteKit es `POST /baja/<token>/un-clic`, que no usa sesión (T195). Los destinatarios se comprueban al decidir y otra vez al enviar; nada de lo nuevo guarda texto de tareas, cuerpos de correo ni direcciones fuera de `user`, y los registros no llevan correos.
- Administración (spec 012): cada acción de `/admin` que cambia algo deja una línea en los registros del Worker con la acción, el id interno del administrador, el proyecto y el resultado; nunca correos, llaves ni campos (T179).
- App de GitHub (spec 009): permisos mínimos (Contents y Metadata de solo lectura; eventos de push e instalación); JWT RS256 de 9 minutos con el client ID; un token de instalación por lectura, limitado al repo y a lectura, solo en memoria; firma de cada aviso verificada en tiempo constante sobre el cuerpo crudo antes de interpretarlo; el lector solo baja el `.avances.yml` y los `specs/*/tasks.md` que dice el árbol leído, y falla ante enlaces o submódulos (T122); una conexión solo sigue activa con la misma cuenta dueña (T123); ni tokens, ni llaves, ni contenido de archivos en D1 o en registros (T100, T107, T110, T111).
