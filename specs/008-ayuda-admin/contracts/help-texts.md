# Contrato · Textos de ayuda de `/admin` (spec 008)

Textos exactos que el dueño aprueba con este plan. Van en `apps/portal/messages/es.json`, en un bloque
nuevo justo después de las claves `admin_*` de 007 (antes de las que no son de administración). El
implementador **no** cambia su redacción; si un texto no cabe o choca con una regla, lo pregunta al
orquestador.

Convenciones:

- `{origin}` = `page.url.origin` (dirección del portal donde se está trabajando; en producción
  `https://avances.astel.mx`). `{slug}` y `{project}` = identificador y nombre del proyecto.
- Comillas «» para nombres que el admin verá tal cual en otra pantalla (botones de GitHub, líneas del
  archivo). Los nombres técnicos van como texto normal dentro de la frase (Paraglide no tiene marcas de
  formato en esta configuración, research R1); lo que se copia tal cual va en su propio `<code>`, con
  su propio mensaje.
- Ningún texto contiene datos de otra persona ni del proyecto salvo `{slug}`, `{project}` y `{origin}`.

## 1. Ayudas de campo (siempre visibles, T90)

Se pintan con `FieldHelp` debajo de la etiqueta y del campo, antes del error (`FieldError`). El campo
lleva `aria-describedby="<id-ayuda>"` y, si hay error, `"<id-ayuda> <id-error>"` (FR-011).

| Clave | Texto | Dónde (id de la ayuda) |
|---|---|---|
| `admin_help_client_slug` | `Nombre técnico del cliente: solo agrupa sus proyectos y se usa en la opción --cliente del CLI; tus clientes no lo ven. No se puede cambiar después. Minúsculas, números y guiones simples, hasta 64 caracteres. Ejemplo: acme.` | `/admin`, Nuevo cliente → Identificador (`new-client-slug-help`) |
| `admin_help_project_slug` | `Nombre técnico del proyecto: va en su enlace ({origin}/p/tienda-acme) y en la línea «proyecto:» del archivo .avances.yml de su repo. No se puede cambiar después; el nombre sí. Minúsculas, números y guiones simples, hasta 64 caracteres. Ejemplo: tienda-acme.` | `/admin`, Nuevo proyecto → Identificador (`new-project-slug-help`) |
| `admin_help_name` | `Es lo que ven tus clientes en el portal y en el correo de invitación. Puedes cambiarlo cuando quieras.` | `/admin`: Nuevo cliente → Nombre (`new-client-name-help`), Nuevo proyecto → Nombre (`new-project-name-help`), Cambiar nombre de cada cliente (`rename-client-<slug>-help`). `/admin/proyectos/[slug]`: Cambiar nombre (`project-rename-name-help`) |
| `admin_help_invite_email` | `Le llega un aviso por correo. Entra con su correo y un código de 6 dígitos, sin contraseña, y solo ve este proyecto.` | `/admin/proyectos/[slug]`, Invitar → Correo (`invite-email-help`) |

## 2. Bloques plegables por sección (cerrados por defecto, T90)

Se pintan con `HowItWorks` (`<details>` + `<summary>`), al final del encabezado de cada sección, antes
de los mensajes de resultado. Cada `<summary>` tiene su pregunta propia (research R5). Cada línea es un
`<p>` (o un `<li>` donde se indica).

### 2.1 Sección "Proyecto" de `/admin/proyectos/[slug]`

- `admin_howto_project_summary`: `¿Qué ve el cliente según el estado?`
- `admin_howto_project_active`: `Activo: el cliente ve el avance del proyecto como siempre.`
- `admin_howto_project_finished`: `Terminado: el cliente ve «Terminado» y la fecha de cierre junto al nombre del proyecto. El avance se sigue recibiendo y mostrando.`
- `admin_howto_project_repo`: `El repo también puede cambiar el estado con la línea «estado:» de su .avances.yml (activo o terminado). Vale el último cambio, venga de aquí o del repo. Reabrir quita la fecha de cierre.`

### 2.2 Sección "Miembros"

- `admin_howto_members_summary`: `¿Cómo funciona el acceso?`
- `admin_howto_members_invite`: `Al invitar a alguien, le llega un correo de aviso. Entra en {origin}/login con su correo y un código de 6 dígitos que recibe en ese momento; no usa contraseña.`
- `admin_howto_members_closed`: `Solo entran correos invitados, y cada persona ve únicamente los proyectos a los que la invitaste. Para darle otro proyecto, invítala también ahí. Los administradores ven todos los proyectos sin invitación.`
- `admin_howto_members_status`: `«ya entró» quiere decir que usó un código al menos una vez; «todavía no entra», que aún no lo hace.`
- `admin_howto_members_remove`: `Quitar a alguien le cierra este proyecto desde su siguiente visita. Su cuenta no se borra y puedes volver a invitarla.`

### 2.3 Sección "Tokens de ingesta"

