# Quickstart · 002-acceso

Cómo comprobar que el acceso funciona, en local y después del merge. Contratos en
[contracts/interfaces.md](./contracts/interfaces.md); reglas en [data-model.md](./data-model.md).

## Requisitos

- Node 24, pnpm 12.26.0, clon con 002 (ver `specs/001-base/quickstart.md` para lo base).
- `apps/portal/.dev.vars` copiado de `.dev.vars.example`, con `BETTER_AUTH_SECRET` lleno
  (`openssl rand -base64 32`) y `PUBLIC_ORIGIN=http://localhost:5173`.

## 1. Verificaciones automáticas

```sh
pnpm install
pnpm check && pnpm test && pnpm lint
```

Esperado: todo en verde. Las pruebas de integración (US1 a US6) levantan una D1 local en memoria por
archivo y usan un buzón simulado; no necesitan red ni credenciales de Cloudflare (salvo la descarga de
plugins de Paraglide la primera vez, nota de 001).

## 2. Entrar en local

```sh
pnpm db:migrate:local
pnpm db:seed:local          # cliente@example.com es miembro de demo; admin@example.com es admin
pnpm dev                    # http://localhost:5173
```

1. Abrir `http://localhost:5173/` → lleva a `/login`.
2. Escribir `cliente@example.com` → paso 2. El correo simulado no sale en la terminal: miniflare lo
   guarda en `apps/portal/.wrangler/tmp/email/<id>/email-text/*.txt` (y la versión HTML en
   `email-html/`). Para leer el último código:
   `cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"`. El portal no registra
   el código.
3. Escribir el código → llega a `/p/demo` con el nombre del proyecto y del cliente.
4. Abrir `/p/no-existe` → 404. Crear en local un segundo proyecto sin membresía y abrirlo → la misma
   página 404 (el HTML solo cambia en el nonce de CSP) y en ninguna aparece el slug. Desde
   `apps/portal`:
   `npx wrangler d1 execute DB --local --command "INSERT INTO projects (id, client_id, slug, name, status, created_at) VALUES ('local-ajeno', 'seed-client-ejemplo', 'ajeno', 'Ajeno', 'active', 0)"`.
5. "Cerrar sesión" → vuelve a `/login`; `/p/demo` vuelve a pedir código.
   `curl -si http://localhost:5173/logout | head -1` → 405 (solo se sale con POST, T38).
6. Repetir el paso 2 con `nadie@example.com` → misma pantalla, ningún correo en la terminal.
7. Pedir 4 códigos seguidos para `cliente@example.com` → el cuarto muestra el mensaje de espera (o
   antes, si ese correo ya pidió códigos en la última hora o la misma IP pidió 3 en el último
   minuto). Para volver a probar, borrar los contadores locales:
   `npx wrangler d1 execute DB --local --command "DELETE FROM rate_limit WHERE key LIKE 'avances:%'"`.
8. Entrar con `admin@example.com` → `/` lleva a `demo` (único proyecto) o lista todos si hay varios.
9. `curl -si http://localhost:5173/api/auth/get-session | head -1` → 404.
10. Revisar cabeceras de una página protegida y de un 404:
    `curl -si http://localhost:5173/p/demo | grep -i x-robots-tag`.

Con `curl`, las actions responden JSON salvo que se mande `-H 'accept: text/html'` (como un
navegador sin JavaScript).

Con `vite preview` o `wrangler dev` sobre `localhost`, la revisión CSRF de SvelteKit rechaza los formularios (403) porque `paths.origin` es el de producción: para probar el login en local, usa `pnpm dev`. (`pnpm preview` es `wrangler dev` sobre el build; riesgo conocido de 001, fijado por
`paths-origin.test.ts`.)

## 3. Invitación en local

Desde una prueba o un script de Node con la D1 local (005 traerá el comando del CLI):
`inviteMember({ db, sendEmail, origin }, 'demo', 'nueva@example.com')` → `{ userCreated: true,
membershipCreated: true, notified: true }` y un correo "Te invitaron a ver el avance de Demo" con el
enlace a `/login`. Repetirlo → `membershipCreated: false, notified: false`. La prueba de integración
de US6 cubre este flujo completo.

## 4. Después del merge (dueño del repo, en producción)

El merge a `main` despliega (no hay migraciones nuevas en 002). Luego:

1. Crear el primer admin (hasta que exista el comando de 005, con el seed no se puede en producción):
   queda pendiente de 005 (`avances admin usuario admin --email`, decisión T28). Mientras tanto, 002
   se prueba en producción solo con lo que 005 permita crear; si se necesita antes, el dueño decide si
   inserta un usuario de prueba con `wrangler d1 execute --remote` (fuera del alcance de los agentes).
2. SC-006: pedir un código para una cuenta de Gmail y otra de Outlook → llega en menos de 1 minuto,
   remitente "Avances · Astel" <avances@astel.mx>, en la bandeja principal. Revisar en el correo
   recibido que SPF y DKIM pasan ("mostrar original").
3. Invitar a una de esas cuentas a un proyecto (005) → llega el aviso con el enlace a
   `https://avances.astel.mx/login`.
