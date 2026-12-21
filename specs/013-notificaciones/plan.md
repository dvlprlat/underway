# Implementation Plan: Correos de avance

**Branch**: `013-notificaciones` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

## Summary

Cada mañana a las 8:00 (México), el portal compara cómo quedó cada proyecto con correos encendidos al cierre de ayer con su
línea base y, si hubo un hito (parte, etapa o proyecto terminado, proyecto reabierto, fecha movida o bajada de 5 puntos o
más), manda un correo por persona invitada que no se haya dado de baja. El correo dice también lo que no salió bien. La
comparación es una función pura de core sobre el registro diario de 011; la tarea corre con un Cron Trigger a través de un
envoltorio del Worker; la baja es un enlace firmado sin sesión, con baja en un paso para Gmail. Se agregan `/correos`, una
sección en Ajustes, estado por persona en Personas y una casilla en el alta.

## Technical Context

**Language/Version**: TypeScript 6 estricto, Node 24, Svelte 5 (runes)

**Primary Dependencies**: SvelteKit 3.5, adapter-cloudflare 9.0.1, Tailwind 4, Paraglide, Drizzle, zod, Better Auth 1.7.
Ninguna nueva

**Storage**: D1. Migración `0003_correos_avance.sql`, solo aditiva: cinco tablas ([data-model.md](data-model.md))

**Testing**: Vitest (core, plantillas, integración con D1 local), Playwright en CI para `/baja`, `/correos` y `/admin`,
Lighthouse y capturas en local

**Target Platform**: Cloudflare Workers (Paid) con Cron Trigger `0 14-17 * * *`; correo por Cloudflare Email Sending

**Project Type**: monorepo pnpm (portal SvelteKit y una función en `packages/core`)

**Performance Goals**: la corrida de las 8:00 decide y envía todo antes de las 9:00 (SC-002); con 100 proyectos y 300
personas, menos de 2 min

**Constraints**: sin servicios nuevos (IX); sin JavaScript en las páginas; CSP sin estilos en línea en páginas; ningún texto
de tareas en correos, tablas nuevas ni registros (III); `.avances.yml`, payload, `/api/admin` y CLI sin cambios; la vista
del reporte no cambia (solo la cabecera gana el enlace "Correos")

**Scale/Scope**: 5 tablas, 1 función de core, 1 servicio, 4 rutas nuevas, 3 pantallas de `/admin` tocadas, 3 correos, 28
tareas

## Constitution Check

| Principio | Cumple | Cómo |
|---|---|---|
| I. Transparencia | Sí | El correo usa `stateProgress()` como el portal; bajadas, tareas agregadas o quitadas, partes que salen y fechas movidas se dicen al mismo nivel que los hitos; una bajada de 5 puntos manda correo sola |
| II. Nada se queda fuera | Sí | Partes técnicas con su etiqueta; partes quitadas se nombran |
| III. Lo que no se muestra no se guarda | Sí | Todo sale de `DayState` (sin texto de tareas); prueba que lo comprueba con `items_json` lleno |
| IV. Aislamiento | Sí | Solo miembros del proyecto; enlace firmado por persona y proyecto; `/correos` y `/admin` con el `404` de siempre; pruebas en cada ruta |
| V. Mínima fricción | Sí | Baja en un clic y confirmación sin entrar; un correo al día como máximo |
| VI. Una sola lógica | Sí | `progressDigest` en core; el portal solo lee, decide el envío y pinta |
| VII. Contratos | Sí | §6, §8, §9, §10 y §11 de la especificación técnica al día en este PR; migración aditiva; sin cambio de `schemaVersion` |
| VIII. Pruebas | Sí | Casos obligatorios en `contracts/` |
| IX. Sin servicios nuevos | Sí | Cron Triggers y Email Sending son de la plataforma ya contratada (decisión T194) |
| X. Handoff | Sí | Última tarea |

Revisado después del diseño: sin excepciones. La única pieza delicada es la excepción de CSRF de `/baja/*/un-clic` (R8,
T195), acotada a una ruta que no usa sesión.

## Project Structure

