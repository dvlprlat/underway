# Quickstart · 007-admin-web

Cómo comprobar que la página de administración funciona. Detalle de rutas y textos en
`contracts/admin-pages.md`. 007 usa los puertos 5173 (`dev`) y 4173 (`preview`); Playwright y
Lighthouse usan 5174 (acuerdo D5). Antes de una suite completa, Playwright o Lighthouse: `pgrep -af
"(bin/vitest|playwright|lighthouse)"` y esperar si otro worktree está probando (D6).

## 1. Pruebas automáticas

```sh
pnpm install --frozen-lockfile
pnpm check && pnpm test && pnpm lint
```

Durante el trabajo, solo el archivo que se toca:
`pnpm --filter @avances/portal exec vitest --run src/routes/admin/page.server.test.ts`.

Resultado esperado: todo en verde. Entre las pruebas nuevas:

- frontera de todas las actions (viewer → 404, sin sesión → login, sin escribir nada);
- flujo SC-002 (alta, token, `handleIngest` y el invitado ve el proyecto);
- confirmación de dos pasos;
- token solo en la respuesta de `generarToken`.

## 2. En local con `pnpm dev`

```sh
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # si no existe; PUBLIC_ORIGIN=http://localhost:5173
pnpm db:migrate:local && pnpm db:seed:local              # admin@example.com y cliente@example.com
pnpm dev                                                 # http://localhost:5173
```

Código del correo simulado:
`cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"`.

1. Entra en `/login` como `admin@example.com`. Con el seed hay un solo proyecto, así que llegas a
   `/p/demo`: en la cabecera aparece el enlace "Administración" (T84). Con dos o más proyectos aparece
   también en `/`. Como `cliente@example.com` no aparece en ninguna de las dos.
2. En `/admin`:
   - crea el cliente `ejemplo2` ("Ejemplo Dos");
   - crea el proyecto `tienda` de ese cliente ("Tienda en linea");
   - renombra el cliente;
   - intenta crear `tienda` otra vez: el error sale junto al identificador y lo escrito se conserva.
3. Abre "Tienda en linea":
   - renómbralo a "Tienda en línea";
   - invita a `cliente@example.com` (el aviso llega a `.wrangler/tmp/email/`);
   - genera un token: se ve completo, con el aviso de copiarlo y `AVANCES_TOKEN`.
4. Vuelve a abrir la página del proyecto: el token ya no aparece, solo su prefijo.
5. Envía avance con ese token desde un repo de prueba con `proyecto: tienda`, como en
   `specs/005-admin/quickstart.md` §2:
   `AVANCES_URL=http://localhost:5173 AVANCES_TOKEN=<token> node <ruta>/templates/avances.mjs push --all`
   → "Enviado: …". La sección de specs del proyecto en `/admin` ya los lista.
6. En otra ventana privada, entra como `cliente@example.com`: `/p/tienda` muestra el avance (SC-002).
7. Prueba las confirmaciones. Las tres comparten el mismo patrón: el primer clic no cambia nada y
   "Cancelar" vuelve sin cambios.
   - "Revocar" el token: la pantalla avisa que es el único vigente. Cancela; luego revoca. Repite el
     `push`: `401`.
   - "Quitar" al cliente. Su ventana recibe "no encontrada" en `/p/tienda` al recargar.
   - "Reiniciar" un spec: desaparece de la lista.
8. Marca el proyecto como terminado y reábrelo; la vista del cliente cambia en cada paso.

## 3. Lo que un viewer y alguien sin sesión ven

```sh
# como cliente@example.com (copiar la cookie better-auth.session_token del navegador)
C='better-auth.session_token=<valor>'
# estado y texto visible del <body> de una dirección
ver() {
  curl -s -b "$C" -w '\nHTTP %{http_code}\n' "http://localhost:5173$1" |
    sed -n '/<body/,$p' | sed 's/<[^>]*>/ /g' | tr -s '[:space:]' ' '
}
diff <(ver /p/no-existe) <(ver /admin) &&
  diff <(ver /p/no-existe) <(ver /admin/proyectos/tienda) && echo iguales
curl -si -b "$C" -X POST -H 'content-type: application/x-www-form-urlencoded' \
  --data 'slug=x&name=X' 'http://localhost:5173/admin?/crearCliente' | head -1   # 404, y no se creó x
curl -si http://localhost:5173/admin | grep -i '^location'   # /login?redirectTo=%2Fadmin
```

Las tres deben dar `HTTP 404` y el mismo texto. La referencia es `/p/no-existe` (pasa por la misma
clase de guardia) y no una ruta que no existe, cuyo HTML difiere en SvelteKit 3.5 (research R3). Si
aparece la cabecera de la administración, el 404 se está pintando dentro de un layout de `/admin`.

## 4. Sin JavaScript y en el teléfono

- Con JavaScript desactivado (DevTools → Disable JavaScript), repite los pasos 2 a 7: todo funciona
  igual.
- En vista de 360 px: ninguna página de `/admin` se desplaza horizontalmente, ni con el token visible
  ni con nombres de 120 caracteres.
- `curl -sI -b "$C_ADMIN" http://localhost:5173/admin | grep -i cache-control` → `private, no-store`.

## 5. Build de producción y CSRF (`pnpm preview`, puerto 4173)

```sh
pnpm build && pnpm --filter @avances/portal preview
curl -si -X POST -H 'origin: https://otro-sitio.example' \
  -H 'content-type: application/x-www-form-urlencoded' \
  --data 'slug=x&name=X' 'http://localhost:4173/admin?/crearCliente' | head -1   # 403
```

En `preview`, incluso los formularios desde `localhost` responden 403, porque `paths.origin` es el de
producción (deuda conocida de 002). Por eso el recorrido con formularios se hace en `pnpm dev`.

## 6. Navegador y accesibilidad (local; la prueba de navegador también en el job `navegador` del CI)

La config de Playwright usa el puerto 5174: antes, `PUBLIC_ORIGIN=http://localhost:5174` en `.dev.vars`;
al terminar, de vuelta a 5173 (acuerdo D5).

```sh
pnpm test:e2e                     # incluye e2e/admin.e2e.ts (levanta su propio servidor en 5174)
pnpm --filter @avances/portal dev --port 5174 --strictPort   # terminal 1
pnpm test:a11y                    # terminal 2: /p/demo, /admin y un proyecto en /admin, ≥ 95
```

## 7. En producción, después del merge (el dueño)

1. Entra en `https://avances.astel.mx/login` con tu correo de admin. Con un solo proyecto llegas a
   `/p/avances`: en la cabecera aparece "Administración".
2. En `/admin` revisa:
   - la lista de clientes (`astel` con `avances`);
   - la de administradores (solo tú).
3. Abre `avances`: miembros, el token con su prefijo y último uso, y los specs con avance.
4. No generes ni revoques nada que no necesites: el token de `avances` está en el secreto
   `AVANCES_TOKEN` del repo.
5. Con un correo de cliente (o una ventana privada sin sesión), `https://avances.astel.mx/admin` →
   "no encontrada" o la pantalla de entrada.
