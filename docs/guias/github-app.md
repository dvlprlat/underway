# Registrar la App de GitHub de una instancia del portal

Guía para la persona dueña de una instancia del portal (por ejemplo, `https://avances.astel.mx`).
Se hace una sola vez por instancia. Base: `specs/009-conexion-github/contracts/github-app.md`.

## Qué es y qué puede leer

Una **App de GitHub** es una "cuenta de servicio" que tú registras en GitHub a nombre del portal. Los
desarrolladores la **instalan** en su cuenta u organización y eligen a qué repos le dan acceso. Desde ese
momento, cada vez que alguien hace push a uno de esos repos, GitHub le **avisa** al portal (un
*webhook*), y el portal lee el avance sin que nadie copie archivos ni guarde tokens en el repo.

Lo que la App puede hacer:

- **Solo leer.** Permisos *Contents: Read-only* y *Metadata: Read-only*. No puede escribir, abrir pull
  requests ni cambiar nada en los repos.
- **Solo los repos que el desarrollador eligió** al instalarla. Puede quitarle el acceso cuando quiera
  desde GitHub.
- GitHub no deja limitar la lectura a ciertas carpetas, así que el permiso de lectura cubre todo el repo.
  El portal se pone su propio límite: **solo baja `.avances.yml` y los `specs/*/tasks.md`**, y de los specs
  técnicos o con `detalle: false` descarta el texto de las tareas antes de guardar (regla 3).

Si una instancia no registra la App, todo sigue funcionando como antes con el token de ingesta y el
workflow; la sección "Repositorio de GitHub" simplemente no aparece en `/admin`.

## 1. Crear la App en GitHub

Abre `https://github.com/settings/apps/new` (cuenta personal) o
`https://github.com/organizations/<org>/settings/apps/new` (organización) y llena:

| Campo de GitHub | Valor |
|---|---|
| GitHub App name | Libre y único en GitHub (por ejemplo, "Avances Astel"). |
| Homepage URL | El origen del portal, por ejemplo `https://avances.astel.mx`. |
| Callback URL | Vacío. "Request user authorization (OAuth) during installation": **desmarcado**. |
| Setup URL | `<origen>/admin` (por ejemplo `https://avances.astel.mx/admin`). "Redirect on update": marcado. Solo sirve para regresar al portal después de instalar. Cuando se abre desde el alta de un proyecto, el enlace lleva `?state=<dirección>` y `/admin` redirige directo al paso 2 (`/admin/nuevo/<dirección>?paso=repo`) si el proyecto existe (ignorando `installation_id`); si GitHub no reenvía `state`, el inicio muestra el proyecto con "Falta conectar el repo". |
| Webhook · Active | Marcado. |
| Webhook URL | `<origen>/api/github/webhook` (por ejemplo `https://avances.astel.mx/api/github/webhook`). |
| Webhook secret | 32 bytes aleatorios. Genéralo en tu terminal con `openssl rand -hex 32`. Lo pegas aquí y en el secreto `GITHUB_WEBHOOK_SECRET` (paso 3); no lo guardes en ningún otro lado. |
| SSL verification | Activada. |
| Repository permissions | **Contents: Read-only** y **Metadata: Read-only**. Nada más. |
| Organization y Account permissions | Ninguno. |
| Subscribe to events | **Push**. (Los avisos de instalación llegan solos.) |
| Content type del webhook | `application/json` (es el valor por defecto; no elijas `x-www-form-urlencoded`). |
| Where can this GitHub App be installed? | **Any account**: los repos de los clientes están en otras cuentas. |

Pulsa "Create GitHub App".

## 2. Copiar los dos datos que no son secretos

1. En la pantalla "General" de la App, copia el **Client ID**.
2. Copia el **nombre corto** de la URL pública de la App: en `https://github.com/apps/avances-astel`, el
   nombre corto es `avances-astel`.

Los dos van en `vars` de `apps/portal/wrangler.jsonc`, en `GITHUB_APP_CLIENT_ID` y `GITHUB_APP_SLUG`. No
son secretos: puedes pasárselos a quien mantiene el código para que haga ese commit.

## 3. Cargar los dos secretos (solo tú, en tu terminal)

En la pantalla "General", **Generate a private key**. GitHub descarga un archivo
`<nombre>.<fecha>.private-key.pem`. Cárgalo como secreto del Worker y después bórralo:

```sh
cd apps/portal
npx wrangler secret put GITHUB_APP_PRIVATE_KEY < ~/Descargas/<archivo>.private-key.pem
npx wrangler secret put GITHUB_WEBHOOK_SECRET      # pega el secreto del webhook del paso 1
shred -u ~/Descargas/<archivo>.private-key.pem
```

Si `secret put` no acepta la llave por entrada estándar, conviértela a una sola línea con `\n` escritos y
pégala cuando te la pida (el portal acepta los dos formatos):

```sh
awk 'NF {printf "%s\\n", $0}' ~/Descargas/<archivo>.private-key.pem
```

Los secretos **nunca** se escriben en el repo, en un issue ni en un chat (tampoco con un agente). Puedes
comprobar que quedaron cargados, sin ver su valor, con `npx wrangler secret list`.

Las cuatro piezas tienen que existir para que la App cuente como configurada: si falta una, la sección
de GitHub no aparece y `/api/github/webhook` responde `404`.

## 4. En local (opcional)

Para probar en tu máquina, pon las mismas cuatro piezas en `apps/portal/.dev.vars` (está en `.gitignore`):

```
GITHUB_APP_CLIENT_ID=...
GITHUB_APP_SLUG=...
GITHUB_APP_PRIVATE_KEY=-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----
GITHUB_WEBHOOK_SECRET=...
```

`pnpm dev` y `pnpm --filter @avances/portal preview` generan una copia local de la configuración de
wrangler (`wrangler.local.jsonc` y `wrangler.local.preview.jsonc`, ignoradas por git) que solo agrega los
nombres de las dos secretas; sin esa copia, wrangler las descartaría. Los avisos de GitHub no llegan a
`localhost`: en local se prueba conectar y «Volver a leer todo»; el push automático se ve en producción.

## 5. Después: instalar y conectar

1. Cada desarrollador instala la App desde `https://github.com/apps/<nombre-corto>/installations/new` y
   elige sus repos (guía en `templates/README.md`).
2. En `/admin/proyectos/<proyecto>`, sección "Repositorio de GitHub": «Actualizar lista», revisa la
   cuenta dueña del repo y pulsa «Conectar». El portal lee la rama principal en ese momento.

## Rotar la llave o el secreto

- **Llave privada:** en la App, "Generate a private key" de nuevo, `npx wrangler secret put
  GITHUB_APP_PRIVATE_KEY` con la nueva y, cuando todo funcione, borra la llave vieja en GitHub.
- **Secreto del webhook:** cámbialo en GitHub y en `npx wrangler secret put GITHUB_WEBHOOK_SECRET`, uno
  detrás del otro. Mientras no coincidan, los avisos se rechazan con `401` y el portal no se entera de esos
  pushes; al terminar, pulsa «Volver a leer todo» en cada proyecto conectado.
