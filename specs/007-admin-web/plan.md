# Implementation Plan: Página de administración del portal

**Branch**: `007-admin-web` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/007-admin-web/spec.md`

**Implementa (propuesta, research R16)**: Antigravity (worker de Orca `--agent antigravity`, el modelo
más capaz disponible en razonamiento medio; nivel Medio). Respaldo: Sonnet 5.5 · `medium`. Revisión
independiente: Sonnet 5.5 · `high` (W3). Leer `AGENTS.md` primero y luego `docs/handoff/005-admin.md`,
`docs/handoff/002-acceso.md` y `docs/handoff/004-portal.md`. **Una tarea por commit**, marcada en ese
mismo commit.

## Summary

Una sección `/admin` dentro del portal, con dos páginas pintadas en el servidor y sin JavaScript de
cliente:

- `/admin`: clientes y proyectos, crear y renombrar, y la lista de administradores (solo lectura).
- `/admin/proyectos/[slug]`: nombre y estado, miembros, tokens y specs con avance guardado.

Cada operación es una form action que llama **directo** a los servicios de 005
(`lib/server/admin/`), sin pasar por `/api/admin` (T60). La llamada va a través de un envoltorio
único, `adminAction`, que exige sesión de admin antes de tocar nada (las actions corren antes que los
`load`, research R2). Cada `load` de página también llama primero a `requireAdmin`, porque corre en
paralelo con la del layout.

Lo demás:

- Las acciones que quitan algo piden confirmación en dos pasos dentro de la misma action (T81, R6).
- El token nuevo solo vive en la respuesta de `generarToken` (FR-014, R4, R5).
- `/admin` no tiene layout visual, para que el 404 de un viewer no se distinga del de un proyecto
  inexistente (R3).
- Se agregan dos lecturas a los servicios (`listAdmins` y `listSpecStates`) y el enlace
  "Administración" en la cabecera de todas las páginas con sesión, solo para admins (T84, R15).
- Sin migraciones, sin dependencias nuevas, sin cambios a `/api/admin`, al CLI, a `packages/core` ni a
  `hooks.server.ts`.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (estricto), Node 24

**Primary Dependencies**: existentes, verificadas en `node_modules` de este worktree (research R1):
SvelteKit 3.5.0, Svelte 5.60.2, adapter-cloudflare 9.0.1, Paraglide 3.5.0, Better Auth 1.7.30,
Drizzle ORM 0.45.4, Tailwind 4.3.5, Vitest 5.1.2, Playwright 1.65.2, Lighthouse 13.7.0. Ninguna nueva.

**Storage**: Cloudflare D1, tablas de §6 sin cambios; ninguna migración (`data-model.md`)

**Testing**: Vitest:

- integración de `load` y actions contra D1 local con `createTestD1()` y `fillTestEnv()`;
- frontera de todas las actions;
- flujo SC-002 con `handleIngest` y `createLoginHarness`;
- componentes con `renderHtml`.

Playwright `e2e/admin.e2e.ts` con la configuración que ya está en `main`; corre en el job `navegador`
del CI. Lighthouse en local (T50).

**Target Platform**: Cloudflare Workers (`https://avances.astel.mx`); navegadores de escritorio y
teléfono desde 360 px

**Project Type**: monorepo; este spec solo toca `apps/portal` y docs

**Performance Goals**: la página de un proyecto hace 4 lecturas (encabezado, miembros, tokens y
specs); con decenas de filas, sin objetivo propio. Mismo orden que la vista del cliente (< 1 s).

**Constraints**:

- el viewer recibe un 404 igual (estado y texto visible) al de `/p/no-existe`;
- ninguna consulta de una página de `/admin` antes de `requireAdmin`;
- ninguna action sin `requireAdmin`;
- el token nunca en la dirección, en cookies, en registros ni duplicado en un `<script>`;
- sin JavaScript obligatorio;
- textos en Paraglide;
- sin `style=` en línea (CSP);
- RAM de 14 GB compartida entre worktrees (D6).

