# Cómo contribuir a Underway

> Read in English: [CONTRIBUTING.md](CONTRIBUTING.md)

Gracias por el interés. Puedes escribir issues y pull requests en español o en inglés. Esta guía resume lo necesario; el detalle de las convenciones del código está
en [AGENTS.md](AGENTS.md), que es la fuente de verdad (no se copia aquí).

## Cómo se trabaja en este repo

Underway se desarrolla en un repo privado y aquí se publica cada versión como un solo commit (ver
[«Sobre este repo»](README.es.md#sobre-este-repo)). Por eso:

- Los **issues** se atienden aquí.
- Un **pull request** se revisa aquí. Si se acepta, quien mantiene el proyecto lo aplica en el repo
  privado con tu autoría (`Co-authored-by`), llega en la siguiente versión y el pull request se cierra con
  la explicación. No se promete un plazo.

## Qué se acepta

- Errores con pasos para reproducirlos, y sus arreglos.
- Mejoras a la documentación.
- Mejoras pequeñas y enfocadas. Para algo grande (una pantalla nueva, otro proveedor, un formato nuevo),
  **abre primero un issue** y espera respuesta: evita que trabajes en algo que no encaja.

Lo que no se acepta es lo que contradiga las reglas de producto de [AGENTS.md](AGENTS.md#reglas-de-producto-que-no-se-negocian):
maquillar el porcentaje, esconder specs, guardar texto que el cliente no debe ver, romper el aislamiento
entre clientes, abrir el registro o permitir la indexación. Tampoco se agregan servicios externos (otra
base, otro proveedor de correo, colas) sin una decisión registrada en
[`docs/contexto/decisiones.md`](docs/contexto/decisiones.md).

Para reportar una vulnerabilidad, **no** abras un issue: sigue [SECURITY.es.md](SECURITY.es.md).

## Preparar el entorno

Necesitas Node 24 y pnpm (la versión exacta está en `packageManager` de `package.json`). No necesitas
cuenta de Cloudflare.

```sh
pnpm install
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # llena BETTER_AUTH_SECRET y ADMIN_TOKEN
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

Los pasos completos están en el [README](README.es.md#probarlo-en-local).

## Antes de abrir un pull request

Corre, desde la raíz, y que las tres pasen:

```sh
pnpm check   # svelte-check y tsc en todo el monorepo
pnpm test    # Vitest (unidad e integración)
pnpm lint    # prettier --check y ESLint
```

Si tocaste pantallas del portal, corre también las pruebas de navegador (Playwright, Chromium). Son las
del job `navegador` de [`ci.yml`](.github/workflows/ci.yml), que también corre en cada pull request:

```sh
pnpm --filter @avances/portal exec playwright install chromium   # una sola vez
# Crea apps/portal/.dev.vars.e2e como lo hace el paso «Variables locales del portal» de ci.yml
pnpm test:e2e
```

`.dev.vars.e2e` lleva valores de un solo uso (incluida una llave de GitHub de prueba) y está en
`.gitignore`. No pongas ahí secretos reales. `pnpm test:a11y` mide accesibilidad con Lighthouse, solo en
local.

Si tienes poca memoria, `VITEST_MAX_WORKERS=2 pnpm test` limita los procesos de las pruebas.

## Convenciones

- **Commits** en español, con prefijo convencional (`feat:`, `fix:`, `docs:`, `chore:`, `test:`) y, si
  hay spec, su id: `feat(003): parser de tasks.md`.
- **Código** en inglés (nombres, tablas, columnas, JSON interno); lo que ve el usuario, en español, con
  Paraglide: cero textos fijos en los componentes.
- **TypeScript estricto**, sin `any` salvo con un comentario que lo justifique. Toda entrada externa se
  valida con zod (esquemas de `packages/core`).
- **La lógica de dominio** (parser de `tasks.md`, cálculo del porcentaje) vive solo en `packages/core`.
  No la dupliques.
- **Migraciones solo aditivas:** no se borra ni se renombra una columna o tabla que el código anterior
  todavía usa. No corras migraciones remotas ni despliegues: eso lo hace el dueño de cada instancia.
- **Secretos** nunca en el repo.
- **Si cambias el formato de `.avances.yml` o del payload de ingesta**, actualiza la
  [especificación técnica](docs/contexto/especificacion-tecnica.md) y sube `schemaVersion`.
- Si cambiaste `packages/cli`, regenera el archivo único con `pnpm bundle` (`templates/avances.mjs`) y
  súbelo en el mismo pull request.

## Spec Kit

El proyecto se construye con [GitHub Spec Kit](https://github.com/github/spec-kit): cada cambio grande
es un _spec_ en `specs/NNN-nombre/` (`spec.md`, `plan.md`, `tasks.md`), y el propio portal reporta su
avance con esos archivos. Qué significa para ti:

- Un cambio pequeño (un error, un texto) **no necesita spec**.
- Un cambio grande se habla primero en un issue. Si se acepta, quien mantiene el proyecto escribe o
  revisa el spec contigo antes de la implementación; los comandos son `/speckit-specify`,
  `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks` e `/speckit-implement`.
- Si trabajas dentro de un spec existente, marca cada tarea de su `tasks.md` en el mismo commit que la
  implementa. El portal lee esos checkboxes; marcarlas tarde o en bloque falsea el avance. No reescribas
  ni reordenes tareas ya marcadas.
- Si una decisión del plan no se puede cumplir, no improvises en silencio: dilo en el pull request.

El flujo completo (worktrees, handoffs, revisión) está en [AGENTS.md](AGENTS.md#flujo-de-trabajo-por-spec-spec-kit--orca).

## Licencia

Al contribuir aceptas que tu aportación se publica bajo la [licencia MIT](LICENSE) del proyecto.
