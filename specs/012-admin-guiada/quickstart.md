# Quickstart: 012-admin-guiada

## 1. Automático

Uno a la vez (14 GB de RAM). Prepara `apps/portal/.dev.vars.e2e` como en el handoff de 009.

```
pnpm check
VITEST_MAX_WORKERS=2 pnpm test
pnpm lint
pnpm bundle && git status --short      # sin cambios
pnpm test:e2e
```

## 2. Ver con datos

```
cd apps/portal && AVANCES_ENV_FILE=.dev.vars.e2e pnpm dev --port 5174 --strictPort
pnpm demo:local                        # otra terminal
```

`admin@example.com` entra a `/admin`. `demo:local` deja un proyecto por cada aviso, uno al corriente y uno terminado. El código
está en `apps/portal/.wrangler/tmp/email/`.

## 3. Accesibilidad y capturas

`pnpm test:a11y` (100 en todas, con los plegables abiertos) y `pnpm --filter @avances/portal capturas`: cada pantalla junto a su
maqueta, a 1280 y 360 px, en `apps/portal/e2e/.reports/capturas/`.

## 4. A mano

1. Solo con teclado: alta completa, pestañas, plegables, confirmación y cancelar.
2. Con JavaScript apagado: lo mismo.
3. Aumento de 400%: sin desplazamiento horizontal.
4. Doble clic en "Crear y seguir": un solo proyecto.
5. Abandonar el alta en cada paso y retomarla desde el inicio.

## 5. Formularios desde otro sitio

`pnpm build` y `pnpm preview` (4173): en desarrollo la protección está apagada. Para **cada** acción de `contracts/rutas.md`, un
POST con sesión de administrador y `Origin: https://otro-sitio.example` responde 403 y no cambia nada. El script
`e2e/origen.ts` las recorre.

## 6. Dueño, después del merge

Sin migraciones ni valores nuevos que cargar.

1. Abre `https://avances.astel.mx/admin`. Los proyectos reales salen en el grupo correcto. Si `avances` pide "Falta invitar al
   cliente", agrégate como persona con acceso.
2. Da de alta un proyecto de prueba con `dvlprlat/underway-demo` (desconéctalo antes del proyecto que lo tiene).
3. En el paso 2, "No veo mi repo", da acceso a un repo y mira a dónde regresa GitHub: al paso 2 (esperado) o al inicio, donde
   "Falta conectar el repo" lleva de vuelta. Anótalo en el handoff.
4. Invita un correo tuyo y vuelve a invitarlo: llegan dos correos; el tercer intento dice a qué hora podrás.
5. En Cloudflare, Workers → `avances` → Observability: revisa si los registros se guardan. Ahí quedan las líneas de cada acción.
6. Marca como terminado el proyecto de prueba.
