# Handoff · 011-reporte-cliente

- **Estado:** Integrado y desplegado el 2026-12-19 (45/45 tareas).
- **Rama:** `011-reporte-cliente` · **Merge a main:** PR #22. Quickstart §5 hecho antes del merge; en producción, migración
  `0002` aplicada, marca de Astel verificada e historial reconstruido en los dos proyectos con avance. Pendiente: ver los
  correos en Gmail y Outlook reales (quickstart §6, paso 2).
- **Agente y nivel:** Antigravity, razonamiento alto (T001 a T042; agotó su cuota). Claude Code, Sonnet 5.5 · `high`
  (T043 a T045 y correcciones).
- **Revisión independiente:** no bloquea. Pidió antes del PR, y quedó hecho:
  - el historial corto decía "Hay registro desde" el último día de la primera semana, no el primero (FR-033;
    `d47c0dd`, con `loadFirstDay`);
  - recuperar en `report.integration.test.ts` lo que cubrían las pruebas borradas de `project-view`
    (aislamiento entre proyectos, avisos a 29, 30 y 31 días, `projectCount`, última actualización y tareas
    ocultas; `40f4eaf`);
  - anotar la deuda del relleno (abajo).
- **Desbloquea:** 012-admin-guiada.

## Qué quedó hecho

- **Reporte del cliente** en cuatro direcciones bajo `apps/portal/src/routes/p/[slug]/`: Resumen, `etapas`,
  `historial` (`?todo=1`) e `imprimir`. Sin JavaScript, salvo `static/imprimir.js`. Componentes en
  `src/lib/components/report/`; lecturas en `src/lib/server/report.ts`.
- **Historial:** tabla `project_days` (migración `0002_historial_dias.sql`, solo agrega),
  `src/lib/server/history/` (registro, relleno en la primera visita y lectura) y `packages/core/src/history.ts`.
- **Entrada, portada, error y correos** con la identidad nueva.
- **Marca fuera del repo:** `BRAND_NAME`, `BRAND_LOGO_SVG`, `BRAND_ICON_SVG` (`src/lib/server/brand.ts`,
  `/marca/*.svg`). Cómo poner otra: `apps/portal/src/lib/brand/README.md`.
- **Herramientas locales:** `pnpm test:a11y` mide todas las pantallas (mínimo 100) y `capturas` las deja junto
  a las maquetas. `puppeteer-core` 26.0.0 pasó a ser dependencia de desarrollo declarada (ya la traía
  Lighthouse): el paso del código de `/login` solo existe tras un envío y se mide con `snapshot`.

## Cómo probarlo

`specs/011-reporte-cliente/quickstart.md` §1 a §4. Las pruebas de navegador y las capturas usan
`.dev.vars.e2e`.

Resultados del 2026-12-19, sobre el último cambio de código (tras la revisión):

| Comprobación | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos |
| `pnpm lint` | verde |
| `pnpm test` | 1108 pruebas: core 252, CLI 111, portal 745 |
| `pnpm test:e2e` | 20/20 antes de la revisión; después se repitió `project-view`, 9/9 |
| `pnpm build` y `preview`, con sesión | letra, imágenes y botón de imprimir cargan; ver "Deuda" por un aviso de CSP |
| Teclado (§4.1) | pestañas, abrir y cerrar etapa, "Ver las tareas" y tabla, con foco visible |
| 400 % (§4.2, 320 × 256) | sin desborde; el encabezado deja de fijarse |
| PDF carta y A4 de `demo-largo` (§4.3) | 6 hojas, ninguna fila partida |
| Marca de ejemplo (§4.4) | cambian barra, título, ícono, logo y correo (HTML y texto) |
| SC-009, con 378 días de historial (local) | `demo-largo`: Resumen ~150 ms, Etapas ~140, Historial ~220, Imprimir ~365 |

Accesibilidad con Lighthouse, móvil y escritorio, **100 en las 32 mediciones** (antes de la revisión; sus
cambios no tocan el marcado):

| Pantalla | Móvil | Escritorio |
|---|---|---|
| `/login`, correo | 100 | 100 |
| `/login`, código | 100 | 100 |
| Error 404 | 100 | 100 |
| `/` | 100 | 100 |
| `demo`: Resumen, Etapas, Historial, Imprimir | 100 las cuatro | 100 las cuatro |
| `demo-largo`: Resumen, Etapas, Historial, Imprimir | 100 las cuatro | 100 las cuatro |
| `demo-largo`: Historial `?todo=1` | 100 | 100 |
| `/admin` | 100 | 100 |
| `/admin/proyectos/demo` y `/demo-largo` | 100 | 100 |

Capturas (1280 y 360 px), en
`apps/portal/e2e/.reports/capturas/`
(`index.html`; ignorado por git, se regenera con `capturas`).

## Pasos del dueño

El diseño del reporte está aprobado (SC-008, 2026-12-19, con los enlaces en un renglón en teléfono, `d54f7ce`).
Las capturas de entrada, portada, error, `/admin` y correos ya construidos todavía no las ha visto.

### Antes del merge (quickstart §5)

La marca de Astel no está en el repo. Con tu sesión de Cloudflare:

