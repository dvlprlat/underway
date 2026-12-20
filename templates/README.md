# Plantillas para los repos de cliente

Cómo un repo de cliente (que usa Spec Kit) reporta su avance al portal `https://avances.astel.mx`. Hay
dos caminos: **la App de GitHub** (recomendado: no se copia nada ni se guardan tokens en el repo) y, como
alternativa, **el workflow con token de ingesta**, que sigue funcionando igual.

## Conectar con la App de GitHub (camino principal)

Lo que necesita el repo: solo **`.avances.yml` en la raíz** (copia `avances.yml` de aquí y ajústalo) y la
carpeta **`specs/`** de Spec Kit, con una entrada en `.avances.yml` por cada carpeta de `specs/`. No hace
falta el workflow, el CLI ni el secreto `AVANCES_TOKEN`.

1. **Instala la App** del portal en tu cuenta u organización de GitHub (el administrador del portal te da
   el enlace; es `https://github.com/apps/<nombre-de-la-app>/installations/new`). Elige "Only select
   repositories" y marca los repos del proyecto. Puede hacerlo cualquier persona con permiso de
   administrar el repo.
   - La App **solo lee**: permisos *Contents* y *Metadata* de lectura. El portal solo baja
     `.avances.yml` y los `specs/*/tasks.md`, y de los specs técnicos o con `detalle: false` no guarda el
     texto de las tareas.
   - Puedes quitarle el acceso cuando quieras desde GitHub (Settings → Applications); el avance ya
     guardado se conserva.
2. **Avisa al administrador del portal**, que en `/admin` asigna tu repo al proyecto («Actualizar
   lista» → «Conectar»). En ese momento el portal lee la rama principal completa.
3. Desde ahí, **cada push actualiza el avance solo**, en cualquier rama, con la misma lógica que el
   workflow: solo los specs que cambiaron, y el avance de una rama no se pierde al volver a `main`.

Si algo falla (por ejemplo, `.avances.yml` inválido o una carpeta de `specs/` sin entrada), el error
aparece en `/admin` en español, el avance guardado antes no cambia y basta con corregir y hacer push.

Para registrar la App en una instancia propia del portal: `docs/guias/github-app.md`.

## Alternativa: workflow con token de ingesta

Lo que un repo copia para reportar su avance con el workflow. No hay que instalar nada: el CLI se llama
`underway`, va entero en `avances.mjs` y corre con Node 24. Al final del archivo están los avisos de
licencia de Underway y de las librerías que incluye: no los quites.

Si un repo usa la App y además tiene el workflow con un token vigente, el avance llega por los dos
caminos; `/admin` lo avisa.

| Archivo de aquí | Dónde va en el repo del cliente | Para qué sirve |
|---|---|---|
| `avances.mjs` | `.github/avances.mjs` | El CLI `underway` completo en un archivo (generado desde `packages/cli`, no se edita a mano). |
| `github-workflow.yml` | `.github/workflows/avances.yml` | Corre `node .github/avances.mjs push` en cada push a cualquier rama, y a mano con la opción `all`. |
| `avances.yml` | `.avances.yml` (en la raíz) | Ejemplo comentado: proyecto, etapas, specs y pendientes del cliente. |

## Adoptarlo en un repo nuevo

1. Copia los tres archivos a las rutas de la tabla.
2. Ajusta `.avances.yml`: el `proyecto` que te dio quien dio de alta el proyecto en el portal, tus
   etapas y **una entrada por cada carpeta de `specs/`**. Si falta alguna, el CLI falla y el workflow
   queda en rojo: es a propósito, para que nada se quede fuera.
3. Comprueba en local (Node 24):

   ```sh
   node .github/avances.mjs validar              # Configuración válida: N specs en M etapas.
   node .github/avances.mjs push --all --dry-run # muestra lo que se enviaría, sin enviarlo
   ```

4. Haz commit y push. Sin el secreto `AVANCES_TOKEN`, el workflow solo valida y queda en verde: el repo
   puede empezar así aunque el proyecto todavía no esté dado de alta en el portal.

## Conectar con el portal

**Si tu portal no es el de Astel, pon su dirección.** En el `env` del paso `run` del workflow, cambia
`AVANCES_URL` por la de tu instancia; sin ella, el envío va a `https://avances.astel.mx`:

```yaml
        env:
          AVANCES_TOKEN: ${{ secrets.AVANCES_TOKEN }}
          AVANCES_URL: https://tu-portal.example.com
```

1. Pide el token de ingesta del proyecto (lo emite el administrador del portal; empieza con `avn_` y
   se muestra una sola vez).
2. En GitHub: **Settings → Secrets and variables → Actions → New repository secret**, nombre
   `AVANCES_TOKEN`, valor el token.
3. **La primera vez, carga todo con `--all`**: en **Actions → avances → Run workflow**, marca `all` y
   ejecútalo. Esto envía la configuración y todos los specs de la rama.

   Hace falta porque cada push solo envía lo que cambió desde el push anterior. El primer push a `main`
   de un repo nuevo compara `main` consigo mismo y no envía nada; y si el portal no tiene todavía la
   configuración del proyecto, un push normal falla con `missing_config` y te sugiere este mismo paso.

Desde ahí, cada push envía solo los specs cuyas carpetas cambiaron (y `.avances.yml` si cambió). Un
spec que avanza en su rama no se pisa con la copia vieja de `main`: `main` solo lo envía cuando su
carpeta cambia ahí, es decir, al hacer merge.

## Qué se envía

- Por spec: qué archivos tiene (`spec.md`, `plan.md`, `tasks.md`), el total de tareas y las hechas, y
  el texto limpio de cada tarea (sin ids, marcas ni rutas de archivos; recortado a 500 caracteres).
- Los specs con `tecnico: true` o `detalle: false` envían solo el conteo: el texto de sus tareas no
  sale del repo.
- Si el portal no responde, el CLI reintenta dos veces y, si sigue fallando, el workflow queda en rojo:
  reejecútalo para reenviar.

## Actualizar el CLI

Cuando el portal publique una versión nueva, vuelve a copiar `templates/avances.mjs` sobre
`.github/avances.mjs`. La primera línea del archivo dice su versión, y
`node .github/avances.mjs --version` imprime la misma. Si el portal responde "Versión de envío no
soportada", es que hace falta esta actualización.

## Para quien mantiene el portal

`avances.mjs` se regenera con `pnpm bundle` desde la raíz del monorepo; `pnpm test` falla si quedó
viejo respecto de `packages/cli` o `packages/core`. El propio portal usa este mismo archivo en
`.github/workflows/avances.yml` para reportar su avance.