**Scale/Scope**: 3 rutas (layout más 2 páginas), 10 actions, 6 componentes, 1 adaptador (`page.ts`),
2 lecturas nuevas, unas 40 claves de mensajes

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple |
|---|---|
| I. Transparencia | La página no calcula ni muestra porcentajes; reiniciar un spec borra solo su estado vigente y conserva el historial (igual que el CLI). Pasa |
| II. Nada se queda fuera | No cambia lo que el cliente ve ni el CLI. Pasa |
| III. Lo que no se muestra no se envía | No toca la ingesta ni el payload. Pasa |
| IV. Aislamiento | Un viewer recibe el mismo 404 en toda página y action de `/admin` (R2, R3); cada action vuelve a comprobar el permiso; prueba de frontera sobre todas las actions. Registro cerrado intacto: invitar usa `inviteMember`. Pasa |
| V. Mínima fricción | Sin JavaScript (`csr = false`), accesible AA, 360 px, misma sesión (T80). Pasa |
| VI. Una sola lógica | Reglas y validaciones de `@avances/core` y de los servicios de 005; las actions no reimplementan nada. Pasa |
| VII. Contratos explícitos | Sin cambios de esquema, payload ni API. §10 de la especificación técnica se actualiza con `/admin` (T80 a T83) en este PR. Pasa |
| VIII. Pruebas | Integración de la frontera de admin y de cada action; `pnpm check`, `test`, `lint` en verde. Pasa |
| IX. Sin servicios nuevos | Ninguno. Pasa |
| X. Handoff | `docs/handoff/007-admin-web.md` y `docs/ESTADO.md` al cerrar; una tarea por commit. Pasa |

**Re-check tras el diseño (Phase 1):** sin cambios. Desviación del plan de specs registrada como
decisión (T82: los permisos de admin no se cambian desde la página), no de la constitución.

## Project Structure

### Documentation (this feature)

```text
specs/007-admin-web/
├── plan.md              # este archivo
├── research.md          # R1 a R16
├── data-model.md        # lecturas nuevas y forma de los resultados
├── quickstart.md        # verificación local, preview y producción
├── contracts/
│   ├── admin-pages.md   # rutas, actions, pantallas y componentes
│   └── page-helpers.md  # adminAction, adminDeps, lecturas nuevas
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/portal/
├── messages/es.json                         # bloque admin_* después de admin_error_internal_error
├── e2e/
│   ├── admin.e2e.ts                         # nuevo; lo corre el job `navegador` del CI
│   ├── login.ts                             # + loginAsAdmin al final
│   └── lighthouse.ts                        # + /admin y un proyecto con sesión de admin
└── src/
    ├── lib/
    │   ├── components/AdminLink.svelte      # nuevo: enlace "Administración" (T84)
    │   ├── components/admin/                # nuevos: AdminHeader, ActionMessage, FieldError,
    │   │                                    #   ConfirmPanel, TokenReveal, ProjectStatusText (+ pruebas)
    │   └── server/admin/
    │       ├── page.ts                      # nuevo: adminAction, adminDeps, readFields, parseOrFail
    │       ├── page.test.ts                 # nuevo
    │       ├── admins.ts                    # + listAdmins
    │       └── specs.ts                     # + listSpecStates
    └── routes/
        ├── +page.server.ts, +page.svelte    # enlace "Administración" (FR-005, T84)
        ├── page.server.test.ts              # + caso admin/viewer
        ├── p/[slug]/+page.server.ts, +page.svelte, page.server.test.ts   # lo mismo (T84)
        └── admin/
            ├── +layout.server.ts            # guardia, csr = false, Cache-Control (sin +layout.svelte)
            ├── +page.server.ts, +page.svelte
            ├── page.server.test.ts
            └── proyectos/[slug]/
                ├── +page.server.ts, +page.svelte
                └── page.server.test.ts
docs/contexto/especificacion-tecnica.md       # §10 (/admin), §5.2 (una frase), cabecera
docs/contexto/decisiones.md                   # T80 a T84 (ya escritas)
docs/plan/specs-v1.md                         # sección 007: agente y T82
```

**Structure Decision**: todo vive en `apps/portal`: las rutas en `routes/admin/`, el adaptador y las
lecturas en `lib/server/admin/` y los componentes en `lib/components/admin/`. Esos son archivos de 007
Fuera de eso, solo cambian las cabeceras y `load` de `/` y `/p/[slug]` (T84), `e2e/` y docs.
`packages/core`, `packages/cli`, `/api/admin` y `hooks.server.ts` no cambian.