```
cd apps/portal
printf 'Avances · Astel' | pnpm exec wrangler secret put BRAND_NAME
pnpm exec wrangler secret put BRAND_LOGO_SVG < <ruta-a-tu-logo>.svg
pnpm exec wrangler secret put BRAND_ICON_SVG < <ruta-a-tu-icono>.svg
```

Los dos archivos cumplen las reglas (empiezan con `<svg`; 3 387 y 820 bytes, tope 5 120), y el logo se lee
sobre el color de la barra. El portal actual no usa estos secretos: no cambia nada hasta el merge. Si te lo
saltas, el portal sale como "Underway".

### Después del merge (quickstart §6)

El merge aplica la migración `0002` y despliega.

1. `https://avances.astel.mx`: logo de Astel, letra nueva, entrada y página de error. Un valor de marca
   inválido no da error: solo se ve "Underway".
2. Pide un código: revisa el correo en Gmail y en Outlook (celular y computadora). Cópialo y pégalo.
3. Abre un proyecto real: el porcentaje es el mismo de antes. La primera visita rellena el historial.
4. Historial: las semanas coinciden con lo que recuerdas y las bajadas tienen causa.
5. Recorre `/admin`: igual que antes, con letra y colores nuevos.

## Decisiones tomadas durante la implementación

Las de diseño están en `decisiones.md` (T150 a T161). Además:

- La portada distingue "Todavía no hay avance publicado" (sin config) de "Sin tareas planeadas todavía".
- La gráfica etiqueta una de cada N semanas contando desde la última.
- `WorkingList` decide sus columnas por el ancho de su contenedor, no de la ventana: en dos columnas a 768 px
  y en papel, los nombres se partían a media palabra.

## Desviaciones del plan o de la especificación técnica

La especificación técnica coincide con lo hecho (se le agregó el avance en la fila de `/` de §10).

- `static/imprimir.js` está en el `include` de `apps/portal/tsconfig.json` para el `projectService` de ESLint.
- `project-view.e2e.ts` usa una sola entrada (`varios@example.com`) por el límite `SEND_OTP_IP` (3 en 60 s);
  el aislamiento se cubre en `access.test.ts`. `entrada.e2e.ts` cabe porque limpia `rate_limit` al empezar
  (sin eso serían 4 códigos en un minuto); quien agregue otra entrada tiene que hacer lo mismo.
- Historial: gráfica numerada con "Por qué bajó" y tabla en `<details>` (R8), no los textos sobre la línea de
  la maqueta.
- Etapas: la nota de "Técnico" sale una sola vez al final, y "Ver las N tareas" también está en partes
  terminadas con detalle visible.
- 360 px: la línea de cliente y actualización baja al contenido; `PartsBar` es SVG, sin `style` en línea
  (R9, CSP).
- `demo-largo` muestra 9 tareas terminadas en 7 días, no 12 como la maqueta.
- `recorded_at` se toma justo antes del `SELECT` (`0592a69`) y los errores del historial se registran con
  `describeError` (`7199368`).

## Tareas no completadas o justificadas

Nada: T001 a T045 marcadas.

## Deuda técnica y riesgos

- **Sin verificar:** los correos en Gmail y Outlook reales; un lector de pantalla a mano; Firefox, Safari y el
  diálogo de impresión de un navegador (los PDF son de Chromium); la migración, el relleno con datos reales y
  SC-009 en producción; el estado 503.
- El relleno del historial en la primera visita no está medido con miles de envíos (SC-009 se midió con las
  filas diarias ya escritas). Si dos visitas coinciden, se repite; es inofensivo: la inserción ignora los días
  que ya existen.
- En las páginas con JavaScript (`/`, entrada y error) la CSP bloquea el `style` del anunciador de rutas de
  SvelteKit y sale un aviso en la consola. Ya tenían JavaScript antes de 011. Sin el estilo, tras una
  navegación sin recarga el título anunciado podría verse como texto al final de la página (no se comprobó).
- Lighthouse no revisa lo que está dentro de un `<details>` cerrado, y del paso del código mide solo la foto
  de la página.
- `pnpm dev` avisa "Missing required secrets: BRAND_…" cuando no hay marca configurada. Es inofensivo.

## Lo que el siguiente agente necesita saber

Para 012:

- Reutiliza `TopBar.svelte` y `Logo.svelte` (la marca llega en `data.brand` desde `+layout.server.ts`; en el
  servidor, `getBrand()`), los colores de `brand.css` / `colors.ts`, las clases `.button`, `.field`, `.link` y
  `.error` de `layout.css`, y `ProgressBar` / `StatusMark`.
- `/admin` conserva `AdminHeader.svelte`, `AdminLink` y sus clases `zinc`/`blue`: es lo que 012 rediseña.
- Toda acción nueva que cambie `spec_states` o la config guardada debe llamar a `recordProjectDay` después de
  escribir (como `admin/specs.ts`), o el historial no la verá.
- Cada `+page.server.ts` de `/p/[slug]` comprueba el acceso por su cuenta; `access.test.ts` los recorre.
  El layout raíz no lee la sesión.
- Sin `style="…"` ni `data:`: la CSP los bloquea. Anchos como atributos de SVG; SVG importados solo con `?raw`
  o por ruta.
- Para parar `pnpm dev` busca `vite.js dev`, no `vite dev`: si queda vivo, el siguiente no arranca.
