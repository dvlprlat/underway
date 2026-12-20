# Quickstart · 001-base

Verificación desde un clon limpio. Requisitos: Node 24 y Corepack (o pnpm 12.26.0).

```sh
git clone git@github.com:dvlprlat/Avances-Nodo.git && cd Avances-Nodo
git switch 001-base
pnpm install
pnpm check && pnpm test && pnpm lint      # US1: los tres en verde
pnpm db:migrate:local                      # US2: crea la base local (confirma con "y" si wrangler pregunta)
pnpm db:seed:local                         # US2: imprime "Token de ingesta de demo: avn_..."
pnpm db:seed:local                         # US2: repetir no duplica; imprime un token nuevo
pnpm dev                                   # US3: portal en http://localhost:5173
```

En otra terminal, con el portal corriendo:

```sh
curl -si http://localhost:5173/ | grep -iE '^(x-robots-tag|referrer-policy|x-content-type-options|content-security-policy)|ok'
curl -si http://localhost:5173/robots.txt
curl -si http://localhost:5173/no-existe | grep -i x-robots-tag
```

Esperado: "ok" y la versión en `/`; las tres cabeceras en `/` y en la ruta inexistente; CSP en `/`
con las directivas de §11 y un `'nonce-...'` en `script-src` (en modo `auto`, SvelteKit usa nonce en
páginas renderizadas en el servidor y hashes `sha256-` solo en las prerenderizadas); `Disallow: /`
en `robots.txt`. En `pnpm dev` los estáticos (`robots.txt`) los sirve Vite sin cabeceras: es normal.

Archivos estáticos: `pnpm dev` y `vite preview` no aplican `apps/portal/_headers` (adapter-cloudflare
9 lo exige en la raíz del portal, no en `static/`). Para verlo, `pnpm build` y luego
`pnpm --filter @avances/portal preview` (wrangler dev sobre el build, puerto 4173), y pedir
`/favicon.svg` o `/robots.txt`:

```sh
pnpm build && pnpm --filter @avances/portal preview
curl -si http://localhost:4173/favicon.svg | grep -iE '^(x-robots-tag|referrer-policy|x-content-type-options)'
```

Comprobar el esquema a mano (opcional):

```sh
pnpm --filter @avances/portal exec wrangler d1 execute DB --local \
  --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Deploy (US4): no se ejecuta en este spec. Revisar que existan `pnpm run ci:deploy`, `.node-version`,
`packageManager` y los bindings de `apps/portal/wrangler.jsonc`.