## Decisiones del plan

- **Rutas:** `/admin` y `/admin/proyectos/[slug]` (en español, legibles para el dueño). Las actions
  también van en español (`crearCliente`, `revocarToken`…), como `solicitar` y `verificar` de
  `/login`.
- **Sin `+layout.svelte` en `/admin`** (R3), con `+layout.server.ts` como segundo guardia.
- **`csr = false`** en toda la sección (R4).
- **Resultado en la respuesta, sin redirigir** (R5); el reenvío al recargar es aceptado (T83).
- **Confirmación dentro de la misma action** con `confirmar=si` (R6, T81).
- **Lecturas nuevas** `listAdmins` y `listSpecStates` sin ruta en la API (R9).
- **Agente:** Antigravity, con respaldo Sonnet 5.5 · `medium` (R16). El dueño lo confirma al aprobar.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Una action nueva sin `adminAction` dejaría la frontera abierta | Prueba que recorre `Object.keys(actions)` de cada página con viewer y sin sesión |
| El 404 del viewer se pinta con algo de la administración | Sin `+layout.svelte`; estado y texto visible contra `/p/no-existe` en quickstart §3 y en `admin.e2e.ts` |
| La `load` de una página consulta antes de que la guardia del layout responda (corren en paralelo) | `requireAdmin(event)` como primera línea de cada `load`, con prueba de viewer |
| Un `tokenId` de otro proyecto se revoca (`revokeToken` no filtra por proyecto) | La action comprueba la pertenencia también con `confirmar=si`, con prueba |
| **Aceptado:** si una `load` falla después de crear el token, queda vivo sin haberse mostrado | Aparece en la lista y se puede revocar; va al handoff |
| **Aceptado:** algunos navegadores vuelven a mostrar el token con "Atrás" (bfcache) pese a `no-store` | Va al handoff |
| El token se cuela en un registro o en `values` | `values` solo con campos escritos; `generarToken` no tiene campos; prueba que espía `console.error` en una falla de `createToken` y revisa que la respuesta de un GET posterior no tenga el token |
| `pnpm preview` rechaza los formularios de `localhost` (CSRF con `paths.origin` de producción) | Conocido desde 002: el recorrido se hace en `pnpm dev`; en `preview` solo se comprueba el 403 de origen ajeno |
| Tope de 3 códigos por hora al entrar como admin en Playwright y Lighthouse | `demo:local` y el seed limpian el límite como en 004; un solo `loginAsAdmin` por corrida |
| La prueba de navegador de 007 rompe el CI | Archivo propio, con la config y las funciones de entrada existentes; el job `navegador` la corre en el PR |
| RAM de 14 GB con varios worktrees | D6: una suite pesada a la vez; durante el trabajo, pruebas por archivo |

## Coordinación con 006-detalle-cliente

006 ya está integrado en `main` (PR #12) y `main` ya está integrado en esta rama. El acuerdo D1 a D9
(en el `plan.md` de 006) queda **cumplido, salvo D5 y D6**, que son de la máquina local y siguen
vigentes:

| Id | Regla vigente |
|---|---|
| D5 | Puertos de 007: `pnpm dev` en 5173 y `preview` en 4173, con `PUBLIC_ORIGIN=http://localhost:5173` en el `.dev.vars` de este worktree. `pnpm test:e2e` y `test:a11y` usan el puerto 5174, que necesita `PUBLIC_ORIGIN=http://localhost:5174`: para esas corridas se cambia temporalmente el `.dev.vars` y se vuelve a 5173 al terminar |
| D6 | Una sola suite pesada a la vez entre worktrees: antes de `pnpm test` completo, `test:e2e`, `test:a11y` o el build, `pgrep -af "(bin/vitest\|playwright\|lighthouse)"` y esperar si hay algo de otro. Durante el trabajo, `pnpm --filter @avances/portal exec vitest --run <archivo>` |

En particular, la restricción D1 (no editar archivos de 006) ya no aplica: 007 edita
`routes/p/[slug]/**` para el enlace de T84.

## Complexity Tracking

Sin violaciones de la constitución; no aplica.
