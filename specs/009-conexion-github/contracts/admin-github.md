# Contrato · Sección "Repositorio de GitHub" en `/admin/proyectos/[slug]`

Mismas reglas que el resto de `/admin` (T80 a T84, `docs/handoff/007-admin-web.md`): `load` con
`requireAdmin` en la primera línea, cada action envuelta en `adminAction`, `csr = false`, sin
JavaScript, `Cache-Control: private, no-store`, textos en Paraglide (`apps/portal/messages/es.json`,
prefijo `admin_github_`), accesible AA y usable desde 360 px.

## Datos del `load` (se agregan a los actuales)

```ts
github:
  | null                                   // App sin configurar: la sección no se pinta (FR-008)
  | {
      installUrl: string;                  // https://github.com/apps/<slug>/installations/new
      connection: null | {
        repoFullName: string;
        status: 'active' | 'no_access';
        lastReadAt: Date | null;
        lastReadBranch: string | null;
        lastReadCommit: string | null;     // 7 caracteres
        lastError: null | { code: string; detail: unknown; at: Date };
        needsFullRead: boolean;
      };
      // solo si connection es null
      available: { id: number; fullName: string; account: string; accountType: 'User' | 'Organization' }[];
      activeTokens: number;                // para el aviso de "dos caminos" (T103)
    }
```

La sección se pinta **antes** de "Tokens de ingesta".

`lastError` es `timeout` (con `at` = `read_started_at`) cuando la marca de lectura en curso tiene más
de 45 s, aunque no haya otra lectura que la registre; el `load` no escribe (T120).

La lista de repos muestra, de forma destacada y antes del nombre, la cuenta dueña y su tipo
(«Usuario» u «Organización»), una opción por repo (T124).

## Actions (todas con `adminAction`)

| Action | Campos | Efecto |
|---|---|---|
| `conectarRepo` | `repoId` | `connectRepo` + lectura completa en la misma action (R3). Responde el resultado de la lectura (éxito o error traducido). |
| `releerRepo` | — | Lectura completa. Si la conexión es `no_access`, error `repo_not_available`. |
| `actualizarRepos` | — | `syncInstallations` (R7). |
| `desconectarRepo` | `confirmar` | Primer envío: `ConfirmPanel` (T81). Con `confirmar=si`: borra la conexión. |

## Estados y textos

Los textos son la propuesta para aprobación del dueño. El implementador los copia tal cual a `es.json`
y no inventa otros.

