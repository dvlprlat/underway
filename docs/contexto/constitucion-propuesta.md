# Constitución propuesta para Spec Kit

Insumo para generar `.specify/memory/constitution.md`. Después de `specify init`, ejecutar `/speckit-constitution` pasando este archivo como entrada. No editar `.specify/memory/constitution.md` a mano.

## Identidad

- Proyecto: Portal de avances (nombre de trabajo `avances`).
- Propósito: que clientes no técnicos vean, con transparencia, el avance real de sus proyectos de software, a partir de los specs de Spec Kit.

## Principios

1. **Transparencia antes que comodidad (MUST).** El avance se calcula por total de tareas y puede bajar. Ninguna funcionalidad puede ocultar trabajo, maquillar porcentajes o mostrar al cliente algo distinto de lo que dicen los specs.
2. **Nada se queda fuera (MUST).** Todo spec existente se publica de alguna forma. Los técnicos se muestran con título claro y etiqueta, no se agrupan ni se esconden.
3. **Lo que no se muestra no se envía (MUST).** El CLI solo manda al portal la información que el cliente puede ver.
4. **Aislamiento por proyecto (MUST).** Una persona solo ve los proyectos donde es miembro; un token solo escribe en su proyecto. Cualquier otra cosa responde 404.
5. **Mínima fricción para el cliente (SHOULD).** Acceso con código por correo, sesión larga, vista legible sin JavaScript y en teléfono.
6. **Una sola lógica de dominio (MUST).** Parser, cálculo de % y validaciones viven en `packages/core`; ni el portal ni el CLI los duplican.
7. **Contratos explícitos (MUST).** Cambios a `.avances.yml`, al payload de ingest o al esquema de base de datos se registran en `docs/contexto/especificacion-tecnica.md` y suben `schemaVersion` cuando rompen compatibilidad.
8. **Pruebas sobre el dominio (MUST).** Todo cambio a `packages/core` lleva pruebas; la frontera de auth lleva pruebas de integración.
9. **Sin servicios nuevos sin decisión (MUST).** Nada fuera de Cloudflare Workers, D1 y Email Sending sin una decisión registrada en `docs/contexto/decisiones.md`.
10. **Handoff al cerrar (MUST).** Ningún spec se da por terminado sin su handoff en `docs/handoff/`.

## Stack

SvelteKit 3, Svelte 5, TypeScript 6, Cloudflare Workers, D1, Drizzle, Better Auth (Email OTP), Cloudflare Email Sending, Tailwind, Paraglide, Vitest, pnpm, Node 24.

## Gobierno

- Las enmiendas a esta constitución se hacen con `/speckit-constitution` y se anotan en `docs/contexto/decisiones.md`.
- El dueño del repo aprueba cualquier excepción a un principio MUST.
