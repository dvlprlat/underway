# Quickstart · 006-detalle-cliente

Cómo comprobar que el spec funciona. Detalle de tipos y reglas en [data-model.md](./data-model.md) y
[contracts/project-view.md](./contracts/project-view.md).

## 1. Requisitos

- Node 24, pnpm 12.26.0, `pnpm install` en la raíz.
- `apps/portal/.dev.vars` copiado de `.dev.vars.example`, con `BETTER_AUTH_SECRET` y `ADMIN_TOKEN`
  generados (`openssl rand -base64 32`) y `PUBLIC_ORIGIN=http://localhost:5174` (acuerdo D5).
- Chromium de Playwright 1.65.2: `pnpm --filter @avances/portal exec playwright install chromium`.
- **RAM (acuerdo D6):** antes de los pasos 2, 4 y 6, `pgrep -af "vitest|playwright|lighthouse"`; si
  hay algo corriendo desde el worktree de 007, esperar.

## 2. Verde antes del merge

```sh
pnpm check && pnpm test && pnpm lint
pnpm bundle && git status --short    # sin cambios en templates/avances.mjs (R1)
```

Esperado: core con las pruebas nuevas de `notices.test.ts`; portal con `project-view` (4 consultas en
un `batch`), componentes y `format`.

## 3. Ver la vista a mano

```sh
pnpm --filter @avances/portal dev --port 5174 --strictPort   # terminal 1
pnpm demo:local                                              # terminal 2 (repetible)
```

Entrar en `http://localhost:5174/login` como `cliente@example.com` (código:
`cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"`). En `/p/demo`:

| Dónde | Qué se ve |
|---|---|
| Debajo del encabezado | "Lo que necesitamos de ti" con los pendientes del repo de ejemplo, cada uno con "desde hace N días (fecha)" |
| Etapa "Base del sitio" | "Fecha estimada: 20 de diciembre de 2026" y "Fecha ajustada · antes [fecha de `demo-repo-antes`]" |
| Spec `003-carrito` | "Se agregaron N tareas · [hoy]" |
| Spec `004-pagos` | "Se quitaron N tareas · [hoy]" |
| Spec `002-catalogo` (con detalle) | "Ver las 5 tareas", cerrado; al abrirlo, cada tarea con "Hecha" o "Pendiente" |
| Spec `001-base` (técnico) | Sin desplegable; sí puede tener avisos de tareas |
| Encabezado del proyecto | Sigue en "55% · 16 de 29 tareas" |

Con JavaScript desactivado en el navegador, el desplegable abre y cierra igual. A 360 px de ancho no
hay desplazamiento horizontal. `curl -sI` a la página (con la cookie de sesión) sigue dando
`cache-control: private, no-store` y `x-robots-tag: noindex`; el HTML no trae `<script>` de SvelteKit
para hidratar (R3).

## 4. Prueba de navegador (local, igual que en CI)

```sh
pnpm test:e2e     # levanta su propio servidor en 5174: el puerto debe estar libre
```

Esperado: las pruebas de 004 y las nuevas (pendientes, fecha ajustada, avisos de tareas, desplegable
abierto con teclado y sin JavaScript, spec técnico sin lista, 360 y 1280 px) en verde.

## 5. Simular el job de CI desde un clon limpio (R10)

```sh
git clone --branch 006-detalle-cliente <ruta del worktree> /tmp/<dir> && cd /tmp/<dir>
pnpm install --frozen-lockfile
pnpm --filter @avances/portal exec playwright install chromium
printf 'BETTER_AUTH_SECRET=%s\nADMIN_TOKEN=%s\nPUBLIC_ORIGIN=http://localhost:5174\n' \
  "$(openssl rand -base64 32)" "$(openssl rand -base64 32)" > apps/portal/.dev.vars
CI=true pnpm test:e2e
```

Esperado: verde sin datos previos (D1 local vacía, sin `.wrangler/`). La corrida real en GitHub es la
del PR que abre el orquestador; su resultado y su duración van al handoff.

## 6. Accesibilidad (local)

```sh
pnpm --filter @avances/portal dev --port 5174 --strictPort   # terminal 1
pnpm test:a11y                                               # terminal 2
```

Esperado: 95 o más en teléfono y escritorio (SC-004), con pendientes, avisos y desplegables cerrados.

## 7. Ventana de 30 días

Cubierta en Vitest con `now` inyectado (no hace falta mover el reloj): eventos de hace 29 días y de
hace exactamente 30 días se muestran; de hace 30 días y 1 minuto y de 31 días, no (SC-002, FR-016).
