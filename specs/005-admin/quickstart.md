# Quickstart · 005-admin

Cómo comprobar el spec de punta a punta: §1 a §3 en local (agente o dueño), §4 en producción después
del merge (dueño). Contratos: [admin-api.md](contracts/admin-api.md) y
[cli-admin.md](contracts/cli-admin.md).

## 1. Pruebas automáticas

```sh
pnpm install
pnpm --filter @avances/core test        # esquemas de admin
pnpm --filter @avances/cli test         # comandos admin, cabeceras, bundle al día
pnpm --filter @avances/portal exec vitest --run src/lib/server/admin   # servicios, API y punta a punta
pgrep -af "vitest|playwright|lighthouse"   # antes de la suite completa: no debe haber otra corriendo
pnpm check && pnpm test && pnpm lint    # al final, una sola vez
```

La máquina tiene 14 GB de RAM (acuerdo C5 de `plan.md`): si `pgrep` muestra un proceso del otro
worktree (`004-portal`), espera a que termine.

## 2. En local con `pnpm dev`

005 usa los puertos por defecto, 5173 (`dev`) y 4173 (`preview`); 004 usa 5174 y 4174 (acuerdo C4).
Si `pnpm dev` anuncia otro puerto, algo ya ocupa el 5173: ciérralo antes de seguir.

```sh
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # si no existe
# en .dev.vars: BETTER_AUTH_SECRET y ADMIN_TOKEN con `openssl rand -base64 32` cada uno
pnpm db:migrate:local && pnpm dev                       # http://localhost:5173

export AVANCES_URL=http://localhost:5173
export AVANCES_ADMIN_TOKEN='<el ADMIN_TOKEN de .dev.vars>'
A="node templates/avances.mjs admin"

$A usuario admin --email yo@example.com
$A cliente crear --slug ejemplo --nombre "Ejemplo S.A."
$A proyecto crear --cliente ejemplo --slug tienda --nombre "Tienda en linea"
$A proyecto renombrar --proyecto tienda --nombre "Tienda en línea"
$A invitar --proyecto tienda --email cliente@example.com     # aviso en apps/portal/.wrangler/tmp/email/
$A token crear --proyecto tienda                              # copiar el token
$A proyecto listar && $A miembros --proyecto tienda && $A token listar --proyecto tienda
```

Resultado esperado: cada comando responde en español con código 0; el token aparece una sola vez.

Envío con ese token desde un repo de prueba con `proyecto: tienda` (como en el quickstart de 003 §4):
`AVANCES_URL=http://localhost:5173 AVANCES_TOKEN=<token> node <ruta>/templates/avances.mjs push --all`
→ "Enviado: ...". Entrar en `/login` como `cliente@example.com` (código en
`apps/portal/.wrangler/tmp/email/*/email-text/`) → `/p/tienda` muestra el proyecto.

Negativos: `AVANCES_ADMIN_TOKEN=otra $A proyecto listar` → código 1 y "Revisa AVANCES_ADMIN_TOKEN";
`curl -i http://localhost:5173/api/admin/clients` → `404` JSON con `x-robots-tag: noindex`;
`$A token revocar --id <id>` y repetir el `push` → `401`.

## 3. La protección CSRF de producción (research R2)

`pnpm dev` no aplica la revisión de origen de SvelteKit; `pnpm preview` sí (usa el `paths.origin` de
producción, que no se cambia para esta prueba). Para comprobar que el CLI pasa con todos los métodos
(con los datos de §2 ya creados):

```sh
pnpm build && pnpm --filter @avances/portal preview          # http://localhost:4173, misma D1 local
```

En otra terminal, con `AVANCES_ADMIN_TOKEN` y `A` definidos como en §2:

```sh
export AVANCES_URL=http://localhost:4173
$A usuario admin --email csrf@example.com                       # PUT
$A proyecto renombrar --proyecto tienda --nombre "Tienda CSRF"  # PATCH
$A invitar --proyecto tienda --email csrf@example.com           # POST
$A token crear --proyecto tienda                                # POST; copiar el id
$A token revocar --id <id>                                      # DELETE
$A quitar --proyecto tienda --email csrf@example.com            # DELETE
$A usuario admin --email csrf@example.com --quitar              # DELETE
```

