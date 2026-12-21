# Underway

> Read in English: [README.md](README.md)

[![CI](https://github.com/dvlprlat/underway/actions/workflows/ci.yml/badge.svg)](https://github.com/dvlprlat/underway/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
[![Node 24](https://img.shields.io/badge/node-24-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)

Portal donde tus clientes ven el avance real de su proyecto, a partir de los specs de
[GitHub Spec Kit](https://github.com/github/spec-kit).

> **Nota sobre el idioma:** el portal (lo que ven los clientes, los correos y `/admin`) está en español por
> defecto y se puede pasar a inglés de EE. UU. por instancia con `PORTAL_LANG` (ver
> [Idioma del portal](#idioma-del-portal)). La documentación interna (`docs/`, `specs/`, `AGENTS.md`) y los
> commits están en español. Este README, CONTRIBUTING y SECURITY existen en español e inglés.

## Sobre este repo

Underway se desarrolla en un repo privado, el de la instancia de Astel (`avances.astel.mx`), y aquí se
publica cada versión como una copia de su rama `main`. Por eso este repo no trae el historial de commits
del desarrollo: cada versión llega como un solo commit.

Se aceptan **issues** (errores, dudas, ideas) y **pull requests**, en español o en inglés. Un pull request aceptado no se fusiona
con el botón de GitHub: quien mantiene el proyecto lo aplica en el repo privado, con tu autoría, y llega aquí en la
siguiente versión. Antes de escribir código, lee [CONTRIBUTING.es.md](CONTRIBUTING.es.md); para reportar una
vulnerabilidad, [SECURITY.es.md](SECURITY.es.md) (no abras un issue público).

## Para quién

Para desarrolladores y estudios que trabajan con Spec Kit y tienen clientes no técnicos. Cada quien
monta su propia instancia: este repo no es un servicio compartido.

## Cómo funciona

El cliente entra con un código de un solo uso que le llega por correo y ve su proyecto como
**etapas → specs → porcentaje y conteo de tareas**. Es de solo lectura y solo pueden entrar los correos
invitados. El avance sale de los repos del proyecto en cada push, por uno de dos caminos:

- **App de GitHub** (recomendado): el portal lee los repos conectados. En ellos no se copia ni el
  CLI ni un workflow.
- **Workflow con token**: el repo copia el CLI `underway` (un solo archivo) y envía su avance.

Reglas que el portal respeta:

- El porcentaje se calcula sobre el total de tareas y **puede bajar** cuando crece el alcance.
- Ningún spec se esconde: los técnicos aparecen con título, conteo y la etiqueta "Técnico".
- El texto de las tareas de un spec `tecnico: true` o `detalle: false` no se guarda. Con token, ni
  siquiera sale del repo.
- Cada cliente ve solo sus proyectos, y el portal pide a los buscadores que no lo indexen.

Con cualquiera de los dos, cada repo agrega un archivo `.avances.yml`; hay un [ejemplo comentado](templates/avances.yml).

## Qué ve cada persona

- **El cliente** entra en `/login` con su correo y recibe un código de 6 dígitos. Ve un reporte del
  proyecto con el porcentaje y la barra de avance arriba, y tres pestañas: **Resumen**, **Etapas** (con
  sus specs y el conteo de tareas) e **Historial** por semana. También puede imprimirlo completo.
- **Quien administra la instancia** entra en `/admin` y da de alta clientes, proyectos e invitados, y
  conecta cada proyecto con su repo. Las altas también se pueden hacer desde la terminal con
  `underway admin`.

Para verlo sin montar nada, sigue la sección siguiente: el _seed_ local deja un proyecto de ejemplo.

## Probarlo en local

Requisitos: Node 24 y pnpm (la versión está en `package.json`). No necesitas cuenta de Cloudflare.

```sh
pnpm install
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # llena BETTER_AUTH_SECRET y ADMIN_TOKEN
pnpm db:migrate:local
pnpm db:seed:local    # admin@example.com, cliente@example.com y un proyecto de ejemplo
pnpm dev              # http://localhost:5173
```

Cada secreto se genera con `openssl rand -base64 32`. En local los correos no se envían: el código de
acceso queda escrito en `apps/portal/.wrangler/tmp/email/`.

Antes de proponer un cambio: `pnpm check`, `pnpm test` y `pnpm lint` (más pruebas y detalles en [CONTRIBUTING.es.md](CONTRIBUTING.es.md)).

## Montar tu instancia

Necesitas:

- Cloudflare con el plan **Workers Paid**.
- Un dominio en Cloudflare con **Email Sending** activado, para mandar los códigos de acceso.
- Tu propia copia de este repo en GitHub y una base D1 nueva (`wrangler d1 create`).

Primero cambia los valores de Astel, que es la instancia para la que está configurado el repo:

| Dónde | Qué |
|---|---|
| [`apps/portal/wrangler.jsonc`](apps/portal/wrangler.jsonc) | `name`, `database_name` y `database_id`, `PUBLIC_ORIGIN`, `MAIL_FROM` y `routes`; `GITHUB_APP_CLIENT_ID` y `GITHUB_APP_SLUG` (vacíos si no usas la App). Después: `pnpm --filter @avances/portal gen` |
| [`apps/portal/vite.config.ts`](apps/portal/vite.config.ts) | `PUBLIC_ORIGIN`, igual al anterior |
| Secretos `BRAND_*` del Worker | Nombre, logo e ícono de tu marca (ver [Marca](#marca) abajo) |
| Valor `PORTAL_LANG` del Worker (opcional) | Idioma del portal: `en` para inglés; sin él, español (ver [Idioma del portal](#idioma-del-portal) abajo) |
| [`apps/portal/src/lib/format.ts`](apps/portal/src/lib/format.ts) y [`calendar.ts`](apps/portal/src/lib/calendar.ts) | Zona horaria de las fechas y del cierre del día de los correos de avance (ajusta también `triggers.crons` en `wrangler.jsonc`) |
| [`packages/cli/src/admin/format.ts`](packages/cli/src/admin/format.ts) | Zona horaria de las fechas de `underway admin`. Después: `pnpm bundle` |
| [`.avances.yml`](.avances.yml) | `proyecto` y etapas de este mismo repo |
| Repos que reportan con token | `AVANCES_URL` en el `env` de su workflow |
| Tu terminal, al usar `underway admin` | `AVANCES_URL` (paso 3 de abajo) |

> **No olvides `AVANCES_URL`.** Sin ella, `underway push` envía a `https://avances.astel.mx`. Ese portal
> rechaza tu token y no guarda nada, pero los títulos y tareas de tu proyecto ya habrán viajado hasta él.
> `underway admin` no tiene dirección por defecto: sin `AVANCES_URL` se detiene sin enviar nada, y solo
> acepta `https` (`http` únicamente en `localhost`, `127.0.0.1` o `[::1]`), para que tu llave de
> administración no viaje en claro ni a otro portal.

Después:

1. **Secretos:** carga `BETTER_AUTH_SECRET` y `ADMIN_TOKEN` en el Worker (panel de Cloudflare o
   `wrangler secret put`). Nunca van en el repo.
2. **Despliegue:** conecta el repo con Workers Builds, rama `main`, build `pnpm run build` y deploy
   `pnpm run ci:deploy` (aplica las migraciones y despliega). El token de API necesita el permiso
   D1 · Edit. Desactiva los builds de otras ramas: usarían la base de producción.
3. **Primer administrador:** con el `ADMIN_TOKEN` a mano, desde la raíz del repo:

   ```sh
   export AVANCES_URL=https://tu-portal.example.com
   read -rs AVANCES_ADMIN_TOKEN && export AVANCES_ADMIN_TOKEN   # pega la llave; no se ve
   node templates/avances.mjs admin usuario admin --email tu-correo@example.com
   ```

4. Entra en `/login` con ese correo. Desde `/admin` das de alta clientes, proyectos e invitados.

## Idioma del portal

El portal habla español por defecto. Para usarlo en **inglés de EE. UU.**, carga un valor en el Worker: `PORTAL_LANG`.

- **Valores válidos:** `es` (español, el predeterminado) y `en` (inglés de EE. UU.). No importan las mayúsculas ni la región: `EN`, `en-US` y ` en ` significan inglés.
- **Sin valor o con uno vacío,** el portal sigue en español, exactamente como antes. **Con un valor inválido** (por ejemplo `english`) también usa español y escribe un aviso `portal_lang_invalid` en los registros del Worker (una vez por instancia del Worker), para que un error de dedo no pase inadvertido.
- **Un idioma por instancia.** Todas las personas que entran ven el mismo: pantallas, `/admin`, códigos de acceso, invitaciones y correos de avance, además de fechas, horas y números (`December 20, 2026`, `2:05 PM`). Ninguna cookie, dirección ni ajuste del navegador lo cambia.
- **Cómo cargarlo.** Con `vars` en **tu propio** `wrangler.jsonc`:

  ```jsonc
  "vars": {
    "PORTAL_LANG": "en"
  }
  ```

  o con un secreto del Worker: `npx wrangler secret put PORTAL_LANG`. **No** lo agregues como variable de texto en el panel de Cloudflare: el siguiente deploy de Workers Builds (`wrangler deploy`) reemplaza las variables del panel por las de `wrangler.jsonc`, y el portal volvería a español sin avisar. Los valores de `vars` y los secretos sobreviven a cada deploy. En local, pon `PORTAL_LANG=en` en `apps/portal/.dev.vars` (ver `.dev.vars.example`).
- **Probarlo en local.** Con `PORTAL_LANG=en` en `.dev.vars`, corre `pnpm demo:local -- --idioma en` (un proyecto de ejemplo con contenido en inglés) y `pnpm dev`.

**Qué no se traduce:**

- Lo que mandan tus repos: títulos de etapas y specs, texto de las tareas y pendientes del cliente. Se muestran tal como se escribieron.
- Las claves de `.avances.yml` (`proyecto`, `etapas`, `pendientes_cliente`...), el CLI `underway` y los mensajes de sus validaciones.
- `/api/*`: `/api/admin` siempre responde su `message` en español, y `/api/ingest` y el aviso de GitHub no cambian.
- La documentación de `docs/` y `specs/`.

**Zona horaria:** las fechas, el cierre del día de los correos de avance y su envío de las 8:00 siguen la hora de Ciudad de México, sea cual sea el idioma. Para cambiarla, ve la tabla de arriba.

¿Encontraste una frase que suena rara en inglés? Se agradecen las propuestas: abre un issue o un pull request que edite [`apps/portal/messages/en.json`](apps/portal/messages/en.json). Todo mensaje nuevo va en los dos catálogos (`es.json` y `en.json`) y las pruebas fallan si falta uno.

## Marca

Sin configuración extra, el portal se muestra como **Underway** con un ícono neutro. Para usar tu propia identidad sin modificar el código, carga hasta cuatro valores opcionales en el Worker (`wrangler secret put` en producción o `apps/portal/.dev.vars` en local):

- `BRAND_NAME`: nombre visible en la barra, el título del navegador y los correos (1 línea, máximo 60 caracteres).
- `BRAND_LOGO_SVG`: logo en SVG servido en `/marca/logo.svg` (empieza con `<svg`, máximo **5 KB**).
- `BRAND_ICON_SVG`: ícono/favicon en SVG servido en `/marca/icono.svg` (empieza con `<svg`, máximo **5 KB**).
- `BRAND_EMAIL_LOGO_PNG`: logo de los correos (código de acceso, invitación y correos de avance), en **PNG codificado en base64**, máximo **3 KiB** ya decodificado. Gmail y Outlook no muestran SVG, por eso el correo necesita un PNG. Sin este valor, los correos llevan solo el nombre en texto.

### Logo de los correos

El PNG se muestra a 140 px de ancho; hazlo al triple (420 px) para que se vea nítido en pantallas de alta densidad, con una proporción de hasta 140×80 (lo normal es 420×120). Pártelo de tu SVG y reduce la paleta para que pese menos de 3 KiB:

```sh
inkscape logo.svg -w 420 -o logo.png              # 420 px de ancho, fondo transparente
convert logo.png -colors 16 PNG8:logo.png         # ImageMagick; o `pngquant 16` si lo tienes
ls -l logo.png                                    # debe quedar por debajo de 3 072 bytes
base64 -w0 logo.png | pnpm exec wrangler secret put BRAND_EMAIL_LOGO_PNG   # desde apps/portal/
```

En local, pon el resultado de `base64 -w0 logo.png` en `apps/portal/.dev.vars` como `BRAND_EMAIL_LOGO_PNG=…`. Si el valor no cumple (no es base64, no es un PNG o pesa más de 3 KiB), el portal lo ignora, deja un aviso en los registros sin imprimirlo y los correos salen sin logo. El logo lo sirve el propio portal en `/marca/logo-correo.png` (pública, sin cookies); el correo enlaza con la dirección de `PUBLIC_ORIGIN`, así que el portal tiene que ser alcanzable desde el exterior para que el cliente de correo lo descargue. Si el cliente bloquea las imágenes, se lee el nombre de la marca.

Los colores (`brand.css` y `colors.ts`) y la tipografía (**DM Sans**, licencia SIL OFL 1.1 en `apps/portal/src/lib/brand/fonts/OFL.txt`) viven en [`apps/portal/src/lib/brand/`](apps/portal/src/lib/brand/README.md), donde está el detalle completo de personalización.

## Correos de avance

El portal puede mandar a las personas invitadas de un proyecto un correo de avance al día, como máximo, a las 8:00 (hora de `America/Mexico_City`), solo los días en que hubo novedades el día anterior: una parte, etapa o proyecto terminado, reapertura del proyecto, cambio o retiro de una fecha estimada, o una bajada del avance de 5 puntos o más. El correo muestra el porcentaje y conteo reales del cierre del día (nunca el texto de las tareas) e incluye baja en un clic desde el programa de correo (RFC 8058), página de baja sin sesión (`/baja/<token>`) y preferencias en `/correos`.

- **Apagados por defecto:** los proyectos ya existentes y los creados con la API o `underway admin` empiezan con los correos apagados. En el alta guiada (`/admin/nuevo`), el paso 3 incluye la casilla «Mandar correos de avance» marcada de inicio, y en cualquier momento se encienden o apagan en **Ajustes** del proyecto. Al encenderlos se fija una línea base con el estado actual: lo anterior no se anuncia.
- **Cron Trigger:** [`apps/portal/wrangler.jsonc`](apps/portal/wrangler.jsonc) declara `"triggers": { "crons": ["0 14-17 * * *"] }` (UTC; 8:00 a 11:00 en `America/Mexico_City`, para decidir a las 8:00 y reintentar envíos fallidos hasta 3 veces). No requiere secretos nuevos: reutiliza `BETTER_AUTH_SECRET` y el binding `EMAIL`. Si cambias la zona horaria en `calendar.ts` y `format.ts`, ajusta también esas horas en `wrangler.jsonc`.
- **Probarlos en local:** con el portal en `pnpm dev --port 5174 --strictPort`, enciende los correos del proyecto de ejemplo (`/admin/proyectos/demo/ajustes`) y corre la carga de datos; después, el Worker compilado recibe la tarea programada:

  ```sh
  pnpm db:migrate:local
  pnpm db:seed:local
  pnpm dev --port 5174 --strictPort                   # terminal A; en /admin, enciende los correos de `demo`
  pnpm --filter @avances/portal demo:local -- --ayer  # terminal B: línea base "antes" y avance fechado ayer
  # detén el portal (terminal A), luego:
  pnpm build
  pnpm --filter @avances/portal preview               # levanta el Worker compilado en :4173
  curl 'http://localhost:4173/cdn-cgi/local/scheduled?cron=0+14+*+*+*'
  ```

  El correo simulado queda en `apps/portal/.wrangler/tmp/email/` (sin cabeceras: en local no sale ningún correo real salvo que pongas `"remote": true` en `send_email`). Las formas de `/admin` no funcionan en `preview` (el origen del build es el de producción): enciende y apaga los correos en `dev`.

## Nombres

El software se llama Underway, pero verás "avances" en paquetes (`@avances/*`), archivos
(`.avances.yml`, `avances.mjs`), variables (`AVANCES_*`) y en el Worker. Ya están desplegados o viven en
otros repos, y se quedan así para que nadie tenga que cambiar nada.

## Guías

- [Conectar un repo](templates/README.md): App de GitHub o workflow con token.
- [Registrar la App de GitHub de tu instancia](docs/guias/github-app.md).
- [Cómo contribuir](CONTRIBUTING.es.md) y [cómo reportar una vulnerabilidad](SECURITY.es.md).
- [Instrucciones para agentes y convenciones del código](AGENTS.md).
- [Especificación técnica y decisiones](docs/contexto/).

Los documentos de `docs/` y `specs/` cuentan cómo se construyó Underway y mencionan a la instancia de
Astel, que es la primera que lo usa.

## Licencia

[MIT](LICENSE).
