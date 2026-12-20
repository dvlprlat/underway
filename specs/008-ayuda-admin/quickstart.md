# Quickstart · 008-ayuda-admin

Cómo comprobar que las ayudas funcionan. Entorno igual que en 007 (`specs/007-admin-web/quickstart.md`):
Node 24, pnpm 12.26.0, `apps/portal/.dev.vars` con `BETTER_AUTH_SECRET`, `ADMIN_TOKEN` y
`PUBLIC_ORIGIN`.

## 1. Preparar

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local && pnpm db:seed:local
```

## 2. Pruebas automáticas

```sh
pnpm check && VITEST_MAX_WORKERS=2 pnpm test && pnpm lint
pnpm test:e2e                                               # PUBLIC_ORIGIN=http://localhost:5174
pnpm --filter @avances/portal dev --port 5174 --strictPort  # terminal 1
pnpm test:a11y                                              # terminal 2 · umbral 95 (SC-005)
```

Lo esperado: todo en verde; Lighthouse de accesibilidad ≥ 95 en `/admin` y `/admin/proyectos/demo`, en
móvil y escritorio (007 dejó 100).

## 3. Revisión a mano (`pnpm dev`, 5173, como admin del seed)

1. `/admin` → "Nuevo cliente": bajo "Identificador" se lee la ayuda del cliente (sin enlace); bajo
   "Nombre", que lo ve el cliente y se puede cambiar.
2. "Nuevo proyecto" → la ayuda del identificador muestra `http://localhost:5173/p/tienda-acme`.
3. Enviar "Nuevo proyecto" con identificador `Tienda Acme`: la ayuda sigue visible y el error aparece
   debajo. En las herramientas del navegador, el campo tiene
   `aria-describedby="new-project-slug-help new-project-slug-error"`.
4. Crear `tienda-acme` y abrir su página: la guía "Conectar el repo del proyecto" está abierta y muestra
   `proyecto: tienda-acme`. En `/admin/proyectos/demo`, con avance cargado (`pnpm demo:local`, que pide el
   portal en 5174, o después de `pnpm test:e2e`), está cerrada.
5. Abrir cada "¿…?" de las secciones Proyecto, Miembros, Tokens y Specs: se abren y cierran con teclado
   (Tab + Enter) y con JavaScript desactivado.
6. Sección "Administradores": el comando y su ayuda se leen; en `+page.svelte` ya no hay texto fijo del
   comando (`grep -n "avances.mjs" apps/portal/src/routes/admin/+page.svelte` no encuentra nada).
7. Vista a 360 px de ancho: sin desplazamiento horizontal de la página (las rutas largas se parten o se
   desplazan dentro de su caja).
8. Comparar cada texto visible con `contracts/help-texts.md`.

## 4. En producción (después del merge del dueño)

Abrir `https://avances.astel.mx/admin`: la ayuda del identificador de proyecto muestra
`https://avances.astel.mx/p/tienda-acme`. `/admin/proyectos/avances` muestra la guía cerrada.
