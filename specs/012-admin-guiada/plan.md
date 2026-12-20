# Implementation Plan: Administración guiada

**Branch**: `012-admin-guiada` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

## Summary

`/admin` pasa de dos páginas largas a un inicio con avisos, un alta de tres pasos y un proyecto con cuatro pestañas, sobre la
base visual de 011. Los avisos se calculan con datos que ya existen. Los servicios de 005 a 009 no cambian; se agregan tres:
crear cliente y proyecto juntos, corregir la dirección mientras nadie la usa y volver a invitar con límite.

## Technical Context

**Language/Version**: TypeScript 6 estricto, Node 24, Svelte 5 (runes)

**Primary Dependencies**: SvelteKit 3.5, Tailwind 4, Paraglide, Drizzle, zod. Ninguna nueva

**Storage**: D1, **sin migración**

**Testing**: Vitest (core, componentes, integración con D1), Playwright en CI, Lighthouse y capturas en local

**Target Platform**: Cloudflare Workers; navegadores actuales desde 360 px

**Project Type**: monorepo pnpm (portal SvelteKit y una función en `packages/core`)

**Performance Goals**: inicio con 100 proyectos activos en menos de 1 s

**Constraints**: sin JavaScript; CSP sin estilos en línea; `/api/admin`, CLI, `.avances.yml` y payload sin cambios; la vista del
cliente no cambia

**Scale/Scope**: 9 rutas, 28 funciones de inventario, 6 avisos, 36 tareas

## Constitution Check

| Principio | Cumple | Cómo |
|---|---|---|
| I. Transparencia | Sí | El inicio usa el mismo cálculo del reporte; terminar o borrar avance dice qué verá el cliente |
| II. Nada se queda fuera | Sí | En proyectos largos, Resumen cuenta las partes que no lista y enlaza a todas |
| III. Lo que no se muestra no se guarda | Sí | Ninguna consulta nueva lee `items_json` |
| IV. Aislamiento | Sí | Guardia en cada página y acción; prueba que las descubre; objetos de otro proyecto rechazados |
| V. Mínima fricción | Sí | Alta de 4 datos, sin JavaScript, 360 px, accesibilidad 100 |
| VI. Una sola lógica | Sí | `slugFromName` en core. Los avisos leen tablas del portal que el CLI no conoce: viven en el portal |
| VII. Contratos | Sí | §10 y §11 al día en este PR; sin cambio de API, esquema ni `schemaVersion` |
| VIII. Pruebas | Sí | Casos obligatorios en `contracts/` |
| IX. Sin servicios nuevos | Sí | |
| X. Handoff | Sí | Última tarea |

Revisado después del diseño: sin excepciones.

## Project Structure

```text
specs/012-admin-guiada/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md · tasks.md
├── contracts/   rutas.md · avisos.md · direccion.md · inventario.md · textos.md
├── maquetas/    referencia visual
└── checklists/
```

```text
packages/core/src/slug.ts                     dirección a partir del nombre (nuevo)
apps/portal/src/
├── lib/brand/{brand.css,colors.ts}           colores de aviso y fondos suaves
├── lib/format.ts                             "Hoy", "Ayer", "Hace N días"
├── lib/components/TopBar.svelte              menú de administración
├── lib/components/admin/                     piezas de contracts/rutas.md
├── lib/server/admin/                         facts, attention, steps, onboarding, overview, actions/
├── lib/server/members/invite.ts              resendInvite
├── lib/server/github/section.ts              error vigente, en una función común
└── routes/admin/                             9 rutas
apps/portal/e2e/                              datos, pruebas, capturas, accesibilidad, origen.ts
```

**Structure Decision**: reglas puras separadas de las consultas; una acción compartida es una función; las páginas solo
componen.

## Tramos, agente y nivel

Sin partir el spec (research R12). Nivel **Medio-alto**. Implementa Antigravity en razonamiento alto si su cuota alcanza para el
tramo; si no, Sonnet 5.5 · `high`. Relevos solo en las pausas.

1. **Reglas y seguridad** (fases 1 y 2). La página vieja sigue en pie. Pausa: revisión independiente, Opus 5.5 · `high`.
2. **Pantallas** (fases 3 a 7). Pausa: el dueño compara capturas con maquetas.
3. **Cierre** (fase 8). Revisión independiente, Sonnet 5.5 · `high`.

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| Una función se pierde al mover | Inventario con prueba por fila; la página vieja se borra al final de US3 |
| Una ruta nueva sin guardia | La prueba descubre los archivos y compara con la tabla |
| La llave aparece donde no debe | Prueba sobre el HTML de todas las páginas y sobre los registros |
| GitHub no regresa al paso 2 | El inicio lleva ahí en un clic; se comprueba en producción |
| Se agota la cuota a media fase | Comprobarla antes de cada tramo; relevo en las pausas |
| Las pruebas de navegador de 007 a 009 dejan de aplicar | Se reescriben por recorrido, sin bajar la cobertura del inventario |

## Complexity Tracking

Sin violaciones.