Resultado esperado: todos terminan con código 0; ninguno responde `403`.

## 4. En producción, después del merge (el dueño)

El merge a `main` despliega el portal con estos comandos. Antes de empezar:

- Node 24 instalado (`node --version`) y el repo del portal clonado y al día (`git pull` en `main`):
  se usa el archivo `templates/avances.mjs`, que no necesita `pnpm install`.
- La llave `ADMIN_TOKEN` a mano en tu gestor de contraseñas. Es la misma que está cargada como secreto
  del Worker `avances` en Cloudflare. Si es corta (menos de ~32 caracteres) o la escribiste a mano,
  conviene cambiarla primero: genera una con `openssl rand -base64 32`, cárgala en Cloudflare
  (Workers → `avances` → Settings → Variables and Secrets → `ADMIN_TOKEN` → Edit) y guárdala en el
  gestor.

### 4.1 Darte de alta como administrador (T28) y entrar

1. En una terminal, dentro del repo, carga la llave sin que quede en el historial. Corre este
   comando, pega la llave y pulsa Enter. **Al pegar no aparece nada en la pantalla** (ni asteriscos):
   es normal, la llave sí se pegó; no la pegues otra vez.

   ```sh
   read -rs AVANCES_ADMIN_TOKEN && export AVANCES_ADMIN_TOKEN
   ```

2. Date de alta (sin `AVANCES_URL`, el CLI usa `https://avances.astel.mx`):

   ```sh
   node templates/avances.mjs admin usuario admin --email <tu-correo>
   ```

   Debe decir "Listo: <tu-correo> es administrador (cuenta creada)".

   Si la llave o la URL están mal, el portal responde `404 not_found` y verás:

   ```text
   Error (not_found): No encontrado. Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL.
   Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL (https://avances.astel.mx)
   ```

   No dice cuál de las dos falló, a propósito. Revisa que `echo $AVANCES_URL` salga vacío y repite el
   paso 1 con la llave copiada del gestor. Si sigue igual, la llave no coincide con la del Worker.

3. Abre `https://avances.astel.mx/login`, escribe tu correo y pide el código. Llega desde "Avances ·
   Astel" `<avances@astel.mx>`. Escríbelo y entra: como administrador, `/` te muestra todos los
   proyectos (al principio, el mensaje de que no hay ninguno).

4. Al terminar la sesión de terminal: `unset AVANCES_ADMIN_TOKEN`.

**SC-006 de 002 (primera parte):** anota si el código llegó en menos de 1 minuto, a la bandeja de
entrada (no a spam) y con el remitente correcto. Repite con una cuenta de Outlook (puedes darla de
alta como miembro de prueba en 4.2 y quitarla después).

### 4.2 Primer proyecto real

```sh
A="node templates/avances.mjs admin"
$A cliente crear --slug <cliente> --nombre "<Nombre del cliente>"
$A proyecto crear --cliente <cliente> --slug <proyecto> --nombre "<Nombre del proyecto>"
$A invitar --proyecto <proyecto> --email <correo-del-cliente>
$A token crear --proyecto <proyecto>
```

- `<proyecto>` debe ser exactamente el `proyecto:` del `.avances.yml` de su repo.
- El token se muestra una sola vez: guárdalo en GitHub como secreto `AVANCES_TOKEN` del repo del
  proyecto (Settings → Secrets and variables → Actions → New repository secret) y en tu gestor.
- Primer envío: en GitHub, Actions → workflow `avances` → Run workflow con "all" marcado.
- Entra al portal y abre el proyecto: debe verse su avance.

**SC-006 de 002 (segunda parte):** el aviso "Te invitaron a ver el avance de ..." llega al cliente
(o a una cuenta tuya de Gmail/Outlook invitada de prueba) sin caer en spam. **SC-002 de 005:** el
flujo completo funcionó en producción. Anota ambos resultados en `docs/ESTADO.md`.
