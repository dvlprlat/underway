# Research · 009-conexion-github

Fecha: 2026-12-14. Punto de partida: la investigación previa del orquestador (sección 0, copiada tal
cual). La sección 1 verifica cada [I] y [N] contra la documentación oficial (docs.github.com y
developers.cloudflare.com, leídas el 2026-12-14) y contra lo instalado en el repo (`pnpm-lock.yaml`).
Las secciones 2 en adelante son las decisiones del plan (R1 a R16), con su motivo y alternativas.

## 0. Investigación previa (orquestador, 2026-12-14)

[V] = verificado en docs.github.com por el investigador; [I] = inferido o de memoria; [N] = no
confirmado. Todo [I]/[N] se verifica en /speckit-plan.

### Opciones evaluadas
- A · OIDC de Actions: el job con `permissions: id-token: write` pide un JWT (issuer https://token.actions.githubusercontent.com, JWKS /.well-known/jwks, RS256, `aud` configurable) [V]. Claims: repository, repository_id, repository_owner_id, ref, sha (verificar), workflow_ref, job_workflow_ref, event_name [V]. Comparar por IDs, nunca por nombre [V]. Elimina el secret, pero siguen los archivos en el repo. Queda para después.
- B · GitHub App con modelo pull (ELEGIDA): instalación con selección de repos en la UI de GitHub; webhooks `installation` e `installation_repositories` (repositories_added/removed) y `GET /installation/repositories` [V]. Token de instalación de 1 h vía `POST /app/installations/{id}/access_tokens`, restringible por repository_ids y permissions [V]. JWT del app RS256, iat −60 s, exp ≤ 10 min, iss = client ID [V]; la llave PEM viene en PKCS#1 y WebCrypto pide PKCS#8 [I]. Permisos: Contents: read + Metadata [V]; Contents: read da acceso a todo el código, no hay restricción por rutas utilizable [V/N]. Webhook `push`: responder 2xx en ≤ 10 s, deduplicar por X-GitHub-Delivery, payload ≤ 25 MB [V]; firma X-Hub-Signature-256 = HMAC-SHA256 del cuerpo crudo, verificable con crypto.subtle.verify [V]. Si el payload no trae todos los archivos cambiados, usar la API de comparación [N]. Rate limit 5,000 req/h por instalación [V]. Trees recursivos: 100,000 entradas / 7 MB con `truncated` [V]. Usuario-a-servidor: `GET /user/installations` y `/user/installations/{id}/repositories` devuelven los repos que el usuario ve en la instalación; `state` obligatorio contra CSRF [V]. Setup URL con installation_id y setup_action; cómo viaja `state` no se confirmó [N]. Manifest flow para crear la App con un clic: [I].
- C · App que abre un PR de setup (Contents/Pull requests/Workflows: write): descartada por intrusiva.
- D · App que guarda el secret (Secrets: write + sealed box): descartada; A lo haría innecesario.

## 1. Verificación de [I] y [N]

| # | Afirmación previa | Resultado | Fuente |
|---|---|---|---|
| V1 | La llave PEM viene en PKCS#1 y WebCrypto pide PKCS#8 [I] | **Confirmado.** GitHub: la llave se descarga en PEM, formato PKCS#1 `RSAPrivateKey`; no menciona conversión. WebCrypto (Workers y Node) importa RSA en `spki`, `pkcs8` o `jwk`; no hay `pkcs1`. Hay que envolver el DER PKCS#1 en PKCS#8 (R6). | docs.github.com/…/managing-private-keys-for-github-apps; developers.cloudflare.com/workers/runtime-apis/web-crypto |
| V2 | Contents: read no se puede restringir por rutas [V/N] | **Confirmado** en lo que documenta GitHub: el alcance es por repo (`repositories`/`repository_ids`). Existe un permiso `single_file`, pero cubre un solo archivo y no sirve para `specs/**`. La restricción de rutas la cumple el portal (T100, R9). | docs.github.com/…/permissions-required-for-github-apps |
| V3 | Si el payload de push no trae todos los archivos, usar la API de comparación [N] | **Corregido.** `commits` trae hasta 2048 commits y las listas de archivos por commit no están documentadas como completas. La API de comparación devuelve como máximo 300 archivos. Ninguna sirve sola: se comparan los árboles de `specs/` en los dos commits (R4). | docs.github.com/…/webhook-events-and-payloads#push; docs.github.com/en/rest/commits/commits#compare-two-commits |
| V4 | Setup URL con `installation_id` y `setup_action`; `state` [N] | **Parcial.** Llega `installation_id`; `setup_action` no aparece en esa página. GitHub advierte que `installation_id` puede falsificarse. Con T101 el portal no usa la Setup URL para nada que dependa de ella: solo puede llevar al admin de vuelta a `/admin` (R12). | docs.github.com/…/about-the-setup-url |
| V5 | Manifest flow existe [I] | **Confirmado.** Devuelve id, PEM y secreto del webhook. Fuera de 009 por T105. | docs.github.com/…/registering-a-github-app-from-a-manifest |
| V6 | `iss` = client ID | **Confirmado.** Acepta client ID o app ID; GitHub recomienda el client ID. `iat` 60 s en el pasado, `exp` ≤ 10 min, RS256, `Authorization: Bearer`. | docs.github.com/…/generating-a-json-web-token-jwt-for-a-github-app |
| V7 | Token de instalación | **Confirmado.** `POST /app/installations/{id}/access_tokens` con `repository_ids` (≤ 500) y `permissions`; dura 1 h. **Nuevo:** desde el 2026-04-27 GitHub cambia de forma gradual el formato del token (`ghs_APPID_JWT`); el código no debe suponer su largo. | docs.github.com/en/rest/apps/apps |
| V8 | Webhooks | **Confirmado.** 2xx en ≤ 10 s; ≤ 25 MB; `X-GitHub-Delivery` (GUID, igual en un reenvío), `X-GitHub-Event`, `X-Hub-Signature-256` = `sha256=` + hex del HMAC-SHA256 del cuerpo crudo, comparación en tiempo constante. **GitHub no reenvía solo** las entregas fallidas (reenvío manual o por API). `installation` e `installation_repositories` llegan a toda App sin suscribirse. Un push de más de 3 etiquetas o de más de 5000 ramas a la vez no genera evento. | docs.github.com/en/webhooks/… |
| V9 | Contenido del aviso | El formato puede ser `application/json` o `x-www-form-urlencoded` según la configuración. La App se configura en JSON (R2): SvelteKit rechaza con 403 los POST con tipo de formulario sin `Origin` del portal. | docs.github.com/…/webhook-events-and-payloads |
| V10 | Límites de Workers Paid | 10 000 subpeticiones por invocación; CPU 30 s por defecto; 6 conexiones simultáneas; 128 MB; `waitUntil` sigue hasta 30 s después de responder (compartido entre todas sus promesas). Secretos y variables: 5 KB cada uno. | developers.cloudflare.com/workers/platform/limits; …/runtime-apis/context |
| V11 | `waitUntil` de `cloudflare:workers` | La documentación de Cloudflare solo muestra `ctx.waitUntil`, pero el repo ya importa `waitUntil` de `cloudflare:workers` desde 002 (`apps/portal/src/lib/server/platform.ts`) y funciona en producción (envío de correo). Se reutiliza. | código del repo |
| V12 | D1 | 100 parámetros por consulta, filas de hasta 2 MB, 1000 consultas por invocación (un `batch` cuenta como una). | developers.cloudflare.com/d1/platform/limits |
| V13 | Árboles y blobs | Trees: con `recursive`, 100 000 entradas / 7 MB y `truncated`; `tree_sha` acepta un SHA de árbol o un nombre de ref (un SHA de commit no está documentado, así que se pide el commit primero, R4). Blobs: hasta 100 MB, con `application/vnd.github.raw+json` devuelve el contenido crudo. | docs.github.com/en/rest/git/trees; …/git/blobs |
| V14 | Comparación | `compare/{BASE}...{HEAD}` devuelve `merge_base_commit`; la página dice que acepta ramas, etiquetas y SHAs, aunque la descripción del parámetro habla solo de ramas. Se usa solo para la base común, con alternativa si falla (R4). | docs.github.com/en/rest/commits/commits |
| V15 | Rama principal | El evento de push no documenta `repository.default_branch`. Se lee de `GET /repos/{owner}/{repo}` (campo documentado) cuando hace falta (R4). | docs.github.com/en/rest/repos/repos |
| V16 | Cabeceras REST | `User-Agent` obligatorio; `X-GitHub-Api-Version: 2026-03-10` (la más reciente; `2022-11-28` es la de por defecto, con soporte hasta 2028). | docs.github.com/en/rest/about-the-rest-api/api-versions |
| V17 | Límites de GitHub | 5000 peticiones por hora por instalación (más en organizaciones grandes); a lo más 100 peticiones simultáneas; respetar `retry-after` y `x-ratelimit-reset`. | docs.github.com/…/rate-limits-for-the-rest-api |
| V18 | `wrangler secret put` con la llave por entrada estándar | La documentación de Workers menciona que `put` acepta entrada por tubería (`echo … \| wrangler secret put NOMBRE`); el texto exacto no se pudo confirmar. El quickstart lo comprueba y el código acepta también la llave con `\n` escritos (R6). | developers.cloudflare.com/workers/wrangler/commands/workers |
| V19 | Cloudflare Queues | Disponible en Workers Paid con 1 000 000 operaciones al mes incluidas. Descartado por T104. | developers.cloudflare.com/queues/platform/pricing |

Versiones instaladas (lockfile del repo): `@sveltejs/kit` 3.5.0, `svelte` 5.60.2, `wrangler`
4.171.1, `workerd` 1.20261203.1, `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `zod` 4.6.7, `yaml`
2.9.1, `vitest` 5.1.2, `@sveltejs/adapter-cloudflare` 9.0.1, `typescript` 6.0.3, Node 24, pnpm
12.26.0. `compatibility_date` del Worker: 2026-12-08.

## 2. Decisiones

### R1 · Un solo camino de guardado para token y App (T106)

**Decisión.** La App arma un `IngestPayload` válido (el mismo esquema de §5.1) con lo que lee de
GitHub y lo pasa por el mismo camino de guardado que `/api/ingest`: `checkIngest` → lectura de
`spec_states` → `planIngest` (que ya aplica `sanitizePayload`) → un solo `db.batch()`. Se extrae de
`service.ts` una función `applyIngest(deps, source, payload)` sin `Request`, que usan las dos rutas.
El origen (`token` con su id, o `github` con el id de la conexión) decide si se actualiza
`ingest_tokens.last_used_at` y qué se escribe en `snapshots.source`.

Para armar el payload, dos piezas puras pasan del CLI a `packages/core` (principio VI) y el CLI las
importa:

- `parseAvancesYaml(text)`: YAML → `avancesConfigSchema` con los mismos errores que hoy da el CLI. Core
  agrega `yaml` 2.9.1 (puro JavaScript, sin módulos de Node; funciona en el Worker).
- `toPayloadSpec(reading, entry)`: `SpecReading` → `PayloadSpec`, con `items` solo si `detalle` es true.

**Motivo.** FR-016 y SC-004 piden el mismo resultado por los dos caminos. Duplicar el cálculo o el
guardado rompería el principio VI.

**Alternativas.** Llamar a `/api/ingest` por HTTP desde el propio Worker con un token interno (otro
secreto, otra vuelta de red); reescribir el guardado para la App (duplica T41, T42, T45).

### R2 · Ruta de avisos `POST /api/github/webhook` (T107)

**Decisión.** Ruta `+server.ts` con `POST` y `fallback` (405 en JSON). `isTokenRoute` (hook de 002)
pasa a incluir esa ruta: no se crea Better Auth ni se lee sesión. Orden de comprobaciones (cada
paso que falla responde y termina sin escribir). `isTokenRoute` reconoce solo la ruta exacta
`^/api/github/webhook$`, no el prefijo `/api/github/` (T127):

1. App sin configurar (falta alguna de las cuatro piezas de R6) → `404 not_found`.
2. `Content-Length` declarado mayor que 25 MB → `413` (tope de GitHub, V8).
3. Faltan `X-GitHub-Event`, `X-GitHub-Delivery` o `X-Hub-Signature-256` → `400 bad_request`.
4. Leer el cuerpo crudo contando bytes con tope de 25 MB → `413`.
5. Firma: HMAC-SHA256 del cuerpo crudo con `GITHUB_WEBHOOK_SECRET`, verificado con
   `crypto.subtle.verify` (tiempo constante) → `401 invalid_signature`.
6. JSON inválido o fuera del esquema zod del evento → `400 invalid_payload`.
7. Entrega repetida (R8) → `200 { "duplicate": true }`.
8. Según el evento: `ping` → `200`; `installation` e `installation_repositories` se procesan antes
   de responder (`200`, R10); `push` se valida, se responde `202` y la lectura sigue en `waitUntil`
   (R3); cualquier otro evento → `200 { "ignored": true }`.

Sin límite de frecuencia propio: una petición sin firma válida cuesta un HMAC y no toca D1 (mismo
criterio que T64). Todas las respuestas en JSON con la forma de §5 y las cabeceras de seguridad.
La App se registra con contenido `application/json` (V9).

**Motivo.** Verificar la firma antes de interpretar nada (FR-009); no revelar si un repo está
conectado (FR-013): la respuesta a un push firmado es `202` aunque el repo no esté conectado.

### R3 · Cuándo se lee (T108)

**Decisión.**

- **Aviso de push:** se responde `202` y la lectura corre en `waitUntil` (T104). V10 da 30 s; una
  lectura típica (1 a 3 specs) son unas 8 peticiones a GitHub y una lectura completa de 50 specs unas
  60, con 6 conexiones simultáneas: unos pocos segundos.
- **Conectar y "Volver a leer todo":** la lectura corre dentro de la form action, antes de responder,
  para que el admin vea el resultado en la misma pantalla.
- **Avisos de instalación:** se procesan antes de responder; son escrituras cortas en D1.

**Marca de lectura en curso (T120).** «Hay una lectura en curso» y «hace falta una lectura completa»
son dos cosas distintas: `read_started_at` y `needs_full_read`. Al empezar, la lectura solo pone
`read_started_at` (y `last_attempt_at`). Si Cloudflare la corta a los 30 s, la marca queda; la
siguiente lectura que la encuentre con **más de 45 s** cuenta la anterior como `timeout`, pone
`needs_full_read` y lee todo. Si la marca es más reciente, la otra lectura sigue viva: la nueva hace su
lectura incremental normal. La página muestra `timeout` para una marca vieja aunque todavía no haya
llegado otro push (R11). Riesgo aceptado: si dos lecturas se solapan, la más vieja se corta y la más
nueva termina bien, ese corte no se detecta (la marca es una sola); lo corrige el siguiente push que
toque esos specs o «Volver a leer todo».

**Tope en segundo plano (T125).** A GitHub van como máximo 6 peticiones simultáneas (V10). Si el árbol
de `specs/` tiene más de 150 specs, la lectura completa **no** corre en `waitUntil` (tampoco una
incremental que tuviera que bajar más de 150 `tasks.md`): se marca `limits_exceeded` y queda pendiente
hasta que el admin pulse «Volver a leer todo», que corre en la form action. Medida del umbral: una
lectura completa de N specs son unas N + 6 peticiones; con N = 150 y 6 a la vez son 26 tandas, unos
8 s a 300 ms por petición y 26 s a 1 s, dentro de los 30 s. Se deja en 150; el quickstart §5 mide el
tiempo real y, si no alcanza, se baja el número y se anota.

### R4 · Qué specs se leen: comparación de árboles (T109)

**Decisión.** El portal no usa la lista de archivos del aviso ni la de la API de comparación (V3). Lee
el árbol de `specs/` en el commit nuevo y en el commit base, y compara los SHA de cada carpeta
`specs/<id>`: si difiere (o existe solo en el nuevo), ese spec cambió. `.avances.yml` cambió si
difiere el SHA de su blob. Es el equivalente exacto de `git diff --name-only <base> HEAD -- specs/
.avances.yml` a nivel de carpeta, sin límite de 300 archivos.

Lectura de un commit (3 peticiones): `GET /repos/{o}/{r}/git/commits/{sha}` → SHA del árbol raíz;
`GET …/git/trees/{raíz}` (sin `recursive`) → SHA de `.avances.yml` y de `specs`;
`GET …/git/trees/{specs}?recursive=1` → carpetas y archivos de cada spec. Si `truncated` es true, la
lectura falla con `tree_truncated`.

Base (equivalencias de T102):

| Caso del aviso | Base |
|---|---|
| `ref` no empieza con `refs/heads/`, o `deleted: true` | Nada que leer (`ignored`). |
| Push normal | `before`. |
| `created: true` (`before` en ceros) o `forced: true` | Base común con la rama principal: `GET /repos/{o}/{r}/compare/{principal}...{after}` → `merge_base_commit.sha`. |
| `before` no existe (`404` al pedir el commit) | Base común, como arriba (igual que el CLI tras un force-push). |
| Sin base común posible (`404`/`422` en la comparación) | Lectura completa de esa rama (`full: true`, como el CLI sin base). |
| Rama principal = rama del push y base común = `after` | Sin cambios; no se guarda nada (igual que el CLI en `main`). |

La rama principal se lee de `GET /repos/{owner}/{repo}` (V15), que además refresca el nombre completo
y la rama principal guardados. El `id` devuelto debe ser igual a `repo_id` y su `owner.id` igual a
`owner_id`; si no, la conexión pasa a `no_access` (`no_access` u `owner_changed`) sin leer nada más
(T123, T127). Una carpeta que cambió pero ya no existe en el commit nuevo no se lee
(mismo aviso que el CLI, `push.ts`).

**Lectura completa** (al conectar, "Volver a leer todo", autocurado o sin base): rama principal en su
commit actual, todos los specs y la config, `full: true`, `baseCommit: null`.

**Alternativas.** Lista de archivos de los commits del aviso (incompleta); API de comparación (300
archivos como máximo); clonar el repo (no se puede en un Worker).

### R5 · Qué archivos se bajan (T110)

**Decisión.** De cada spec solo se baja `tasks.md`: `readSpec` (core) usa de `spec.md` y `plan.md`
únicamente si existen, y eso ya lo dice el árbol.

**La config es la del commit que se lee (T121).** En toda lectura que tenga algo que guardar,
incremental o completa, se baja el `.avances.yml` del commit `after` y con él se hacen
`checkCoverage` y `toPayloadSpec` (`detalle`, `tecnico`) y se toma `project`, igual que el CLI
(`packages/cli/src/push.ts`, que siempre lee el archivo de la rama). El payload solo lleva `config` si
el SHA de su blob cambió respecto de la base o la lectura es completa (equivale a T14). Sin esto, una
rama que pone `detalle: false` guardaría texto porque la config guardada todavía dice `true`. Si no
cambió nada en `specs/` ni en `.avances.yml`, no se baja nada.

**Lista permitida atada al árbol (T122).** Un módulo `github/reader.ts` es el único que pide
contenido, con `readBlob(reading, target)` donde `target` es `'config'` o `{ specId }`: la ruta y el
SHA salen del árbol ya leído, nunca de quien llama (FR-015). La entrada debe ser `blob` con modo
`100644` o `100755` y pesar a lo más 1 MB (el mismo del payload; más → `file_too_large`). Se pide como
blob por su SHA con `Accept: application/vnd.github.raw+json`.

**Cerrar en vez de adivinar (T122).** Hacen fallar la lectura con `unsupported_entry`, visible en
`/admin`: un `.avances.yml` o un `specs/<id>/tasks.md` que sea enlace simbólico (`120000`); una
entrada `specs/<id>` que sea submódulo (`160000`) o enlace simbólico; y `specs` mismo como enlace o
submódulo. El CLI sí sigue enlaces, pero la App no puede resolverlos sin leer otras rutas; fallar es
mejor que ocultar un spec (regla 2). Las entradas que empiezan con punto se ignoran, como en el CLI.

### R6 · Credenciales y configuración de la instancia (T111)

**Decisión.** Cuatro piezas:

| Nombre | Tipo | Qué es |
|---|---|---|
| `GITHUB_APP_CLIENT_ID` | variable (`vars` de `wrangler.jsonc`) | Client ID de la App; `iss` del JWT (V6) |
| `GITHUB_APP_SLUG` | variable | Nombre corto; arma `https://github.com/apps/<slug>/installations/new` |
| `GITHUB_APP_PRIVATE_KEY` | secreto | Llave privada PEM (PKCS#1 tal como la da GitHub, o PKCS#8) |
| `GITHUB_WEBHOOK_SECRET` | secreto | Secreto del webhook (32 bytes aleatorios) |

**En local (T129).** Comprobado con wrangler 4.171.1: como `wrangler.jsonc` declara `secrets.required`,
`getPlatformProxy` y `wrangler dev` descartan de `.dev.vars` las claves que no estén en esa lista (ni
en `vars`), así que las dos secretas no llegarían al Worker. Un script genera
`apps/portal/wrangler.local.jsonc` (en `.gitignore`): copia de `wrangler.jsonc` que solo agrega esos
dos **nombres** a `secrets.required`; nunca lee ni copia valores. La usan `dev`, `preview` y las pruebas
de navegador; si falta un secreto, wrangler solo avisa. Producción y Workers Builds siguen con
`wrangler.jsonc` sin cambios. Los tipos salen del config del repo, así que `readGithubAppConfig` declara
su propio tipo con las piezas opcionales. Las pruebas de navegador pasan
`envFiles: ['.dev.vars.e2e']`, con lo que `.dev.vars` no se lee (comprobado).

La App está "configurada" solo si las cuatro existen y no están vacías. Si no, la sección de GitHub no
aparece y la ruta de avisos responde `404` (FR-008). Las dos variables quedan como `""` en
`wrangler.jsonc` hasta que el dueño registre la App. Ese commit lo hace el implementador con los
valores que da el dueño: no son secretos. Los secretos **no** se agregan a `secrets.required`, para
que una instancia sin App siga desplegando.

JWT: RS256 con WebCrypto, `iat` = ahora − 60 s, `exp` = ahora + 9 min, `iss` = client ID. La llave se
normaliza (acepta `\n` escritos en lugar de saltos de línea) y, si viene en PKCS#1, su DER se envuelve
en la estructura PKCS#8 de RSA (prefijo ASN.1 fijo) antes de `importKey('pkcs8', …)`. Se prueba con
una llave generada en la prueba (Node `generateKeyPairSync`), en PKCS#1 y PKCS#8.

Token de instalación: uno por lectura, con `repository_ids: [repoId]` y
`permissions: { contents: 'read', metadata: 'read' }`, solo en memoria (el de sincronización, R7, pide
solo `metadata`); nunca en D1 ni en registros. No
se supone su largo (V7). Cabeceras de toda petición: `Authorization: Bearer …`,
`Accept: application/vnd.github+json` (o raw), `X-GitHub-Api-Version: 2026-03-10`,
`User-Agent: avances-portal`. URL base fija `https://api.github.com`.

### R7 · Repos disponibles: tablas sincronizadas (T112)

**Decisión.** El portal guarda las instalaciones y sus repos en D1 (`github_installations`,
`github_repositories`) y los mantiene con los avisos `installation` e `installation_repositories`. Un
botón "Actualizar lista" en la sección de GitHub vuelve a sincronizar todo desde la API:
`GET /app/installations` con JWT, y por cada instalación un token sin repos fijos, con
`permissions: { metadata: 'read' }` (T127), y
`GET /installation/repositories` paginado (100 por página). La página del proyecto lee solo D1 (sin
llamar a GitHub al cargar).

`syncInstallations` aplica la misma regla de dueño que los avisos (R10, T123).

**Motivo.** Cargar la página sin depender de GitHub; corregir avisos perdidos o instalaciones hechas
antes de que la App tuviera webhook.

**Alternativas.** Consultar GitHub en cada carga (lento, gasta límite); solo avisos (sin recuperación).

### R8 · Avisos repetidos (T113)

**Decisión.** Tabla `github_deliveries (delivery_id PK, event, received_at)`. Tras verificar la
firma, se intenta insertar la entrega (`INSERT … ON CONFLICT DO NOTHING`); si ya existía → `200
duplicate`. Si la lectura de un push falla, se borra la fila de su entrega, para que un reenvío manual
desde GitHub (mismo GUID, V8) sí se procese. Las filas de más de 7 días se borran al registrar una
nueva (un `DELETE` por fecha, indexado).

### R9 · Regla 3 en modo App (T100)

Dos barreras, como en el modo token: `toPayloadSpec` no pone `items` en specs técnicos o
`detalle: false` según la config efectiva, y `planIngest` vuelve a aplicar `sanitizePayload` antes de
escribir `spec_states` y `snapshots.payload_json`. Ningún registro (`console.*`) incluye contenido de
archivos. Prueba: un repo con un spec técnico cuyo `tasks.md` tiene una frase marcada; tras leer, esa
frase no aparece en ninguna tabla (SC-005).

### R10 · Avisos de instalación (T114)

| Evento | Acción del portal |
|---|---|
| `installation.created` | Guarda la instalación y sus `repositories` como disponibles. |
| `installation.deleted` | Marca la instalación como borrada y sus repos como no disponibles; las conexiones de esos repos pasan a `no_access`. |
| `installation.suspend` / `unsuspend` | Suspende o reactiva; las conexiones pasan a `no_access` o vuelven a `active` con `needs_full_read` (si el dueño es el mismo). |
| `installation.new_permissions_accepted` | Solo actualiza la fecha. |
| `installation_repositories.added` / `removed` | Agrega o quita repos; una conexión cuyo repo se quita pasa a `no_access`; si vuelve (por id, en la misma u otra instalación) **bajo la cuenta del mismo dueño**, pasa a `active` con `needs_full_read` y su `installation_id` se actualiza. Tras `added` con `repository_selection` distinto de `all`, se relee la lista completa en `waitUntil` (T133). |

**Mismo dueño (T123).** La conexión guarda `owner_id`, el id de la cuenta (usuario u organización) al
conectar. El regreso de un repo la reactiva sola solo si la cuenta de la instalación es esa. Si es
otra (el repo se transfirió o alguien lo trae desde otra cuenta), queda `no_access` con
`last_error_code = 'owner_changed'` y el admin la desconecta y vuelve a conectar. La misma regla vale
en `syncInstallations` y en cada lectura (R4), también para una conexión que seguía `active`.

La reactivación no lee en ese momento: marca `needs_full_read` y la lectura completa ocurre con el
siguiente push o con "Volver a leer todo". Así el aviso de instalación responde rápido y sin llamadas a
GitHub.

### R11 · Estado de la conexión y errores visibles (T115)

Cada lectura guarda en la conexión (T120):

- **Al empezar:** `last_attempt_at` y `read_started_at`. Antes, si había una marca de más de 45 s,
  `last_error_code = 'timeout'`, `last_error_at` y `needs_full_read = true`.
- **Al terminar bien:** `last_read_*`; borra `read_started_at` solo si sigue siendo la suya. Una
  lectura **completa** borra `needs_full_read` y `last_error_*` salvo que haya un error más nuevo que
  su inicio. Una **incremental** no toca `needs_full_read`, y borra `last_error_*` solo si
  `needs_full_read` es false (no tapa la falla de otra lectura).
- **Al fallar:** `last_error_code`, `last_error_at`, `last_error_detail` (JSON corto, a lo más 2 KB,
  sin contenido de archivos: por ejemplo la lista de specs sin entrada), `needs_full_read = true` y
  borra su marca.

`needs_full_read` solo lo ponen una lectura que falló de verdad (error o `timeout` detectado) y la
reactivación de R10. La página traduce el código con Paraglide y muestra `timeout` cuando
`read_started_at` tiene más de 45 s, sin escribir. Códigos: `config_missing`, `config_invalid`,
`coverage_missing`, `project_mismatch`, `unknown_spec`, `limits_exceeded`, `tree_truncated`,
`file_too_large`, `unsupported_entry`, `no_access`, `owner_changed`, `github_unavailable`,
`github_rate_limited`, `app_misconfigured`, `timeout`, `internal_error`.

### R12 · Interfaz en `/admin/proyectos/[slug]` (T116)

Sección "Repositorio de GitHub" antes de "Tokens", solo si la App está configurada. Actions nuevas,
todas con `adminAction` (las recorre `boundary.test.ts`): `conectarRepo`, `desconectarRepo` (con
`ConfirmPanel`, T81), `releerRepo` y `actualizarRepos`. Detalle y textos en
`contracts/admin-github.md`. La guía "Conectar el repo" de 008 pasa a presentar los dos métodos: la
App (recomendado) y el token (alternativa). Setup URL de la App: `<origen>/admin`, solo para que el
admin vuelva al portal tras instalar; el portal no lee sus parámetros (V4).

### R13 · Esquema (T117)

Una migración aditiva: cuatro tablas nuevas y `snapshots.source` (`text not null default 'token'`).
Detalle en `data-model.md`. Nada se borra ni se renombra.

### R14 · Pruebas sin red

La red se inyecta: el cliente de GitHub recibe un `fetch` como dependencia. Las pruebas usan un falso
de GitHub en memoria (árboles, blobs, commits, comparación, token, instalaciones) que comprueba
cabeceras, rutas permitidas y alcance del token. Firma del webhook probada con el HMAC real de
WebCrypto. El guardado se prueba contra la D1 local de siempre (`createTestD1`). La prueba
comparativa SC-004 arma un repo en disco, corre el CLI real (`buildPush --all`) y la lectura de la App
sobre el mismo contenido servido por el falso, y compara `spec_states`, eventos y `payload_json`.

**Límite de 100 parámetros (T130).** Comprobado en la D1 local: 101 parámetros dan `too many SQL
variables`. El `service.ts` de 003 inserta todos los eventos en una sola consulta (8 columnas: falla con
13 o más) y lee `spec_states` con `inArray` de todos los ids (falla con 100 o más specs). Conectar un
repo es un `push --all`, así que `applyIngest` trocea las dos, dentro del mismo `db.batch()` atómico y
sin cambiar respuestas de `/api/ingest`.

### R15 · Tamaño y partición (T119)

Unas 60 tareas, en el rango de 005 (84) y 007 (58). Partirlo en "009 conexión y lectura completa" y
"010 avisos de push" deja en 009 un flujo que solo se actualiza a mano, y las dos mitades comparten
el lector de GitHub, las credenciales y las tablas. **Decisión:** un solo spec, con fases que se
pueden revisar por separado. La historia 1 (conectar y leer) funciona sin la 2 (avisos), así que el
MVP de la fase 1 se puede probar antes de terminar.

### R17 · GitHub como servicio externo (T118)

El portal pasa a depender de GitHub (API REST y webhooks) en el modo App. Es un servicio externo nuevo
para el portal (principio IX), elegido por el dueño en el diseño "B + actual". El modo token no
depende de GitHub del lado del portal. Si GitHub falla, solo se retrasan las lecturas (R11).

### R16 · Lo que se verifica en producción

Lo que no se puede probar sin la App real queda en el quickstart §5, para el dueño después del merge:
`wrangler secret put` con la llave por tubería (V18), el `tree_sha` de la raíz obtenido por el commit
y la comparación `{rama}...{sha}` (V13, V14) contra un repo real, el aviso de un push real y su
tiempo hasta verse en el portal (SC-002).
