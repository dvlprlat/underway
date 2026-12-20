# Research · 008-ayuda-admin

Verificado el 2026-12-10 contra lo instalado en el worktree (`pnpm install --frozen-lockfile`):
SvelteKit 3.5.0, Svelte 5.60.2, `@inlang/paraglide-js` 3.5.0 (plugin `message-format@4`, solo `es`),
Tailwind 4.3.5, Vitest 5.1.2, Playwright 1.65.2.

## R1 · Textos con nombres técnicos sin marcas de formato

- **Decisión:** cada ayuda es un mensaje de texto plano; los nombres técnicos (`AVANCES_TOKEN`,
  `.avances.yml`) van dentro de la frase como texto normal. Lo que se copia tal cual (rutas de archivos,
  `proyecto: {slug}`, el comando de admins) es un mensaje aparte que el componente pone en `<code>`.
- **Motivo:** el proyecto usa `plugin-message-format@4` sin marcas (markup) y los componentes nunca usan
  `{@html}`. Comprobado compilando mensajes de prueba con `pnpm paraglide`: `<correo>`, `[--quitar]`,
  `→`, `«»` y `{slug}` salen tal cual (Svelte escapa `<` al pintar).
- **Alternativas:** marcas de Paraglide (otro plugin o componente, más piezas); `{@html}` (riesgo de
  inyección y rompe la regla de cero HTML en mensajes).

## R2 · Dirección del portal en los ejemplos sin tocar los `load`

- **Decisión:** `/admin/+page.svelte` y `/admin/proyectos/[slug]/+page.svelte` leen `page.url.origin`
  de `$app/state` y lo pasan como `{origin}` a los mensajes.
- **Motivo:** `+error.svelte` ya usa `page` de `$app/state` en el servidor con `csr = false`. Evita
  cambiar `load` (FR-013) y la dirección es la real donde se trabaja (local o producción). Detrás de
  Workers con dominio propio, `url.origin` es `https://avances.astel.mx` (el mismo que usa `adminAction`).
- **Alternativas:** devolver `origin` desde el `load` (toca servidor y pruebas de `load`); fijar
  `https://avances.astel.mx` (mal en local y en un futuro despliegue de otra organización, el portal será
  open source).

## R3 · Cuándo abre la guía "Conectar el repo"

- **Decisión:** abierta si `data.specs.length === 0` (ningún spec con avance guardado); cerrada si no.
  Ajusta la redacción de T92 ("sin configuración recibida") a "sin avance guardado de ningún spec".
- **Motivo:** `data.specs` ya llega en el `load` de 007 (`listSpecStates`); `configReceivedAt` no está
  en `findProjectAccess` y leerlo exigiría una consulta nueva (FR-013). El primer envío correcto es
  `--all` y siempre trae specs, así que en la práctica los dos criterios coinciden. Casos raros
  aceptados: una config sin ningún spec en `specs/`, o reiniciar todos los specs, dejan la guía abierta;
  solo cambia si el bloque se ve abierto, nada más.
- **Alternativas:** consulta nueva de `config_received_at` (más servidor para una diferencia invisible
  en la práctica).

## R4 · Asociación de ayuda y error al campo

- **Decisión:** `aria-describedby` con el id de la ayuda siempre y, si hay error, el id del error
  después: `"new-project-slug-help new-project-slug-error"`. Una función pura `describedBy(...ids)` en
  `apps/portal/src/lib/components/admin/described-by.ts` une los ids presentes con espacio.
- **Motivo:** el orden de los ids es el orden en que el lector de pantalla los lee (ayuda y luego error,
  como se ven). Una función evita repetir el ternario en ocho campos y se prueba con Vitest.
- **Alternativas:** el error dentro de la ayuda (cambia `FieldError` de 007), `aria-description`
  (soporte desigual).

## R5 · Un `<summary>` con pregunta propia por sección

- **Decisión:** el formato de T90 ("¿Cómo funciona?" plegable) se aplica con una pregunta concreta por
  sección ("¿Qué es un token y dónde se guarda?", "¿Cuándo reiniciar un spec?", ...), en un componente
  `HowItWorks` (`summary` + contenido como snippet `children` + `open` opcional).
- **Motivo:** cuatro `summary` iguales en una página se leen igual en la lista de controles de un lector
  de pantalla; la pregunta dice qué responde el bloque antes de abrirlo. `<details>` nativo ya se usa en
  `SpecTasks.svelte` (006) y en "Cambiar nombre" (007): teclado y estado sin JavaScript.
- **Alternativas:** "¿Cómo funciona?" literal en todas (ambiguo fuera de contexto).

## R6 · Agente de implementación

- **Decisión (propuesta, la aprueba el dueño):** Antigravity con el modelo más capaz disponible en
  razonamiento medio (W2, W4); respaldo Sonnet 5.5 · `medium`. Revisión independiente: Sonnet 5.5 ·
  `high` (tabla W3).
- **Motivo:** nivel Medio sin riesgo de seguridad; los textos exactos ya están en
  `contracts/help-texts.md`, así que el trabajo es colocar componentes y pruebas. Antigravity implementó
  estas mismas pantallas en 007 (58/58 tareas, una por commit, Lighthouse 100) y reparte el consumo
  entre proveedores. El encargo repite la regla de una tarea por commit y la de no cambiar la redacción.
- **Alternativas:** Sonnet 5.5 · `medium` (igual de apto; consume del mismo límite que el orquestador).