- `admin_howto_tokens_summary`: `¿Qué es un token y dónde se guarda?`
- `admin_howto_tokens_what`: `El token es la llave con la que el repo del proyecto envía su avance al portal. Sin un token vigente guardado en el repo, el avance no llega.`
- `admin_howto_tokens_where`: `Se guarda en GitHub, no en Cloudflare: en el repo del proyecto, Settings → Secrets and variables → Actions → New repository secret, con el nombre AVANCES_TOKEN.`
- `admin_howto_tokens_once`: `Se muestra una sola vez, al generarlo. Si lo pierdes, genera otro.`
- `admin_howto_tokens_rotate`: `Para cambiarlo sin cortar envíos: genera uno nuevo, reemplaza el valor de AVANCES_TOKEN en GitHub y después revoca el viejo. Generar uno nuevo no revoca los anteriores.`
- `admin_howto_tokens_revoke`: `Revocar el token que usa el repo detiene el avance hasta que guardes uno nuevo. Si un token se filtró, revócalo primero y luego genera otro.`

### 2.4 Sección "Specs con avance guardado"

- `admin_howto_specs_summary`: `¿Cuándo reiniciar un spec?`
- `admin_howto_specs_what`: `Aquí aparece cada spec del que el portal ya guardó avance, con la rama de la que llegó.`
- `admin_howto_specs_when`: `Reinícialo cuando su rama se borró sin hacer merge: el portal conserva el último avance que recibió de esa rama y el cliente lo seguiría viendo.`
- `admin_howto_specs_after`: `Reiniciar borra solo ese avance guardado y no toca el repo. Mientras tanto el cliente ve el spec como «Por iniciar»; vuelve con el siguiente envío del repo que lo incluya.`

## 3. Guía "Conectar el repo" (`RepoGuide`, T92)

En `/admin/proyectos/[slug]`, justo después del encabezado del proyecto (antes de la sección
"Proyecto"). `<details>` abierto si `data.specs.length === 0` (research R3), cerrado si no. Los pasos
van en una lista ordenada `<ol>`; los bloques `<code>` usan `wrap-anywhere` o `overflow-x-auto` dentro
de su caja para no desbordar en 360 px.

- `admin_guide_summary`: `Conectar el repo del proyecto`
- `admin_guide_intro`: `Pasos para que el repo de {project} envíe su avance al portal. Se hacen una sola vez.`
- Paso 1 · `admin_guide_step_files`: `Copia los tres archivos de la carpeta templates/ del repo del portal a estas rutas del repo del proyecto:`
  - `<code>` (un renglón cada uno, en una lista sin viñetas):
    - `admin_guide_file_cli`: `templates/avances.mjs → .github/avances.mjs`
    - `admin_guide_file_workflow`: `templates/github-workflow.yml → .github/workflows/avances.yml`
    - `admin_guide_file_config`: `templates/avances.yml → .avances.yml`
- Paso 2 · `admin_guide_step_config`: `En .avances.yml escribe esta línea y agrega una entrada por cada carpeta de specs/. Si falta alguna, el envío falla a propósito, para que nada se quede fuera.`
  - `<code>` · `admin_guide_config_line`: `proyecto: {slug}`
- Paso 3 · `admin_guide_step_token`: `Genera un token en la sección «Tokens de ingesta» de esta página y guárdalo en GitHub como secreto AVANCES_TOKEN (Settings → Secrets and variables → Actions → New repository secret).`
- Paso 4 · `admin_guide_step_first_push`: `Haz el primer envío completo: en GitHub, Actions → avances → Run workflow, marca «all» y ejecútalo. Desde ahí, cada push envía solo lo que cambió.`
- Paso 5 · `admin_guide_step_check`: `Revisa el resultado con «Ver como cliente».`
- `admin_guide_more`: `Más detalle en templates/README.md del repo del portal.`

## 4. Sección "Administradores" de `/admin` (FR-010)

Sigue de solo lectura (T82), sin plegable: el texto actual ya es corto.

- `admin_admins_cli_note` (existe, sin cambios): `Por seguridad, los permisos de administrador solo se cambian desde la terminal con la llave maestra:`
- `admin_admins_cli_command` (nueva; reemplaza el comando escrito en `+page.svelte`): `node templates/avances.mjs admin usuario admin --email <correo> [--quitar]`
- `admin_admins_cli_help` (nueva, debajo del comando): `Córrelo desde el repo del portal, con la llave maestra en la variable AVANCES_ADMIN_TOKEN. Agrega --quitar para quitar el permiso. Un administrador ve todos los proyectos y entra a esta página.`

## 5. Lo que no cambia

- Textos `admin_*` existentes de 007 (salvo mover el comando a `admin_admins_cli_command`), pantallas
  de confirmación (`ConfirmPanel`) y del token recién generado (`TokenReveal`): ya explican su
  consecuencia (edge case del spec).
- `load`, actions, servicios, rutas, base de datos, CLI y `/p/[slug]` (FR-013, FR-015).
