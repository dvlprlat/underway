# Quickstart: 010-nombre-licencia

## 1. Comprobaciones automáticas

```sh
pnpm install --frozen-lockfile
pnpm check && VITEST_MAX_WORKERS=2 pnpm test && pnpm lint
```

## 2. El cambio no rompe a nadie

```sh
tmp=$(mktemp -d)
git show origin/main:templates/avances.mjs > "$tmp/anterior.mjs"
node "$tmp/anterior.mjs" push --all --dry-run 2>/dev/null | grep -v '"sentAt"' > "$tmp/a.json"
node templates/avances.mjs push --all --dry-run 2>/dev/null | grep -v '"sentAt"' > "$tmp/b.json"
test -s "$tmp/a.json" && diff "$tmp/a.json" "$tmp/b.json" && echo "Envío idéntico"

node templates/avances.mjs            # la ayuda dice `underway`
head -1 templates/avances.mjs         # // underway 0.3.0 · …
grep -c '^// Copyright' templates/avances.mjs   # 3: Underway, yaml y zod

# Nada de esto cambió (salida vacía)
git diff origin/main --stat -- apps/portal/wrangler.jsonc apps/portal/messages apps/portal/migrations \
  apps/portal/vite.config.ts templates/avances.yml .github docs/handoff/00*
```

`git diff origin/main -- templates/github-workflow.yml` muestra solo la línea nueva de `AVANCES_URL`.

## 3. Renombrar el repo (solo el dueño, después del merge)

Hazlo cuando no haya agentes trabajando ni PRs abiertos. El portal publicado no se cae en ningún paso: lo
único que podría detenerse es el despliegue de cambios nuevos.

1. **Anota la configuración de despliegue.** Cloudflare → Workers & Pages → `avances` → Settings → Builds.
   Toma una captura. *Verifica:* repo `Avances-Nodo`, rama `main`, build `pnpm run build`, deploy
   `pnpm run ci:deploy`, builds de otras ramas desactivados, y el nombre del token de API.
2. **Renombra.** GitHub → repo → Settings → General → Repository name → `underway` → Rename.
   *Verifica:* `https://github.com/dvlprlat/Avances-Nodo` te lleva a `https://github.com/dvlprlat/underway`.
   No crees nunca otro repo llamado `Avances-Nodo`: rompería esa redirección.
3. **Actualiza tu copia local.** Un solo comando en la carpeta del proyecto; vale para todos los worktrees:
   `git remote set-url origin git@github.com:dvlprlat/underway.git`.
   *Verifica:* `git fetch` termina sin error y `git remote -v` muestra `underway`. La carpeta local se queda
   con su nombre.
4. **Revisa la App.** En un proyecto de `/admin`, pulsa «Actualizar lista». *Verifica:* si la App tiene acceso a este
   repo, aparece como `dvlprlat/underway`; los repos conectados siguen conectados.
5. **Comprueba el despliegue.** Integra el PR que marca T010 (solo documentos). *Verifica:* en Cloudflare,
   pestaña Deployments de `avances`, aparece un build nuevo de ese commit, termina bien y
   `https://avances.astel.mx` abre. En GitHub → Actions, `ci` y `avances` quedan en verde.
   - **Si no aparece ningún build o falla al clonar:** en Settings → Builds pulsa Disconnect y conecta de
     nuevo, eligiendo `dvlprlat/underway` y los valores de tu captura, **incluido el mismo token de API**
     (necesita el permiso D1 · Edit). Si el repo no sale en la lista, dale acceso en GitHub → Settings →
     Applications → Cloudflare Workers and Pages → Configure. Los secretos del Worker no se tocan.
     Después lanza un build y repite la verificación.

**Para deshacerlo:** vuelve a poner `Avances-Nodo` como nombre y repite los pasos 3 y 5.
