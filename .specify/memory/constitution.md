# Constitución de Underway

Proyecto: Underway, portal de avances. Propósito: que clientes no técnicos vean,
con transparencia, el avance real de sus proyectos de software, a partir de los specs de Spec Kit.

Fuente: `docs/contexto/constitucion-propuesta.md`. El contexto completo vive en `AGENTS.md` y `docs/`.

## Principios

### I. Transparencia antes que comodidad (MUST)

El avance se calcula por total de tareas y puede bajar cuando crece el alcance. Ninguna
funcionalidad puede ocultar trabajo, maquillar porcentajes o mostrar al cliente algo distinto de lo
que dicen los specs. El porcentaje siempre va junto al conteo de tareas y se redondea hacia abajo.

Motivo: la confianza del cliente depende de que el número sea verdad, también cuando baja.

### II. Nada se queda fuera (MUST)

Todo spec existente se publica de alguna forma. Todo directorio de `specs/` tiene entrada en
`.avances.yml`; si falta, el CLI falla. Los specs técnicos se muestran con título claro, conteo y
etiqueta "Técnico"; no se agrupan ni se esconden.

### III. Lo que no se muestra no se envía ni se guarda (MUST)

En modo token, el CLI solo manda al portal la información que el cliente puede ver: el texto de las
tareas de specs `tecnico: true` o `detalle: false` no sale del repo del cliente, y el portal lo
descarta si llega. En modo App de GitHub (spec 009), el portal lee el repo: solo lee `.avances.yml`
y `specs/`, y descarta el texto de esas tareas antes de guardar; nunca lo guarda ni lo registra.

Motivo: privacidad del código del cliente.

### IV. Aislamiento por proyecto (MUST)

Una persona solo ve los proyectos donde es miembro; un token o un repo conectado solo escribe en su
proyecto.
Un proyecto ajeno o inexistente responde 404. Solo los correos invitados reciben código de acceso.

### V. Mínima fricción para el cliente (SHOULD)

Acceso con código de un solo uso por correo, sesión larga, vista legible sin JavaScript (SSR),
accesible y usable en un teléfono desde 360 px.

Motivo: el cliente no es técnico; cada paso extra es una razón para no entrar.

### VI. Una sola lógica de dominio (MUST)

Parser de `tasks.md`, cálculo de %, estado de un spec, limpieza de texto y validaciones viven en
`packages/core`. Ni el portal ni el CLI los duplican.

### VII. Contratos explícitos (MUST)

Cambios a `.avances.yml`, al payload de ingesta, a la API o al esquema de base de datos se registran
en `docs/contexto/especificacion-tecnica.md` en el mismo PR que los implementa, y suben
`schemaVersion` cuando rompen compatibilidad. Las migraciones solo agregan (expand/contract): nada se
borra ni se renombra en el mismo cambio que deja de usarlo.

Motivo: el merge a `main` despliega y migra en un solo paso; el código anterior debe seguir
funcionando contra el esquema nuevo.

### VIII. Pruebas sobre el dominio (MUST)

Todo cambio a `packages/core` lleva pruebas. La frontera de autenticación y aislamiento lleva pruebas
de integración. `pnpm check`, `pnpm test` y `pnpm lint` en verde antes de cada merge.

### IX. Sin servicios nuevos sin decisión (MUST)

Nada fuera de Cloudflare Workers (y sus bindings incluidos), D1 y Email Sending sin una decisión
registrada en `docs/contexto/decisiones.md`.

### X. Handoff al cerrar (MUST)

Ningún spec se da por terminado sin su handoff en `docs/handoff/` y `docs/ESTADO.md` al día. Las
tareas de `tasks.md` se marcan en el mismo commit que las implementa.

Motivo: el siguiente agente no tiene acceso a la conversación anterior; el portal lee los checkboxes.

## Stack y restricciones

- SvelteKit 3 + Svelte 5 (runes) + TypeScript 6 estricto, `adapter-cloudflare`, config en
  `vite.config.ts`, alias `#lib`. Sin remote functions de SvelteKit.
- Cloudflare Workers (Workers Paid), D1 con Drizzle, Better Auth con Email OTP de 6 dígitos y
  registro cerrado, Cloudflare Email Sending.
- Tailwind CSS, Paraglide con `es` (base) y `en`, un idioma por instancia (`PORTAL_LANG`), cero
  textos fijos en componentes, zod para toda entrada externa, Vitest; Playwright solo donde el plan
  lo pida.
- pnpm workspaces, Node 24.
- `X-Robots-Tag: noindex` en todas las respuestas y `robots.txt` con `Disallow: /`.
- Código, tablas y JSON interno en inglés; lo que escribe una persona en `.avances.yml` y lo que
  leen el CLI y las API, en español; lo que ve una persona en el portal y sus correos, en el idioma
  de la instancia (español por defecto).

## Flujo de desarrollo

- Un spec por rama `NNN-nombre`, en su propio worktree de Orca creado desde `main`.
- El orquestador (Claude Code, Opus 5.5 · `high`) escribe `spec.md`, `plan.md` y `tasks.md`; el
  agente asignado implementa con el modelo y esfuerzo de `docs/plan/specs-v1.md`.
- Las desviaciones del plan o del contrato se registran en el handoff; nunca se improvisan en
  silencio.
- El merge a `main` lo hace el dueño del repo y equivale al deploy. Ningún agente ejecuta
  migraciones remotas ni deploys a mano.

## Gobierno

- Esta constitución prevalece sobre otras prácticas del repo. El plan de cada spec incluye un
  "Constitution Check" contra estos principios.
- Las enmiendas se hacen con `/speckit-constitution`, se anotan en `docs/contexto/decisiones.md` y
  suben la versión: MAJOR si se quita o redefine un principio, MINOR si se agrega uno o se amplía de
  forma material, PATCH para aclaraciones.
- El dueño del repo aprueba cualquier excepción a un principio MUST; la excepción queda escrita en
  el handoff del spec que la necesita.

**Version**: 2.2.0 | **Ratified**: 2026-12-08 | **Last Amended**: 2026-12-21