```text
specs/013-notificaciones/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md · tasks.md
├── contracts/   resumen.md · correo.md · tarea.md · rutas.md
├── maquetas/    3 correos, 5 páginas de persona, 4 de administración
└── checklists/
```

```text
packages/core/src/digest.ts                       progressDigest y sus tipos (nuevo)
apps/portal/
├── migrations/0003_correos_avance.sql            cinco tablas (nuevo)
├── scripts/worker-entry.ts                       pone el envoltorio como main del Worker (nuevo)
├── src/worker-entry.ts                           wrapWorker: fetch (Origin de un-clic) y scheduled (nuevo)
├── src/lib/server/db/schema.ts                   tablas nuevas
├── src/lib/server/notifications/                 settings, baseline, token, eligible, run, deliver (nuevo)
├── src/lib/server/email/{send,templates}.ts      headers opcionales; progressEmail
├── src/lib/server/auth/hook.ts                   /baja/* y /_tareas/correos sin sesión obligatoria
├── src/lib/server/admin/                         resetSpecState marca la parte; onboarding enciende
├── src/lib/components/TopBar.svelte              enlace "Correos"
├── src/routes/baja/[token]/                      página, acciones y un-clic/+server.ts (nuevo)
├── src/routes/correos/                           preferencias de la persona (nuevo)
├── src/routes/_tareas/correos/+server.ts         ruta interna de la tarea (nuevo)
├── src/routes/admin/proyectos/[slug]/{ajustes,personas}/   sección y estado por persona
├── src/routes/admin/nuevo/[slug]/                casilla del paso 3
├── messages/es.json                              claves email_progress_*, unsubscribe_*, prefs_*, admin_notify_*
└── wrangler.jsonc                                triggers.crons
```

**Structure Decision**: reglas puras en core; consultas y envío en `lib/server/notifications/`; las rutas solo componen. El
envoltorio no importa nada del portal: solo reenvía.

## Tramos, agente y nivel

Un solo spec (research R12), tres tramos con dos pausas. Relevos de agente solo en las pausas.

1. **Reglas, datos y seguridad** (fases 1 a 3): migración, `progressDigest`, línea base, enlace firmado, tarea diaria con
   idempotencia, envoltorio y ruta interna. Nivel **Alto**. Propuesta: Claude Code, Opus 5.5 · `high` (o Antigravity con el
   modelo más capaz en razonamiento alto, si su cuota alcanza). **Pausa 1**: revisión independiente, Opus 5.5 · `high`, de
   reglas, idempotencia, token y excepción de CSRF. **No publicar el tramo 1 solo (P1-7c)**: hasta T013, `/_tareas/correos`
   llama a `runProgressEmails` sin `render` ni `send`, por lo que movería líneas base dejando entregas en `pending`.
2. **Correo y pantallas** (fases 4 a 7). Nivel **Medio-alto**: Antigravity en razonamiento alto o Sonnet 5.5 · `high`.
   **Pausa 2**: el dueño compara capturas y correos simulados con las maquetas.
3. **Cierre** (fase 8): contrato, quickstart, handoff. Revisión independiente, Sonnet 5.5 · `high`.

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| El envoltorio no queda como `main` tras un cambio del adapter | `scripts/worker-entry.ts` falla el build si no encuentra lo esperado; quickstart §2 lo revisa |
| La excepción de CSRF se extiende a otras rutas | Expresión exacta; prueba de que `/login` sin `Origin` sigue en `403` |
| Un hito falso (parte reabierta, etapa renombrada, avance borrado) | Casos 3, 4, 15 y 18 de `contracts/resumen.md` y la prueba de reset de `contracts/tarea.md` |
| Correos dobles por un cron repetido | `notification_runs` con `run_id` y toma de entregas con `UPDATE` condicionado; prueba en paralelo |
| Gmail o Outlook muestran mal el correo | Tablas y estilos en línea de 011; quickstart §5 en clientes reales antes de encender proyectos de clientes |
| Reputación del dominio | Encendido por proyecto, un correo al día, baja en un paso con cabeceras RFC 8058 |
| Correo a quien ya no debe | Elegibilidad comprobada al decidir y otra vez al enviar |

## Complexity Tracking

Sin violaciones.
