# Contrato · Registro de la App de GitHub de una instancia (T105)

Base de la guía que escribe el implementador en `docs/guias/github-app.md` (FR-026). Valores exactos
para `https://github.com/settings/apps/new` (cuenta personal) o
`https://github.com/organizations/<org>/settings/apps/new` (organización).

| Campo de GitHub | Valor |
|---|---|
| GitHub App name | Libre y único en GitHub (por ejemplo, "Avances Astel"). Su nombre corto es `GITHUB_APP_SLUG`. |
| Homepage URL | `<origen>` (por ejemplo, `https://avances.astel.mx`) |
| Callback URL | Vacío. "Request user authorization (OAuth) during installation": **desmarcado** (T101). |
| Setup URL | `<origen>/admin`. "Redirect on update": marcado. |
| Webhook · Active | Marcado |
| Webhook URL | `<origen>/api/github/webhook` |
| Webhook secret | 32 bytes aleatorios: `openssl rand -hex 32`. Se escribe en GitHub y en `GITHUB_WEBHOOK_SECRET`, y no se guarda en ningún otro lugar. |
| SSL verification | Activada |
| Repository permissions | **Contents: Read-only**, **Metadata: Read-only** (obligatorio). Nada más. |
| Organization y Account permissions | Ninguno |
| Subscribe to events | **Push** (`installation` e `installation_repositories` llegan solos, V8) |
| Where can this GitHub App be installed? | **Any account** (los repos de clientes están en otras cuentas, Assumptions del spec) |

Después de crearla:

1. Copiar el **Client ID** (pantalla "General") → `GITHUB_APP_CLIENT_ID` en `vars` de
   `apps/portal/wrangler.jsonc`.
2. Copiar el nombre corto de la URL pública (`https://github.com/apps/<slug>`) → `GITHUB_APP_SLUG` en
   `vars`.
3. "Generate a private key" → GitHub descarga `<nombre>.<fecha>.private-key.pem`. Cargarla y borrar el
   archivo:

   ```sh
   cd apps/portal
   npx wrangler secret put GITHUB_APP_PRIVATE_KEY < ~/Descargas/<archivo>.private-key.pem
   npx wrangler secret put GITHUB_WEBHOOK_SECRET      # pega el secreto del webhook
   shred -u ~/Descargas/<archivo>.private-key.pem
   ```

   Si `secret put` no acepta la llave por entrada estándar (V18), la alternativa es escribirla en una
   sola línea con `\n` (`awk 'NF {printf "%s\\n", $0}' archivo.pem`) y pegarla en el prompt; el portal
   acepta los dos formatos.
4. En local, las mismas cuatro piezas van en `apps/portal/.dev.vars` (ignorado por git). Sin ellas, la
   sección de GitHub no aparece. Úsalo con `pnpm dev` o `preview`, que generan `wrangler.local.jsonc`
   para que las dos secretas lleguen al Worker (T129).

Los secretos los carga siempre el dueño de la instancia en su terminal: nunca se escriben en el repo,
en un issue ni en un chat con un agente.

Rotar la llave: "Generate a private key" de nuevo, `secret put` y después borrar la llave vieja en
GitHub. Rotar el secreto del webhook: cambiarlo en GitHub y en `secret put` uno detrás del otro.
Mientras no coincidan, los avisos se rechazan con `401` y el portal no se entera de esos pushes; al
terminar, pulsa «Volver a leer todo» en cada proyecto conectado.
