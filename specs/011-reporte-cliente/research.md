# Research: 011-reporte-cliente

Verificado contra lo instalado: SvelteKit 3.5.0, Svelte 5.60.2, Vite 8.4.1, Drizzle 0.45.4, wrangler 4.171.1 (D1
local) y el código de `main` (14e456d). Decisiones registradas en `docs/contexto/decisiones.md` (T150 a T161).

## R1. Dónde viven los datos por semana (T154)

**Decisión**: tabla nueva `project_days`, una fila por proyecto y día con actividad, con el estado completo del
proyecto al cierre de ese día (etapas, fechas, partes, conteos). Se escribe justo después de guardar cada avance.

| | Calcular al leer desde `snapshots` | Tabla llenada al recibir (elegida) |
|---|---|---|
| Lectura por visita | Todos los envíos, con el texto de sus tareas: crece sin límite | 2 filas en Resumen; 1 por semana en Historial (unos 3 KB con 33 partes) |
| Historia | Se recalcula con las reglas de hoy: el pasado podría cambiar | Queda lo que el portal mostraba ese día |
| Reinicio de un spec | No deja rastro en `snapshots` | Se registra |
| Costo | Ninguno al recibir | Una lectura y una escritura por envío; una migración aditiva |

- **Por día y no por semana**: "últimos 7 días" necesita el estado de hace 7 días, no el del lunes. La semana es el
  último día de cada lunes a domingo: `date(day,'weekday 0','-6 days')`, comprobado en SQLite.
- **Estado completo y no solo el total**: explicar una bajada exige saber qué parte cambió y con qué plan. Con 500
  partes (el tope del envío) la fila ronda 50 KB, lejos de los 2 MB de D1.
- **Descartado**: ampliar `events` (no lleva el número de tareas al empezar ni las terminadas; y los envíos
  repetidos de una copia anterior generan pares de agregar y quitar que no son cambios).

## R2. Escribir después del guardado, no dentro (T154)

`applyIngest` guarda el avance con un solo `db.batch()`. `recordProjectDay` corre **después**, vuelve a leer
`config_json` y `spec_states` (sin `items_json`) y hace el upsert del día.

- Dos ramas enviadas al mismo tiempo se guardan en paralelo. Calculado antes, cada envío ignoraría al otro; al
  releer, ve los dos. El upsert lleva `setWhere: excluded.recorded_at >= project_days.recorded_at`, con
  `recorded_at` tomado **antes** de releer, para que una lectura vieja no pise a una nueva.
- Si falla, se registra en la consola y el envío responde `200` igual (FR-038). El siguiente envío lo corrige.
- `resetSpec` (administración) llama a la misma función: así el reinicio queda en el historial.

## R3. Relleno de lo anterior (T155)

**Decisión**: en la primera visita a un proyecto con `projects.history_backfilled_at` en `NULL`, se repiten sus
envíos en orden y se insertan los días que falten (`ON CONFLICT DO NOTHING`). Después se marca la fecha.

- La lectura deja el texto de las tareas en la base. Probado en D1 local:

  ```sql
  SELECT s.id, s.received_at, json_extract(s.payload_json,'$.config') AS config,
    (SELECT json_group_array(json_object('id', json_extract(j.value,'$.id'),
       'files', json_extract(j.value,'$.files'), 'tasks', json_extract(j.value,'$.tasks')))
     FROM json_each(s.payload_json,'$.specs') j) AS specs
  FROM snapshots s WHERE s.project_id = ?1 AND (s.received_at, s.id) > (?2, ?3)
  ORDER BY s.received_at, s.id LIMIT 200
  ```

- El estado se deriva con `deriveSpecStatus` de core, no en SQL (principio VI).
- Dos visitas a la vez calculan lo mismo y la segunda no inserta nada. Si falla, el reporte se muestra y el
  Historial dice que no está disponible; la siguiente visita lo reintenta.
