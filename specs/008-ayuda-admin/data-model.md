# Data model · 008-ayuda-admin

Sin cambios de base de datos, migraciones, esquemas de `packages/core` ni datos de `load` (FR-013).

## Datos que usan las ayudas (ya existen)

| Dato | De dónde sale | Para qué |
|---|---|---|
| `page.url.origin` | `$app/state` (R2) | `{origin}` en la ayuda del identificador de proyecto y en "¿Cómo funciona el acceso?" |
| `data.project.slug`, `data.project.name` | `load` de `/admin/proyectos/[slug]` (007) | `proyecto: {slug}` e intro de la guía |
| `data.specs.length` | `load` de `/admin/proyectos/[slug]` (`listSpecStates`, 007) | Guía abierta si es 0 (R3, T92) |
| `form` (fallo de action) | 007 | Si hay error, `aria-describedby` agrega el id del error (R4) |

## Catálogo de mensajes

Las claves nuevas y su texto exacto están en `contracts/help-texts.md`. Prefijos:
`admin_help_*` (campos), `admin_howto_*` (plegables de sección), `admin_guide_*` (guía del repo) y
`admin_admins_cli_command` / `admin_admins_cli_help` (sección de administradores).

## Componentes nuevos (`apps/portal/src/lib/components/admin/`)

| Componente | Props | HTML |
|---|---|---|
| `FieldHelp.svelte` | `id: string`, `text: string` | `<p {id} class="mt-1 text-sm text-zinc-600">` |
| `HowItWorks.svelte` | `summary: string`, `open?: boolean`, `children: Snippet` | `<details open={open ? true : undefined}><summary class="link …">` + contenido |
| `RepoGuide.svelte` | `projectSlug: string`, `projectName: string`, `open: boolean` | `HowItWorks` con `<ol>` de 5 pasos y bloques `<code>` |
| `described-by.ts` | `describedBy(...ids: (string \| false \| null \| undefined)[]): string \| undefined` | Une los ids presentes con espacio; `undefined` si no hay ninguno |

Sin `style=` en ningún componente (prueba de 007).
