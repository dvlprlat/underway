# Quickstart: validar 003-ingesta

Guía para comprobar de punta a punta que el spec funciona. Requisitos: Node 24, pnpm 12.26.0, git.
Nada de esto toca Cloudflare: la base es la D1 local de wrangler.

## 1. Verificaciones del monorepo

```sh
pnpm install
pnpm check && pnpm test && pnpm lint
```

Esperado: todo en verde. `pnpm test` incluye las pruebas de `core` (15+ líneas reales de `tasks.md`,
estados, %, eventos), del CLI (repos de git temporales, bundle fresco y ejecutable sin
`node_modules`) y de la ingesta contra D1 local (`getPlatformProxy`).

## 2. El archivo único del CLI

```sh
pnpm bundle                                   # regenera templates/avances.mjs
head -1 templates/avances.mjs                 # // avances-cli 0.1.0 · generado desde packages/cli · no editar a mano
tmp=$(mktemp -d) && cp templates/avances.mjs "$tmp/" && (cd "$tmp" && node avances.mjs --version)   # 0.1.0
```

Cambiar cualquier archivo de `packages/cli/src` o `packages/core/src` sin correr `pnpm bundle` hace
fallar `pnpm test` con "templates/avances.mjs está desactualizado. Corre pnpm bundle".

## 3. El portal se valida a sí mismo

```sh
node templates/avances.mjs validar            # Configuración válida: N specs en 6 etapas.
node templates/avances.mjs push --dry-run     # payload en stdout; resumen de la base en stderr
AVANCES_TOKEN= node templates/avances.mjs push   # avisa que no hay token, código 0
```

En la rama `003-ingesta` los tres comandos también avisan (en stderr, código 0) de los specs que están
en `.avances.yml` pero cuyas carpetas todavía no existen en esa rama (`002-acceso`, `004-portal`, ...).

## 4. Un repo de cliente de prueba

```sh
demo=$(mktemp -d) && cd "$demo" && git init -q -b main
mkdir -p specs/001-setup specs/002-catalogo .github
cp <portal>/templates/avances.mjs .github/avances.mjs
cp <portal>/templates/avances.yml .avances.yml          # ajustar ids a 001-setup y 002-catalogo
printf '# Spec\n' > specs/001-setup/spec.md
printf '## Phase 1\n- [x] T001 Crear base en src/db.ts\n- [ ] T002 [P] Configurar CI\n' > specs/001-setup/tasks.md
printf '# Spec\n' > specs/002-catalogo/spec.md
git add -A && git commit -qm init
node .github/avances.mjs validar
node .github/avances.mjs push --all --dry-run
```

Esperado: `001-setup` con `tasks: { total: 2, done: 1 }` y `items` limpios (`"Crear base"`,
`"Configurar CI"`) si no es técnico; `002-catalogo` en `defining` (solo `spec.md`). Quitar
`002-catalogo` de `.avances.yml` → `validar` sale con 1 y "Faltan en .avances.yml: 002-catalogo".

## 5. Envío real al portal local

```sh
pnpm db:migrate:local && pnpm db:seed:local   # imprime "Token de ingesta de demo: avn_..."
pnpm dev                                      # http://localhost:5173
```

En el repo de prueba (con `proyecto: demo` en `.avances.yml`):

```sh
AVANCES_URL=http://localhost:5173 AVANCES_TOKEN=avn_... node .github/avances.mjs push --all
# Enviado: 2 specs (001-setup, 002-catalogo), 2 eventos. Snapshot 0193...
```

Revisar la base (fuera de una terminal interactiva, wrangler imprime el resultado en JSON):

```sh
cd apps/portal
pnpm exec wrangler d1 execute DB --local --command "select spec_id, status, tasks_total, tasks_done, branch from spec_states"
pnpm exec wrangler d1 execute DB --local --command "select type, spec_id, stage_name, detail_json from events order by created_at"
```

Errores a mano (ninguno debe cambiar la base; todos responden JSON con `x-robots-tag: noindex`):

```sh
curl -si -X POST http://localhost:5173/api/ingest -H 'content-type: application/json' -d '{}'                     # 401 unauthorized
curl -si -X POST http://localhost:5173/api/ingest -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"schemaVersion":2}'   # 400 invalid_payload
curl -si http://localhost:5173/api/ingest                                                                         # 405 method_not_allowed (JSON, Allow: POST)
curl -si -X POST http://localhost:5173/api/ingest -H 'content-length: 2000000' -H 'content-type: application/json' -d '{}'   # 413 antes de revisar el token (T45)
```

## 6. Ramas: el avance no retrocede

Cubierto por la prueba de integración de US4 (`pnpm test`). A mano, en el repo de prueba con el
portal local: crear la rama `001-setup`, marcar tareas y `push`; volver a `main`, cambiar otro
archivo y `push` (no envía `001-setup`); hacer merge y `push` (envía el estado final con
`branch: main`).
