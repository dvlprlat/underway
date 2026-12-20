# Research: 010-nombre-licencia

Comprobado el 2026-12-19 contra el repo, la documentación oficial de GitHub y la de Cloudflare.

## R1 · Regla para decidir qué se renombra

**Decisión:** "Underway" es el nombre del **software**. "avances" se queda en lo que **ya está desplegado o
vive en otros repos**: nadie tiene que tocar nada por el cambio de nombre.

| Cosa | ¿Cambia? | Motivo |
|---|---|---|
| Presentación, instrucciones, constitución, especificación técnica | Sí | Es lo que lee quien llega al repo |
| Nombre del paquete raíz (`package.json`) | Sí, `underway` | Una línea, sin efectos |
| CLI: binario, ayuda, mensajes, cabecera | Sí, `underway` | Decisión del dueño |
| Paquetes internos `@avances/portal`, `@avances/core`, `@avances/cli` | No | Ver R2 |
| `templates/avances.mjs` y su copia `.github/avances.mjs` | No | Ver R3 |
| Workflow `avances`, `AVANCES_*`, `.avances.yml`, tokens `avn_` | No | Contrato con repos de cliente |
| Worker y D1 `avances`, bindings, dominio | No | Cambiarlos crearía recursos nuevos en producción |
| `User-Agent: avances-portal` hacia GitHub, variables internas del bundle | No | Nadie los ve |
| "Avances · Astel" en pantallas y correos | No | T33: es la marca de la instancia |

## R2 · Paquetes internos `@avances/*`

**Decisión:** no renombrarlos.

**Motivo:** son privados y nunca salen del monorepo. Renombrarlos toca más de 60 archivos, el lockfile, el
CI y los comandos `pnpm --filter`, a cambio de nada visible para quien usa el software. El README lo explica
en una línea. Si algún día se publica el CLI en npm, solo hay que cambiar el nombre de ese paquete.

**Alternativa:** `@underway/*`. Es mecánico, pero ensucia el historial y da riesgo sin beneficio.

## R3 · Nombre del archivo del CLI

**Decisión:** el archivo sigue siendo `templates/avances.mjs`; cambia lo que dice por dentro
(`// underway 0.3.0 · …` y la ayuda).

**Motivo:** un repo actualiza su CLI copiando el archivo encima del anterior. Con el mismo nombre, el
workflow no cambia. Con otro nombre convivirían dos rutas, y `/admin` y el portal tendrían que explicar
ambas. Cuando el CLI se publique en npm, el archivo desaparece (T19).

**Alternativa:** `templates/underway.mjs` para repos nuevos. Descartada: dos nombres para lo mismo.

## R4 · Mensajes que leen repos con el CLI anterior

El portal responde `missing_config` con "Corre avances push --all", y ese texto lo imprimen tanto la copia
anterior del CLI como la nueva. **Decisión:** texto sin nombre de programa: "El portal todavía no tiene la
configuración de este proyecto. Haz un envío completo con push --all." El código de error no cambia. El
mensaje de versión no soportada ya habla de la ruta `.github/avances.mjs`, que sigue siendo correcta.

## R5 · Licencia y avisos de terceros

- MIT, "Copyright (c) 2026 Mauricio Victoria" (clarify). Campo `"license": "MIT"` en los cuatro
  `package.json`. `"private": true` se queda: impide publicar en npm por accidente.
- `templates/avances.mjs` contiene `yaml` (ISC) y `zod` (MIT). Las dos licencias piden conservar su aviso en
  cada copia, y hoy el bundle lo quita (`legalComments: 'none'`). **Decisión:** `bundle.ts` agrega al final
  del archivo, como comentarios `//`, la licencia de Underway y la de cada paquete incluido. La lista sale
  del `metafile` de esbuild (el registro de qué archivos entraron), no se escribe a mano: si mañana entra
  otra librería, su aviso entra solo, y si no trae `LICENSE`, el bundle falla. La primera línea sigue siendo
  la cabecera con la versión.

## R6 · Qué pasa al renombrar el repo en GitHub

| Pieza | Qué pasa | Fuente |
|---|---|---|
| Enlaces web, issues, PRs, `git clone/fetch/push` con la URL vieja | GitHub redirige al nombre nuevo | [GitHub: Renaming a repository][gh] |
| Redirecciones | Se pierden si se crea otro repo llamado `Avances-Nodo` en la misma cuenta | [GitHub][gh] |
| Remotos locales | Siguen funcionando; GitHub recomienda actualizarlos. Los worktrees de Orca comparten la configuración del clon: basta un comando | [GitHub][gh]; `git worktree list` |
| Workflows `ci` y `avances` | No usan el nombre del repo. El secreto `AVANCES_TOKEN` pertenece al repo. GitHub solo avisa de *actions* publicadas en un repo renombrado, y aquí no hay ninguna | `.github/workflows/`, [GitHub][gh] |
| App Underway | Es de la cuenta, no del repo. El portal identifica los repos por id numérico y toma el nombre nuevo con el siguiente push o con «Actualizar lista» | `webhook.ts:317`, `sync.ts` |
| Workers Builds | **No documentado.** La conexión guarda el id y el nombre del repo (`repo_id`, `repo_name`), así que lo probable es que siga, pero hay que comprobarlo. Si no sigue: desconectar y volver a conectar | [API de Builds][cf-api], [Builds][cf] |
| Nombre del Worker | Debe coincidir con `name` de `wrangler.jsonc` (`avances`) al reconectar; no cambia | [Builds][cf] |
| Carpeta local | No depende del nombre del repo; no hace falta renombrarla | — |

[gh]: https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository
[cf]: https://developers.cloudflare.com/workers/ci-cd/builds/
[cf-api]: https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/

**Decisión:** renombrar después del merge de 010, sin workers ni PRs abiertos, y usar como prueba de
despliegue el merge que marca T010. Los pasos están en `quickstart.md` §3.

## R7 · Agente

**Propuesta:** Sonnet 5.5 · `medium` (Claude Code). Son nueve tareas cortas, la mitad de redacción en español,
y el riesgo está en respetar lo que *no* se toca. Respaldo: Antigravity en razonamiento medio. Revisión
independiente: Sonnet 5.5 · `high` (tabla "Trabajo auxiliar").