- **Límite conocido**: los reinicios anteriores a 011 no quedaron fechados. Si el estado repetido no coincide con el
  actual, se guarda el actual con la fecha de hoy: el cambio aparece esta semana.
- **Descartado**: hacerlo en la migración con SQL (duplica las reglas de core y no se prueba bien) y un comando
  manual (alguien tiene que acordarse).

## R4. Casos que pidió el encargo

| Caso | Qué se guarda y se muestra |
|---|---|
| Avance por rama | El portal tiene un solo estado por parte, el último recibido (§4.1). El historial guarda ese |
| Copia anterior que pisa a una rama | Si el día o la semana termina así, se ve la bajada: "N tareas terminadas menos". Si se recupera antes del cierre, no aparece nada, porque el estado final es el mismo |
| Lecturas completas repetidas | Mismo estado, misma fila: ningún cambio |
| Reinicio | La parte pasa a "por empezar" ese día; al volver a llegar, vuelve a contar |
| Primer envío | Es el punto de partida. No genera cambios ni tareas "terminadas esta semana" |
| Semana sin envíos | Repite el último estado: es lo que el portal mostraba |
| Menos de dos semanas | Sin gráfica: "Hay registro desde el 17 de diciembre" |
| Proyecto terminado | La gráfica acaba en la semana del cierre, no sigue plana para siempre |

## R5. Un cambio es la diferencia entre dos estados (T156)

Se compara cómo terminó una semana con la anterior, parte por parte. Reemplaza en pantalla la suma de eventos de
T71 y T72. Si en una parte se agregan 6 tareas y se quitan 4 en la misma semana, dice "2 tareas más": es
exactamente lo que movió el porcentaje. Entre partes distintas no se compensan ("4 tareas más y 2 menos").
Una bajada solo puede venir de más tareas o de menos terminadas, así que siempre tiene explicación.
`events` se sigue guardando igual; `date_changed` alimenta el "antes 5 de diciembre" (T70) en Etapas.

## R6. "Terminada en junio" (T157)

El último evento `status_changed` a `done` de cada parte da su fecha; la de la etapa es la mayor. Si a alguna parte le
falta el evento, o pasó de `not_started` a `done` (llegó ya terminada), no se sabe cuándo fue: dice solo "Terminada".
Son pocas filas: se leen solo los `status_changed` del proyecto, por el índice `(project_id, created_at)`.

## R7. Pestañas, impresión y JavaScript (T158)

- Cada pestaña es una dirección: `/p/x`, `/p/x/etapas`, `/p/x/historial`, y `/p/x/imprimir`. Enlaces normales con
  `aria-current="page"`; no llevan `role="tab"`, porque cambian de página.
- SvelteKit corre los `load` de layout y página en paralelo: la guardia va en la **primera línea de cada página**.
  El layout solo lleva `csr = false`.
- La página de impresión no usa `<details>`: pinta todo abierto, así no depende de cómo imprime cada navegador.
  Su botón necesita `window.print()`: un archivo propio de pocas líneas, `static/imprimir.js`, que la CSP permite
  (`script-src 'self'`). Sin JavaScript, el botón no aparece y una línea dice cómo imprimir.
- El encabezado es `position: sticky` solo con al menos 30rem de alto de ventana (WCAG 1.4.10), con
  `scroll-padding-top` para que no tape lo enfocado (2.4.11).

## R8. Gráfica (T159)

SVG del servidor, en dos tamaños: escritorio y celular (`viewBox` de 324 de ancho, letra de 13 px reales). CSS muestra
uno; el otro queda con `display: none`, también fuera del lector de pantalla. Marcas numeradas en cada bajada y la
causa debajo en texto; `role="img"` con resumen, y tabla en un `<details>`. Las causas sobre la línea, como en la
maqueta, chocan entre sí en celular y con nombres largos.

## R9. Estilos con la CSP actual (T161)

