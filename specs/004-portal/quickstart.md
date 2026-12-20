# Quickstart · 004-portal

Cómo comprobar en local que la vista del proyecto cumple el spec. Contratos en
[contracts/project-view.md](./contracts/project-view.md) y reglas en [data-model.md](./data-model.md).

## 1. Requisitos

- Node 24 y pnpm 12.26.0; `pnpm install`.
- `apps/portal/.dev.vars` copiado de `.dev.vars.example`, con `BETTER_AUTH_SECRET` lleno
  (`openssl rand -base64 32`) y `PUBLIC_ORIGIN=http://localhost:5174`.
- Puertos de 004: 5174 (dev) y 4174 (preview). 5173 y 4173 son de 005.
- Chromium de Playwright 1.65 en `~/.cache/ms-playwright/chromium-1255` (si falta:
  `pnpm --filter @avances/portal exec playwright install chromium`).
- RAM: antes de la suite completa, de Playwright o de Lighthouse, correr
  `pgrep -af "vitest|playwright|lighthouse"`; si Antigravity (005) está probando desde su worktree,
  esperar a que termine.

## 2. Pruebas automáticas (en este orden, una a la vez)

```sh
pnpm check && pnpm test && pnpm lint      # verde
pnpm test:e2e                              # Playwright: login + vista en 360 y 1280 px (5174 libre)
# con `pnpm dev --port 5174 --strictPort` levantado en otra terminal:
pnpm test:a11y                             # Lighthouse accesibilidad ≥ 95 (móvil y escritorio)
```

Anota en el handoff la duración, el número de pruebas y las dos puntuaciones de Lighthouse.

## 3. Revisión a mano (SC-001, SC-006)

```sh
pnpm dev --port 5174 --strictPort          # terminal 1
pnpm demo:local                            # terminal 2: datos de ejemplo en el proyecto demo
cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"   # código del correo simulado
```

Entra en `http://localhost:5174/login` como `cliente@example.com` y abre `/p/demo`. Debe verse:

- Encabezado: "Proyecto demo", "Cliente: Cliente de ejemplo", "Activo", "N% · X de Y tareas" con
  barra, "Actualizado el …, HH:MM".
- Etapas en el orden del `.avances.yml` de ejemplo: una con fecha estimada y otra sin ella; una con
  "Sin tareas planeadas todavía"; la nota "N specs en definición o por iniciar" donde aplique.
- Specs en los cinco estados (Por iniciar, En definición, Planeado, En desarrollo, Terminado), cada
  uno con su id debajo del título; % y barra solo en los que tienen tareas.
- Un spec con "Técnico" y la nota de T51, cuyas tareas cuentan en su etapa y en el proyecto.
- Con el ancho de la ventana en 360 px, sin desplazamiento horizontal. Con JavaScript desactivado,
  lo mismo.

Casos extra:

- Un proyecto sin datos: muestra el mensaje "Todavía no hay avance publicado".
- `npx wrangler d1 execute DB --local --command "UPDATE projects SET status='finished', closed_at=1797789600000 WHERE slug='demo'"`
  (ejecutar en `apps/portal/`), recargar: "Terminado · 20 de diciembre de 2026". Para regresarlo:
  `status='active', closed_at=NULL`.
- Como `admin@example.com`: la misma vista y el enlace "Tus proyectos" si hay más de un proyecto.
- `/p/no-existe` y un proyecto ajeno: el mismo 404 de 002.
- `curl -sI` con la cookie de sesión: `cache-control: private, no-store` y `x-robots-tag: noindex`.
- Tiempo de respuesta de `/p/<slug>` con 15 etapas y 80 specs: menos de 1 s (SC-007, medición manual).
- Con 005 ya integrado: `pnpm demo:local` funciona con el `templates/avances.mjs` nuevo (CLI 0.2.0).