| Clave | Texto |
|---|---|
| `admin_github_title` | Repositorio de GitHub |
| `admin_github_intro` | Conecta el repo del proyecto con la App de GitHub del portal. Desde ese momento, cada push actualiza el avance solo; no hace falta copiar archivos ni guardar tokens en el repo. |
| `admin_github_none` | Este proyecto todavía no tiene un repo conectado. |
| `admin_github_step_install` | 1. En GitHub, instala la App y elige los repos a los que le das acceso. Puede hacerlo cualquier persona con permiso sobre el repo. |
| `admin_github_install_link` | Instalar la App en GitHub |
| `admin_github_step_pick` | 2. Aquí, elige el repo de la lista y conéctalo. El portal lee el avance de la rama principal en ese momento. |
| `admin_github_pick_label` | Repo |
| `admin_github_pick_help` | Solo aparecen los repos a los que la App tiene acceso y que no están conectados a otro proyecto. Revisa la cuenta antes de elegir. |
| `admin_github_account_user` | Usuario |
| `admin_github_account_org` | Organización |
| `admin_github_connect` | Conectar |
| `admin_github_empty` | La App todavía no tiene acceso a ningún repo libre. Instálala en GitHub y luego pulsa «Actualizar lista». |
| `admin_github_refresh` | Actualizar lista |
| `admin_github_refreshed` | Lista actualizada: {count} repos disponibles. |
| `admin_github_connected` | Conectado a {repo}. |
| `admin_github_last_read` | Última lectura: {date} · rama {branch} · commit {commit} |
| `admin_github_never_read` | Todavía no hay una lectura correcta. |
| `admin_github_reread` | Volver a leer todo |
| `admin_github_reread_help` | Lee otra vez la rama principal completa. Úsalo después de corregir un error en el repo. |
| `admin_github_read_ok` | Lectura correcta: {count} specs actualizados. |
| `admin_github_disconnect` | Desconectar |
| `admin_github_confirm_disconnect_title` | ¿Desconectar {repo} de {project}? |
| `admin_github_confirm_disconnect_consequence` | Los pushes de ese repo dejarán de actualizar el avance. Lo que ya se guardó se conserva y el cliente lo sigue viendo. Puedes volver a conectarlo cuando quieras. |
| `admin_github_confirm_disconnect_yes` | Sí, desconectar |
| `admin_github_disconnected` | Repo desconectado. El avance guardado se conserva. |
| `admin_github_no_access` | Sin acceso: la App ya no puede leer {repo}. Pasa si en GitHub se desinstaló la App o se le quitó este repo. Cuando se devuelva el acceso, la conexión se reactiva sola y el portal vuelve a leer todo con el siguiente push o con «Volver a leer todo». |
| `admin_github_error_owner_changed` | El repo ahora pertenece a otra cuenta de GitHub, así que la conexión no se reactiva sola. Si el cambio es correcto, desconéctalo y vuelve a conectarlo. |
| `admin_github_two_paths` | Este proyecto recibe avance por dos caminos: la App de GitHub y {count} token(s) de ingesta vigente(s). Si el repo ya no usa el workflow, revoca el token en «Tokens de ingesta». |
| `admin_github_error_title` | La última lectura falló ({date}) |
| `admin_github_error_keep` | El avance guardado antes no cambió. Corrige el problema en el repo y haz push, o pulsa «Volver a leer todo». |
| `admin_github_error_config_missing` | El repo no tiene el archivo .avances.yml en la raíz. |
| `admin_github_error_config_invalid` | El archivo .avances.yml no es válido: |
| `admin_github_error_coverage_missing` | Estas carpetas de specs/ no tienen entrada en .avances.yml (nada se queda fuera, así que no se guardó nada): |
| `admin_github_error_project_mismatch` | El campo proyecto de .avances.yml no es {slug}, el identificador de este proyecto. |
| `admin_github_error_unknown_spec` | El avance trae specs que no están en .avances.yml: |
| `admin_github_error_limits_exceeded` | El repo pasa los límites del portal (500 specs, 10 000 tareas por spec): |
| `admin_github_error_limits_background` | El repo tiene más de 150 specs y la lectura completa no cabe en el aviso de GitHub. Pulsa «Volver a leer todo». |
| `admin_github_error_tree_truncated` | La carpeta specs/ es demasiado grande para leerla. |
| `admin_github_error_file_too_large` | Un archivo pasa de 1 MB: |
| `admin_github_error_unsupported_entry` | Estas entradas del repo son enlaces simbólicos o submódulos y la App no puede leerlas: |
| `admin_github_error_no_access` | La App no tiene acceso al repo. |
| `admin_github_error_github_unavailable` | GitHub no respondió. Se reintentará con el siguiente push. |
| `admin_github_error_github_rate_limited` | GitHub limitó las peticiones por un rato. Se reintentará con el siguiente push. |
| `admin_github_error_app_misconfigured` | La App de GitHub no está bien configurada en el portal (llave o identificador). Revisa la guía de instalación. |
| `admin_github_error_timeout` | La lectura no terminó a tiempo. |
| `admin_github_error_internal_error` | Error inesperado del portal. |
| `admin_error_repo_not_available` | Ese repo ya no está disponible para la App. Pulsa «Actualizar lista». |
| `admin_error_repo_already_connected` | Ese repo ya está conectado a otro proyecto. |
| `admin_error_project_already_connected` | Este proyecto ya tiene un repo conectado. Desconéctalo primero. |
| `admin_error_github_not_configured` | La App de GitHub no está configurada en este portal. |

`limits_exceeded` usa `admin_github_error_limits_background` cuando el detalle es el tope de segundo
plano (T125). Con `owner_changed`, la sección muestra ese error en lugar de `admin_github_no_access`.

Plurales de `{count}` con la sintaxis de Paraglide, como `otherActive` en 007.

## Guía "Conectar el repo" (008, `RepoGuide`)

Con la App configurada, la guía muestra primero "Con la App de GitHub (recomendado)" con los pasos
`admin_github_step_install` y `admin_github_step_pick`, más la línea de `.avances.yml`
(`admin_guide_step_config`, `admin_guide_config_line`). Después, plegado, "Con token (alternativa)",
con los pasos actuales sin cambios. Sin la App configurada, la guía queda exactamente como hoy.

| Clave nueva | Texto |
|---|---|
| `admin_guide_method_app` | Con la App de GitHub (recomendado) |
| `admin_guide_method_token` | Con token y workflow (alternativa) |
| `admin_guide_app_files` | En el repo solo hace falta .avances.yml en la raíz y la carpeta specs/ de Spec Kit. |

## Pruebas obligatorias

- `boundary.test.ts` sigue recorriendo `Object.keys(actions)`: las cuatro actions nuevas quedan
  cubiertas (viewer → 404 sin escribir; sin sesión → 303).
- `page.server.test.ts`: `github` es `null` sin configuración; con conexión, sin `available`; aviso de
  dos caminos solo con tokens vigentes.
- La lectura al conectar se prueba en integración con el falso de GitHub (R14), no en el navegador.
- E2E (`admin.e2e.ts`): con configuración de App de prueba en `.dev.vars.e2e`, no en `.dev.vars` (llave generada, sin red) y
  datos sembrados en D1 (instalación, repos y una conexión con error), la sección aparece con el
  error traducido y desconectar pide confirmación. Lighthouse de accesibilidad ≥ 95 en
  `/admin/proyectos/demo` con la sección visible.
