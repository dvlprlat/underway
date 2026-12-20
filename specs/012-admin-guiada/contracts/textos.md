# Contrato: textos

En `messages/es.json`, prefijo `admin_`. Sin "¿" ni guion largo, sin género para las personas. Los textos de las pantallas son
los de las maquetas; aquí va lo que no se ve en ellas. Los de los avisos están en [avisos.md](avisos.md).

## Errores del alta y de la dirección

| Código | Texto |
|---|---|
| (resumen) | No se creó nada todavía. Corrige lo marcado y vuelve a intentarlo. |
| `client_not_found` | Ese cliente ya no existe. Elige otro o crea uno nuevo. |
| `client_name_exists` | Ya tienes un cliente llamado {name}. Elígelo en «Uno que ya tengo». |
| `project_name_exists` | {client} ya tiene un proyecto llamado {name}. + enlace "Abrir ese proyecto" |
| `slug_unusable`, del nombre | De este nombre no sale una dirección. Escríbela con letras sin acento, números y guiones, por ejemplo tienda-en-linea. |
| `slug_unusable`, a mano | Usa solo minúsculas sin acento, números y guiones. Puedes usar {suggestion}. |
| `project_exists` | Esa dirección ya está ocupada. Puedes usar {suggestion}. |
| `slug_locked` | La dirección ya no se puede cambiar: el repo o alguna persona ya la usa. |
| (sin repo elegido) | Elige un repo. |

## Personas

| Caso | Texto |
|---|---|
| Invitación enviada | Enviamos la invitación a {email}. |
| Guardada, correo falló | {email} ya tiene acceso, pero no pudimos enviar el correo. Pídele que entre en {origin}/login. |
| Ya tenía acceso | {email} ya tenía acceso; no enviamos otro correo. |
| Reenvío | Enviamos otra vez la invitación a {email}. |
| Reenvío falló | No pudimos enviar el correo. Vuelve a intentarlo en un momento. |
| `member_already_entered` | {email} ya entró; no hace falta otra invitación. |
| Límite por persona | Ya le enviamos otra invitación hace poco. Podrás repetirla a las {time}. |
| Límite por administrador | Llegaste a 30 invitaciones en una hora. Podrás enviar más a las {time}. |

## Confirmaciones

| Acción | Título | Consecuencia | Botón |
|---|---|---|---|
| Quitar | Quitar a {email} | Dejará de ver {project} desde su siguiente visita. Su cuenta no se borra y puedes volver a invitar a esta persona. | Sí, quitar |
| Revocar | Revocar la llave {prefix}… | El repo que la use ya no podrá enviar avance. Si es la única vigente, además: "Es la única vigente: los envíos fallarán hasta que guardes otra en el repo." | Sí, revocar |
| Desconectar | Desconectar {repo} | Dejará de llegar avance nuevo. Tu cliente sigue viendo lo que ya se guardó. | Sí, desconectar |
| Borrar avance | Borrar el avance de {title} | Tu cliente verá esta parte como «Por iniciar» hasta que el repo la vuelva a enviar. No toca el repo. | Sí, borrar |

## Errores de lectura: qué hacer

Conservan su código y su lista. El texto termina en una acción:

| Código | Texto |
|---|---|
| `config_missing` | Falta el archivo `.avances.yml` en la raíz del repo. Créalo con esta línea y tus etapas: + línea y ejemplo |
| `config_invalid` | El archivo `.avances.yml` tiene errores. Corrígelos y sube el cambio: |
| `coverage_missing` | Estas carpetas de `specs/` no están en `.avances.yml`. Agrégalas a una etapa y sube el cambio: |
| `project_mismatch` | `.avances.yml` dice otro proyecto. Cambia la línea para que quede así: + línea |
| `unknown_spec` | El avance trae partes que no están en `.avances.yml`. Agrégalas y sube el cambio: |
| `no_access` | La App ya no tiene permiso para leer el repo. Devuélvele el acceso en GitHub y la conexión vuelve sola. |
| `owner_changed` | El repo cambió de cuenta en GitHub. Si es correcto, desconéctalo y vuelve a conectarlo. |
| `github_unavailable`, `github_rate_limited`, `timeout`, `internal_error` | GitHub no respondió a tiempo. / GitHub pidió esperar un rato. / La lectura no terminó. / Falló el portal. Cada uno + "Se intentará con tu siguiente cambio, o pulsa «Volver a leer»." |
| los demás | Texto actual, sin cambios |

