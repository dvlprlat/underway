# Contrato · Correo de avance

Plantilla `progressEmail()` en `apps/portal/src/lib/server/email/templates.ts`, con el `layout()` de siempre (marca, logo de
T184, tablas, estilos en línea y letra del sistema, T160). HTML y texto plano con el mismo contenido. Maquetas:
[`maquetas/correo-avance.html`](../maquetas/correo-avance.html), [`correo-bajada.html`](../maquetas/correo-bajada.html),
[`correo-terminado.html`](../maquetas/correo-terminado.html).

## Envío

- Un correo por persona, desde `MAIL_FROM` con el nombre `BRAND_NAME`, por el binding `EMAIL` (FR-023).
- Cabeceras (R8): `List-Unsubscribe: <{PUBLIC_ORIGIN}/baja/{token}/un-clic>` y `List-Unsubscribe-Post:
  List-Unsubscribe=One-Click`. `createSendEmail` agrega un campo `headers` opcional; los correos de código e invitación no lo
  usan y no cambian.

## Asunto (FR-022)

Según `headline` ([`resumen.md`](resumen.md)), con el nombre vigente del proyecto:

| `headline` | Asunto |
|---|---|
| `project_finished` | `{proyecto}: el proyecto terminó` |
| `project_reopened` | `{proyecto}: el proyecto se reabrió` |
| `stages_finished` | `{proyecto}: terminó la etapa {etapa}` · varias: `{proyecto}: terminaron {n} etapas` |
| `parts_finished` | `{proyecto}: terminó {parte}` · varias: `{proyecto}: terminaron {n} partes` |
| `dates_moved` | `{proyecto}: cambió la fecha de {etapa}` · varias: `{proyecto}: cambiaron {n} fechas` |
| `percent_dropped` | `{proyecto}: el avance bajó a {after} %` |

## Cuerpo, en este orden

1. Línea chica: `{proyecto} · {cliente}`.
2. Título (`h1`): el mismo hecho del asunto, en frase completa ("Terminó la etapa Base del sitio", "Terminamos Tienda en
   línea", "El avance bajó de 80 % a 74 %").
3. `Novedades del {día de la semana} {d} de {mes}.` (el día comparado, hora de México).
4. Avance: porcentaje grande, barra y `{done} de {total} tareas` (FR-004). Si `before` ≠ `after`: `Antes: {before} %` en la
   misma línea, sin flechas ni colores de "bien" o "mal". Sin tareas contables: "Sin tareas planeadas todavía", sin barra.
5. **Qué terminó** (si hay): cada etapa terminada en negritas con sus partes debajo; después cada parte suelta. Las técnicas
   con "(Técnico)". Con `project_finished`: `Se cerró el {fecha} con {done} de {total} tareas.`
6. **Qué cambió** (si hay), al mismo tamaño de letra que lo anterior (FR-006):
   - bajada (cualquier tamaño): `El avance bajó de {before} % a {after} %.` y, si `tasksAdded` > 0, `Se agregaron
     {tasksAdded} tareas al plan.` Si además `tasksDone` > 0, no hay partes reabiertas y `tasksUndone === 0`: `El porcentaje
     se calcula sobre todas las tareas: bajó porque el plan creció, no porque se deshiciera trabajo.`
   - si `tasksUndone` > 0: `Se desmarcaron {tasksUndone} tareas.` (singular: `Se desmarcó 1 tarea.`).
   - subida con `tasksRemoved` > 0 o `removedParts`: `Parte del avance se debe a que salieron tareas del plan.`
   - cada fecha movida: `La fecha de {etapa} cambió del {from} al {to}.` · quitada: `La etapa {etapa} ya no tiene fecha
     estimada (antes: {from}).`
   - cada parte reabierta: `{parte} volvió a desarrollo: se agregaron {added} tareas.`
   - cada parte quitada: `{parte} salió del plan ({total} tareas).`
   - `project_reopened`: `El proyecto se reabrió: vuelve a recibir avance.`
7. `Se terminaron {tasksDone} tareas desde el {baseline_day}.` si `tasksDone` > 0 (`baseline_day`: el día de la línea
   base, de `notification_runs`; ver [`tarea.md`](tarea.md)).
8. Botón **Ver el reporte** a `{PUBLIC_ORIGIN}/p/{slug}` y, debajo, la dirección en texto (como la invitación). Nunca un
   enlace que inicie sesión (US1-4).
9. Pie propio de este correo (en lugar de `email_footer`): `Recibes este correo porque tienes acceso a {proyecto} en
   {portal}. Llega a lo más una vez al día, solo cuando hay novedades.` y dos enlaces: **Dejar de recibir estos correos**
   (`/baja/{token}`) y **Elegir qué correos recibo** (`/correos`).

Fechas con `Intl` en `es-MX` (T55); las fechas estimadas son de calendario, sin conversión. Números con `Intl`. Todo valor
externo se escapa (`escapeHtml`).

## Textos (Paraglide, prefijo `email_progress_`)

Cada frase de arriba es una clave con parámetros; plurales con `{n}` y variante singular explícita (como el resto del
portal). Ninguna frase vive en el código.

## Pruebas obligatorias

- Cada `headline` con su asunto (singular y plural).
- El HTML y el texto de un resumen con todas las listas llenas contienen cada frase; ninguno contiene texto de tareas
  (se arma un estado con `items_json` lleno y se comprueba que no aparece, SC-006).
- Con y sin logo; nombre de proyecto con `<script>` sale escapado.
- Las dos cabeceras de baja con la URL `https` y el valor exacto.
