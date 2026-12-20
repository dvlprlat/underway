# Contrato: CLI `avances` (validar, push, --version)

Fuente de verdad: `docs/contexto/especificacion-tecnica.md` §4 y §4.1 (con T40). Los comandos `admin`
llegan en 005.

## Invocación

```
avances --version | -v
avances validar
avances push [--all] [--base <sha>] [--dry-run]
```

En repos de cliente: `node .github/avances.mjs <comando>`. En el portal: `node templates/avances.mjs
<comando>`. En desarrollo: `node packages/cli/src/index.ts <comando>` (Node 24 quita los tipos).

Siempre opera sobre el directorio actual (raíz del repo): lee `./.avances.yml` y `./specs/`.

## Variables de entorno

| Variable | Uso | Por defecto |
|---|---|---|
| `AVANCES_URL` | Base del portal; el envío va a `${AVANCES_URL}/api/ingest` | `https://avances.astel.mx` |
| `AVANCES_TOKEN` | Token de ingesta. Vacío o ausente → `push` solo valida (código 0) | — |
| `GITHUB_EVENT_BEFORE` | Commit anterior del push (§4.1) | — |
| `AVANCES_DEFAULT_BRANCH` | Rama principal (§4.1) | `origin/HEAD`, luego `main` |
| `GITHUB_REF_NAME` | Rama del envío (estándar de Actions) | `git rev-parse --abbrev-ref HEAD` |

## Códigos de salida

| Código | Cuándo |
|---|---|
| 0 | `--version`; `validar` sin errores (con o sin avisos); `push` enviado con éxito; `push` sin cambios; `push` sin token; `--dry-run` |
| 1 | Errores de validación; falta `.avances.yml`; uso incorrecto (comando o flag desconocido); el portal rechaza (`4xx`); el portal no responde tras 2 reintentos (T40); git falla de forma inesperada |

## Salida

- Mensajes para personas en español, por `stderr` (errores y avisos) o `stdout` (resultado).
- `validar` sin errores: `stdout` "Configuración válida: N specs en M etapas." más avisos.
- Errores de validación: una línea por error, con la ruta del campo o la línea del YAML, y al final
  la lista de specs sin entrada: `Faltan en .avances.yml: 002-b, 004-d`.
- `push --dry-run`: el payload como JSON (sangría 2) en `stdout`, y en `stderr` el resumen (base
  elegida y por qué, specs incluidos).
- `push` enviado: "Enviado: N specs (ids), M eventos. Snapshot <id>."
- `push` sin cambios: "Sin cambios en specs/ ni .avances.yml desde <base>. No se envió nada."
- `push` sin token: "AVANCES_TOKEN no está definido: se validó la configuración y no se envió nada."
- `400 missing_config`: el `message` del portal más "Corre: avances push --all (en GitHub: Actions →
  avances → Run workflow con 'all')".

## Reintentos (T40)

Hasta 3 intentos en total: tras error de red, timeout (30 s), `429` o `5xx`, espera 1 s y luego 3 s.
Otros `4xx`: sin reintento. Tras el último fallo: "No se pudo enviar al portal (<causa>). Reejecuta el
workflow para reenviar." y código 1.

## Archivo único `templates/avances.mjs`

- Primera línea exacta: `// avances-cli <versión> · generado desde packages/cli · no editar a mano`.
- Versión = `version` de `packages/cli/package.json` (0.1.0 al cerrar 003).
- Corre con Node ≥ 24 sin `node_modules`.
- Se regenera con `pnpm bundle` (raíz). `pnpm test` falla si no coincide con el código.