Encabezado en Repositorio: "La última lectura falló ({when}).". Sin acceso sin fecha propia (se perdió sin una lectura que lo
anotara): "La última lectura falló.", sin fecha.

Cierre común: "Mientras tanto, tu cliente sigue viendo el avance anterior." Solo si hay avance.

Ejemplo de `.avances.yml` (una prueba comprueba que es válido):

```yaml
proyecto: {slug}
etapas:
  - nombre: Primera etapa
    specs:
      - id: 001-nombre-de-la-carpeta
        titulo: Lo que leerá tu cliente
```

## Llaves

Intro: "El repo manda su avance con una llave (token) guardada en GitHub. Úsala si no puedes instalar la App." Nota: "Si un
envío falla, el error se ve en GitHub, en la pestaña Actions del repo; aquí no aparece." Cambiarla sin cortar envíos: "Genera
otra, guárdala en GitHub y después revoca la anterior." Llave revocada (inventario fila 21, prevalece sobre la maqueta):
"Revocada el {date}. Creada: {created}. {lastUsed}."

## Ajustes

Línea por parte en "Borrar el avance guardado de una parte" (inventario fila 24, prevalece sobre la maqueta):
"{specId}, {status}, rama {branch}, {tasks}, {when}" (sin "rama" cuando no aplica).

## Administradores

Plegable "Agregar o quitar a alguien", como en `maquetas/admin-administradores.html`: "Por seguridad se hace desde la
terminal, en el repo del portal y con la llave maestra en `AVANCES_ADMIN_TOKEN`:", el comando `node templates/avances.mjs
admin usuario admin --email <correo>` y, aparte, "Agrega `--quitar` para quitar el permiso."

## Clientes

Línea discreta bajo cada cliente (inventario fila 1, prevalece sobre la maqueta): "Identificador: {slug} · Alta: {date}".

## Contexto accesible en botones repetidos (`sr-only`)

- Personas (`Volver a invitar`, `Quitar`): "a {email}"
- Llaves (`Revocar`): "llave {prefix}…"
- Ajustes (`Borrar avance`): "de {title}"
- Clientes (`Cambiar nombre`): "de {name}"

## Ayudas de 008

| Claves | Qué pasa |
|---|---|
| `admin_admins_cli_*` (3) | Se quedan, en "Agregar o quitar a alguien" |
| `admin_help_name`, `admin_help_invite_email` | Se acortan a una frase |
| `admin_help_client_slug` | Se acorta, solo al elegir el identificador en Clientes: "Lo usa la terminal en --cliente. No se puede cambiar." |
| `admin_help_project_slug` | La reemplaza la frase de la maqueta |
| `admin_howto_project_*` (4) | Se quitan; lo necesario va junto a "Marcar como terminado" |
| `admin_howto_members_*` (5) | Se quitan |
| `admin_howto_tokens_*` (6) | Se quitan; queda la intro de arriba |
| `admin_howto_specs_*` (4) | Se quitan; una frase en Ajustes |
| `admin_guide_step_*`, `admin_guide_file_*`, `admin_guide_config_line`, `admin_guide_more` | Se quedan, en "Pasos para preparar el repo" |
| `admin_guide_summary`, `_intro`, `_method_*`, `_app_files`, `_step_check` | Se quitan |

Al final no queda en `es.json` ninguna clave `admin_*` sin uso (una prueba lo comprueba). Las `admin_error_*` de `/api/admin`
no cambian de texto: las muestra el CLI. Donde la página necesita otras palabras, usa una clave propia.
