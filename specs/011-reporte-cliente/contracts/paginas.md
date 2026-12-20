# Contrato: páginas, textos y correos

Referencia visual: `maquetas/`. Lo que no diga aquí, se toma de la maqueta.

## Rutas

| Ruta | `load` | JavaScript |
|---|---|---|
| `/p/[slug]` | Resumen | no |
| `/p/[slug]/etapas` | Etapas | no |
| `/p/[slug]/historial` | Historial; `?todo=1`, completo | no |
| `/p/[slug]/imprimir` | Todo | solo `static/imprimir.js` |
| `/marca/logo.svg`, `/marca/icono.svg` | Públicas, sin sesión | no |

Las cuatro de `/p/[slug]`: primera línea `requireProjectMember`, `Cache-Control: private, no-store`, y `isAdmin` solo
para administradores (T84). Una prueba recorre los `+page.server.ts` de la carpeta: sin sesión → `/login`; ajeno o
inexistente → el mismo `404`.

`lib/server/report.ts` reemplaza a `project-view.ts`: `loadReportHeader` (encabezado, común), `loadSummary`,
`loadStages`, `loadHistory`. Cada pestaña lee solo lo suyo: `items_json` solo en Etapas.

## Barra superior y encabezado

- Logo (enlace a `/`), navegación: "Tus proyectos" (más de uno), "Administración" (admin), "Imprimir completo",
  "Cerrar sesión". Sin proyecto (entrada y error): solo el logo.
- Encabezado fijo: `h1` con el nombre; "{cliente}. Actualizado el {fecha}, {hora}"; porcentaje; barra; conteo.
  - "{X} de {Y} tareas" + ", sin contar 1 parte por empezar" / ", sin contar {N} partes por empezar" (N > 0).
  - Sin tareas que cuenten: "Sin tareas planeadas todavía", sin porcentaje ni barra.
  - Terminado: "{cliente}. Terminado el {fecha}".
  - En celular el nombre ocupa a lo más 2 líneas y la línea de cliente baja al inicio del contenido, sin fijarse.
- `nav` "Secciones del reporte": Resumen · Etapas · Historial, con `aria-current="page"`.
- Título del documento: "{proyecto}: Etapas · {marca}" (sin ": Resumen" en la primera).
- Sin avance publicado: solo la barra superior, nombre, cliente y el mensaje actual; sin pestañas.

## Resumen

| Bloque | Texto |
|---|---|
| Barra | `role="img"`; "Las {N} partes del proyecto: 1 terminada · 3 en desarrollo · 3 por empezar" |
| Próxima fecha | "{etapa}, 20 de diciembre" · "…, 5 de diciembre (ya pasó)" · "Por definir" · "Todas las etapas están terminadas" |
| Últimos 7 días | "6 tareas terminadas" · "Ninguna tarea terminada" · + " y 1 terminada menos" |
| Alcance, últimos 7 días | "4 tareas más y 2 menos" · "17 tareas más" · "2 tareas menos" · "Sin cambios" |
| Historia corta | Las etiquetas cambian a "Desde el 17 de diciembre" y "Alcance, desde el 17 de diciembre" |
| Pendiente de tu parte | "{qué}" y "desde el 28 de noviembre"; más de 5: `<details>` "Ver los {N} restantes" en el mismo lugar |
| En qué estamos trabajando | Parte, etapa, barra, "5 de 10"; más de 5: "Ver las {N} partes en desarrollo" → Etapas. Nada: "Ninguna parte está en desarrollo por ahora." |
| Nota | "El porcentaje cuenta las tareas terminadas de las partes en desarrollo o terminadas. Puede bajar si se agregan tareas." (en las tres pestañas) |

Fechas cortas sin año si están a 6 meses o menos de hoy; si no, con año.

## Etapas

- Cada etapa es un `<details>`; `open` si el proyecto tiene 12 partes o menos, o si la etapa está en marcha.
- Renglón: nombre; fecha y "{N} partes"; estado; conteo; porcentaje.
  - Fecha: "15 de enero de 2027" + ", antes 18 de diciembre" (T70) · "Fecha por definir" · "Sin fecha, antes {X}" ·
    "Terminada en junio de 2026" · "Terminada" (R6).
  - Estado: Terminado (todas), En desarrollo (alguna cuenta), Por empezar (ninguna).
- Parte: título, "Técnico", estado (los cinco de §3.3), conteo, porcentaje. Sin identificador.
- "Ver las {N} tareas": igual que hoy (T7, dos barreras del principio III).
- Si hay partes técnicas, al final: "Técnico: " + el texto de T51 en plural.
- Estado siempre en texto; el cuadro de color es decorativo (`aria-hidden`).

## Historial

- "Avance por semana": gráfica (R8) de las últimas 13 semanas; con `?todo=1`, de todas.
  `aria-label`: "Avance por semana, del {lunes} al {lunes}: de 96% a 84%".
- "Por qué bajó": lista numerada, "Semana del 5 de octubre: bajó de 100% a 71%. {causas}". Sin bajadas, no aparece.
- `<details>` "Ver los datos en una tabla": semana, porcentaje, tareas terminadas, total.
- "Cambios": por semana, de la más reciente a la más antigua; semanas completas hasta juntar al menos 10 cambios.
  Luego "Ver los {N} cambios anteriores" → `?todo=1`. Una semana sin cambios no aparece.
- Menos de dos semanas: "Hay registro desde el {fecha}. La gráfica aparece a partir de la segunda semana."
- Falla: "El historial no está disponible por ahora. El resto del reporte está al día."

## Imprimir

Encabezado (no fijo), Resumen sin topes, Etapas abiertas sin `<details>` ni tareas, Historial completo con la tabla a la
vista. Botón "Imprimir o guardar como PDF" (oculto sin JavaScript) y "Para imprimir, usa la opción Imprimir de tu
navegador."; ninguno sale en papel. `break-inside: avoid` por fila; estados con borde y texto.

## Portada, entrada y error

Como las maquetas. Textos actuales, salvo la lista: "{X} de {Y} tareas", "{N} partes por empezar", porcentaje.
`listProjectsForUser` se amplía con una consulta de estados **sin** `items_json` para los proyectos visibles (en trozos
de 99 ids). Sin config: "Todavía no hay avance publicado"; con config y sin tareas que cuenten: "Sin tareas planeadas
todavía". Con un solo proyecto, `/` sigue llevando directo a él.

## Correos

Mismos asuntos y textos; el nombre sale de la marca. Estructura en R11 y `maquetas/correo-*.html`.

## Accesibilidad y medidas

Objetivos táctiles de 44 px en navegación, pestañas, botones y renglones de etapa. Foco visible violeta de 2 px.
Un `h1` por página y niveles sin saltos. Sin desborde a 360 px ni a 320 px con aumento.

## Claves de Paraglide

Prefijo `report_` para lo nuevo. Se borran `portal_name` y las `project_*` que queden sin uso. Cero textos fijos.
