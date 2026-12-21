# Quickstart: Portal en inglés por instancia

Comprobaciones de punta a punta. Todo en local; nada de esto toca producción. Desde la raíz del repo, salvo que se diga
otra cosa. No correr dos portales con pruebas de navegador a la vez (memoria del equipo: 14 GB no alcanzan).

## 1. Suites del repo

```
pnpm check && pnpm test && pnpm lint
```

Esperado: en verde, incluidas `messages/catalog.test.ts` y `src/lib/i18n/sin-espanol.test.ts`.

Prueba de la red (SC-003): borrar a mano una clave de `apps/portal/messages/en.json`, correr
`pnpm --filter @avances/portal test -- catalog`, ver que falla nombrando esa clave, y restaurar el archivo.

## 2. La instancia sin valor sigue igual (US2, SC-002)

```
git diff main -- apps/portal/messages/es.json      # solo líneas agregadas
pnpm --filter @avances/portal test                 # las pruebas de hoy, que comprueban textos en español, pasan sin cambios
pnpm test:e2e                                      # pruebas de navegador en español, sin cambios
```

Generar los correos de muestra en español en `main` y en esta rama, y comparar: el HTML y el texto plano son iguales.

```
pnpm --filter @avances/portal correos:muestra       # en cada rama; comparar e2e/.reports/capturas/correos/
```

## 3. Instancia local en inglés (US1, US3, US5, SC-004)

Siguiendo solo la sección "Portal language" del README:

1. Agregar `PORTAL_LANG=en` a `apps/portal/.dev.vars`.
2. `pnpm demo:local -- --idioma en` (proyecto de ejemplo con contenido en inglés) y `pnpm dev`.
3. Entrar con el correo de ejemplo: el código llega en inglés (miniflare lo deja en `.wrangler/tmp/email/`).
4. Recorrer `/`, el reporte y sus pestañas, historial, impresión, `/correos`, y `/admin` completo (inicio, alta guiada,
   proyecto y sus pestañas, clientes, administradores). Todo en inglés; fechas como "December 20, 2026" y horas como
   "2:05 PM".
5. Probar `PORTAL_LANG=EN-us` (inglés, sin aviso) y `PORTAL_LANG=english` (español y un aviso `portal_lang_invalid` en la
   terminal, una sola vez).

## 4. Capturas y correos de muestra en inglés (FR-020, SC-001, SC-007)

```
cd apps/portal
AVANCES_ENV_FILE=.dev.vars.e2e-en pnpm dev --port 5174 --strictPort    # en otra terminal
pnpm capturas:en          # deja también los correos en capturas-en/correos/
npx tsx e2e/correos-muestra.ts --idioma en   # solo los correos
```

Esperado: `apps/portal/e2e/.reports/capturas-en/index.html` con las pantallas del cliente, `/admin`, `/baja`,
`/correos` y las de error, a 360 px y en escritorio, y los tres correos (código, invitación, avance con hitos y con
bajada). Ningún texto del portal en español. El dueño las revisa y las aprueba (SC-007).

## 5. Accesibilidad en inglés (SC-006)

Con el portal de §4 levantado: `pnpm test:a11y --idioma en`. Esperado: 100 en las pantallas medidas, como en español.

## 6. Revisión de la traducción (SC-005)

El orquestador lanza la revisión de [contracts/revision.md](contracts/revision.md) con las capturas de §4. Esperado:
`specs/014-idioma-ingles/revision-traduccion.md` con veredicto "sin observaciones que bloqueen" después de las
correcciones.