`default-src 'self'` bloquea `style="…"` y `data:`. Por eso:

- Barras con ancho en porcentaje como atributos de SVG (ya se hace, 004 R4), incluida la de tres tramos.
- Vite convierte en `data:` lo que pese menos de 4 KB: un SVG importado se vería roto. Logo e ícono van por ruta.
- Colores y letra como variables en `src/lib/brand/brand.css` (`@theme` de Tailwind). **Se agregan** nombres nuevos;
  `zinc`, `blue` y demás no se redefinen, así `/admin` no cambia de golpe. Hereda la letra, el fondo y las clases
  comunes (`.button`, `.field`, `.link`, `.error`).
- DM Sans variable, subconjunto latino, 37 KB; sin cursiva. Licencia SIL OFL 1.1, que exige acompañarla: `OFL.txt`.
  Es el mismo archivo que usa el sitio de Astel (de `@fontsource-variable/dm-sans`).

## R10. Marca fuera del repo (T153)

**Decisión**: tres valores opcionales del Worker, cargados una vez con `wrangler secret put`: `BRAND_NAME`,
`BRAND_LOGO_SVG` y `BRAND_ICON_SVG`. Sin ellos, "Underway" con su ícono.

- Los secretos del Worker sobreviven a cada publicación y no están en el repo. No son confidenciales: se usan porque
  una variable normal tendría que estar en `wrangler.jsonc` o se perdería al desplegar. Mismo patrón que la App de
  GitHub (T111, T129).
- Cada valor admite hasta 5 KB ([límites de Workers](https://developers.cloudflare.com/workers/platform/limits/)). El
  logo de Astel pesa 3.4 KB y su ícono, 0.8 KB. Un logo mayor se optimiza.
- Se sirven en `/marca/logo.svg` y `/marca/icono.svg`, siempre dentro de `<img>` o `<link rel="icon">`, con una CSP
  propia que impide ejecutar nada. Esas rutas no leen sesión ni mandan cookies: se guardan en caché 1 hora.
- **Orden obligado**: el dueño carga los tres valores **antes** del merge. Si no, el portal y los correos dirían
  "Underway" hasta cargarlos.
- **Descartado**: segundo repo privado que se une al publicar (otra credencial en cada publicación), rama privada
  con la marca (choques permanentes) y guardarla en la base con pantalla de administración (más alcance; se puede
  hacer después sin cambiar el resto).

## R11. Correos (T160)

Outlook de Windows ignora `max-width` y `border-radius` en `div`: se arma con tablas y `bgcolor`, estilos en línea,
letra del sistema y sin imágenes ni letra web. El botón es una celda con fondo: si el radio no se aplica, queda
rectangular. El código va en un solo elemento de texto, sin espacios: la separación es `letter-spacing` y se copia
limpio. Mismos textos y versión en texto plano. Gmail y Outlook reales los revisa el dueño: en local no sale correo.

## R12. Tamaño, agente y nivel

**No partirlo.** Son 45 tareas, menos que 002, 005, 007 y 009. El Resumen ya necesita los datos de los 7 días, así que
separar el historial ahorraría poco y publicaría un reporte a medias. Se trabaja en tres tramos con una pausa de
revisión: datos (fases 1 y 2), reporte (3 a 6) y resto (7 a 9).

**Implementa: Antigravity**, el modelo más capaz disponible en razonamiento alto (nivel Medio-alto; W4). Motivos:
el diseño ya está resuelto en maquetas HTML, conoce estas pantallas (007 y 008, accesibilidad 100) y no gasta el límite
de uso de Claude. **Respaldo**: Sonnet 5.5 · `high`. Opus no hace falta para implementar: las decisiones de dominio
están escritas en `contracts/historial.md` con casos de prueba.
**Revisión independiente**: Sonnet 5.5 · `high`; el orquestador revisa el tramo de datos en la primera pausa.
