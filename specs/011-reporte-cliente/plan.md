# Implementation Plan: El portal se lee como un reporte de avance

**Branch**: `011-reporte-cliente` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

## Summary

El reporte pasa a tres pestañas con encabezado fijo, más una página para imprimir, con la identidad de las maquetas.
Una tabla nueva guarda cómo terminó cada día el proyecto; de ahí salen "últimos 7 días" y el Historial. La marca
deja de estar en el código: el repo lleva la de Underway y cada instancia configura la suya. Entrada, portada, error y
correos adoptan la misma base; `/admin` la hereda sin rediseñarse.

## Technical Context

**Language/Version**: TypeScript 6 estricto, Node 24, Svelte 5 (runes)

**Primary Dependencies**: SvelteKit 3.5, Tailwind 4, Paraglide, Drizzle, zod. Ninguna nueva

**Storage**: D1. Migración aditiva: tabla `project_days` y `projects.history_backfilled_at`

**Testing**: Vitest (core, componentes, integración con D1), Playwright en CI, Lighthouse y capturas en local

**Target Platform**: Cloudflare Workers; navegadores actuales desde 360 px; Gmail y Outlook

**Project Type**: monorepo pnpm (portal SvelteKit y `packages/core`)

**Performance Goals**: cada página del proyecto largo en menos de 1 s con un año de historial

**Constraints**: sin JavaScript obligatorio; CSP sin estilos en línea ni `data:`; sin servicios externos; el cálculo del
porcentaje no cambia

**Scale/Scope**: 4 páginas de proyecto, 3 pantallas, 2 correos, 45 tareas

## Constitution Check

| Principio | Cumple | Cómo |
|---|---|---|
| I. Transparencia | Sí | Bajadas marcadas y explicadas; fechas pasadas a la vista; el historial guarda lo que se mostró |
| II. Nada se queda fuera | Sí | Todas las partes en Etapas e impresión; "Técnico" se conserva. El identificador deja de verse (T151) |
| III. Lo que no se muestra no se guarda | Sí | `project_days` sin texto de tareas; el relleno no lo saca de la base |
| IV. Aislamiento | Sí | Guardia en cada página y prueba que las recorre |
| V. Mínima fricción | Sí | Sin JavaScript obligatorio, 360 px, accesibilidad 100 |
| VI. Una sola lógica | Sí | Historial en core, sobre la misma suma del porcentaje |
| VII. Contratos | Sí | §5.1, §5.2, §6, §8, §9, §10 y §11 al día en este PR; sin cambio de `schemaVersion` |
| VIII. Pruebas | Sí | Casos obligatorios en `contracts/historial.md` |
| IX. Sin servicios nuevos | Sí | Letra servida por el portal; marca en secretos del Worker |
| X. Handoff | Sí | Última fase |

Revisado después del diseño: sin excepciones.

## Project Structure

### Documentation

```text
specs/011-reporte-cliente/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md · tasks.md
├── contracts/   historial.md · paginas.md · marca.md
├── maquetas/    referencia visual aprobada
└── checklists/
```

### Source Code

```text
packages/core/src/history.ts                    historial puro (nuevo)
apps/portal/
├── migrations/0002_*.sql                       generada
├── src/lib/brand/                              marca neutra y base visual (nuevo)
├── src/lib/server/brand.ts                     lee BRAND_* (nuevo)
├── src/lib/server/history/                     record, backfill, load (nuevo)
├── src/lib/server/report.ts                    reemplaza a project-view.ts
├── src/lib/server/ingest/service.ts            una llamada tras el guardado
├── src/lib/server/admin/specs.ts               una llamada tras el reinicio
├── src/lib/server/email/                       plantillas con tablas
├── src/lib/components/report/                  reemplaza a components/project/
├── src/lib/components/{TopBar,Logo}.svelte
├── src/routes/p/[slug]/{etapas,historial,imprimir}/
├── src/routes/marca/[archivo]/
├── src/routes/{+layout,+page,+error,login}
├── static/imprimir.js                          y se quita favicon.svg (hoy es el logo de Svelte)
└── e2e/                                        historial de ejemplo, demo-largo, capturas
```

**Structure Decision**: la lógica del historial en core; lectura y escritura en `lib/server/history`; un componente por
bloque en `components/report`.

## Tramos, agente y nivel

Sin partir el spec (research R12). Nivel **Medio-alto**. Implementa Antigravity en razonamiento alto; respaldo Sonnet 5.5 ·
`high`; revisión independiente Sonnet 5.5 · `high`.

1. **Datos y base** (fases 1 y 2). Pausa: el orquestador revisa la migración, el registro y el relleno.
2. **Reporte** (fases 3 a 6). Pausa: el dueño ve capturas.
3. **Resto y cierre** (fases 7 a 9).

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| La marca no está cargada al publicar | Paso del dueño antes del merge (quickstart §5); lo repite el handoff |
| El relleno tarda con muchos envíos | Páginas de 200, sin texto de tareas; una vez por proyecto |
| El historial falla y frena la ingesta | Corre después del guardado, dentro de `try/catch`, con prueba |
| `/admin` se ve raro con la base nueva | Colores existentes intactos, pruebas actuales y capturas |
| Tocar el hook de sesión | Solo salta `/marca/`, con prueba de que no emite cookies |

## Complexity Tracking

Sin violaciones.
